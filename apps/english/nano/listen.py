"""Hears a take back: checks that every scripted word was said, and when. Uses a small speech recogniser (wav2vec2)."""
import re
import unicodedata
from difflib import SequenceMatcher
from typing import NamedTuple

import numpy as np
import torch
import torchaudio

SR = 16000
BUNDLE = torchaudio.pipelines.WAV2VEC2_ASR_BASE_960H


def letters(word):
    plain = unicodedata.normalize("NFKD", word).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Z']", "", plain.upper())


class Heard(NamedTuple):
    match: float  # 0..1, letters in common between script and what was heard
    doubtful: int  # words worth another try
    lost: int  # words that almost certainly are not there
    words: list  # [{t, s, e}]


class Listener:
    def __init__(self):
        self.model = BUNDLE.get_model().eval()
        self.labels = BUNDLE.get_labels()  # "-" is blank, "|" separates words
        self.index = {c: i for i, c in enumerate(self.labels)}

    @torch.inference_mode()
    def check(self, audio, sample_rate, text):
        """Compare a take with its script. Returns a Heard.

        Calibrated on 1119 words of Kokoro speech and 303 with one word cut out: `doubtful` finds about 80% of the
        missing words and wrongly suspects under 1% of the spoken ones; `lost` finds 68% and is wrong 0.3% of the time.
        """
        wave = torch.from_numpy(np.asarray(audio, dtype=np.float32))[None]
        wave = torchaudio.functional.resample(wave, sample_rate, SR)
        emission = torch.log_softmax(self.model(wave)[0], dim=-1)
        seconds = wave.shape[1] / SR / emission.shape[1]

        words = text.split()
        spelled = [letters(w) for w in words]
        script = "|".join(w for w in spelled if w)
        if len(script) >= emission.shape[1]:  # far too short to hold the words
            return Heard(0.0, len(words), len(words), [])

        best = emission[0].argmax(-1).tolist()
        transcript = "".join(self.labels[c] for i, c in enumerate(best) if c and (i == 0 or best[i - 1] != c)).strip("|")
        compared = SequenceMatcher(None, script, transcript, autojunk=False)
        found = np.zeros(len(script))
        for block in compared.get_matching_blocks():
            found[block.a:block.a + block.size] = 1

        targets = torch.tensor([[self.index[c] for c in script]])
        path, scores = torchaudio.functional.forced_align(emission, targets, blank=0)
        spans = torchaudio.functional.merge_tokens(path[0], scores[0].exp())

        timed, at, doubtful, lost = [], 0, 0, 0
        for word, spell in zip(words, spelled):
            if not spell:
                timed.append({"t": word, "s": None, "e": None})
                continue
            part = spans[at:at + len(spell)]
            if len(spell) >= 3:  # shorter ones are swallowed in real speech too
                coverage, score = found[at:at + len(spell)].mean(), np.mean([p.score for p in part])
                doubtful += coverage < 0.4 or score < 0.5
                lost += coverage < 0.4 and score < 0.4
            at += len(spell) + 1  # and the separator
            # The aligner runs 0.045 s ahead of Kokoro's own timings; match them so both engines feel the same.
            timed.append({"t": word, "s": part[0].start * seconds + 0.045, "e": part[-1].end * seconds + 0.045})
        return Heard(compared.ratio(), int(doubtful), int(lost), tidy(timed, wave.shape[1] / SR))


def tidy(words, length):
    """The recogniser marks letter peaks, so words end early: run each one up to its neighbour, or a little past itself."""
    for i, w in enumerate(words):
        if w["s"] is None:
            w["s"] = w["e"] = words[i - 1]["e"] if i else 0.0
            continue
        following = next((x["s"] for x in words[i + 1:] if x["s"] is not None), length)
        w["e"] = following if following - w["e"] < 0.2 else w["e"] + 0.12
    return [{"t": w["t"], "s": round(min(w["s"], length), 3), "e": round(min(max(w["s"], w["e"]), length), 3)} for w in words]
