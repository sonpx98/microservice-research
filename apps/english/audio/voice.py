"""Kokoro text-to-speech with per-word timings."""
import json
import os
import re
from pathlib import Path

import numpy as np
from misaki import en, espeak
from onnxruntime import InferenceSession

SR = 24000
MODELS = Path(os.environ.get("KOKORO_DIR", "/models"))
MAX_TOKENS = 480  # the model takes 510; keep a margin


class Voice:
    def __init__(self):
        self.session = InferenceSession(str(MODELS / "model.onnx"), providers=["CPUExecutionProvider"])
        self.vocab = json.loads((MODELS / "tokenizer.json").read_text())["model"]["vocab"]
        self.styles = {}
        # Voice ids starting with "b" are British and need British phonemes.
        self.g2p = {
            british: en.G2P(trf=False, british=british, fallback=espeak.EspeakFallback(british=british))
            for british in (False, True)
        }

    def style(self, name):
        if name not in self.styles:
            path = MODELS / "voices" / f"{name}.bin"
            if not path.exists():
                raise ValueError(f"unknown voice: {name}")
            self.styles[name] = np.fromfile(path, dtype=np.float32).reshape(-1, 1, 256)
        return self.styles[name]

    def say(self, text, voice, speed=1.0):
        """Return (mono audio, words) where words = [{t, s, e}] covers every whitespace-separated word of text."""
        audio, words, offset = [], [], 0.0
        for chunk in self._chunks(text, voice):
            a, w = self._say_chunk(chunk, voice, speed)
            words += [{"t": x["t"], "s": x["s"] + offset, "e": x["e"] + offset} for x in w]
            audio.append(a)
            offset += len(a) / SR
        return np.concatenate(audio), words

    def _chunks(self, text, voice):
        if len(self._phonemes(text, voice)[0]) <= MAX_TOKENS:
            return [text]
        out = [""]
        for sentence in re.split(r"(?<=[.!?])\s+", text):
            candidate = f"{out[-1]} {sentence}".strip()
            if out[-1] and len(self._phonemes(candidate, voice)[0]) > MAX_TOKENS:
                out.append(sentence)
            else:
                out[-1] = candidate
        return out

    def _phonemes(self, text, voice):
        """Phoneme string plus, for each phoneme character, the index of the display word it belongs to."""
        _, tokens = self.g2p[voice[0] == "b"](text)
        spans = [m.span() for m in re.finditer(r"\S+", text)]
        chars, owner, pos = [], [], 0
        for tok in tokens:
            at = text.find(tok.text, pos)
            if at < 0:
                raise ValueError(f"cannot align {tok.text!r} in {text!r}")
            pos = at + len(tok.text)
            word = next(i for i, (a, b) in enumerate(spans) if a <= at < b)
            for c in tok.phonemes or "":
                if c in self.vocab:
                    chars.append(c)
                    owner.append(word)
            if tok.whitespace:
                chars.append(" ")
                owner.append(None)
        return chars, owner

    def _say_chunk(self, text, voice, speed):
        chars, owner = self._phonemes(text, voice)
        if not chars:
            raise ValueError(f"nothing to say: {text!r}")
        ids = [0, *(self.vocab[c] for c in chars), 0]
        audio, durations = self.session.run(None, {
            "input_ids": np.array([ids], dtype=np.int64),
            "style": self.style(voice)[len(chars)],
            "speed": np.array([speed], dtype=np.float32),
        })
        audio, durations = audio.reshape(-1), durations.reshape(-1).astype(float)
        assert len(durations) == len(ids), (len(durations), len(ids))
        edges = np.concatenate([[0], np.cumsum(durations)]) * (len(audio) / SR / durations.sum())

        # Kokoro pads both ends with silence; the scene mixer owns the pauses, so trim to the speech.
        loud = np.flatnonzero(np.abs(audio) > 0.01)
        first = max(0, loud[0] - int(0.03 * SR))
        last = min(len(audio), loud[-1] + int(0.08 * SR))
        audio = audio[first:last].copy()
        fade = int(0.005 * SR)
        audio[:fade] *= np.linspace(0, 1, fade)
        audio[-fade:] *= np.linspace(1, 0, fade)
        shift, length = first / SR, len(audio) / SR

        words = [{"t": w, "s": None, "e": None} for w in text.split()]
        for i, w in enumerate(owner):
            if w is None or chars[i] in ';:,.!?—…"()“”':
                continue
            s, e = (min(max(x - shift, 0.0), length) for x in (edges[i + 1], edges[i + 2]))
            words[w]["s"] = s if words[w]["s"] is None else words[w]["s"]
            words[w]["e"] = e
        previous = 0.0
        for w in words:  # a bare dash has no sound of its own
            if w["s"] is None:
                w["s"] = w["e"] = previous
            previous = w["e"]
        return audio, words
