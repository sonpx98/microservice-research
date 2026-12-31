"""Records lines for lessons that ask for engine "nano".

    python worker.py           watch the data folder; each burst of work runs in a child process, so an idle
                               container does not sit on several GB of models
    python worker.py --once    record one batch of what is missing, then exit
"""
import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import takes

MODELS = takes.DATA / ".cache" / "models"
NANO = MODELS / "nano"
REVISION = "https://huggingface.co/ResembleAI/chatterbox-nano/resolve/71ccd1d0081b430592cea481f4307e764e07bc64/"
# local name -> published name. The library looks for the bigger sibling's file name.
FILES = {name: name for name in (
    "ve.safetensors", "s3gen_meanflow.safetensors", "conds.pt", "vocab.json", "merges.txt",
    "added_tokens.json", "special_tokens_map.json", "tokenizer_config.json",
)} | {"t3_turbo_v1.safetensors": "t3_nano_v1.safetensors"}
TRIES = 4
BATCH = 80  # lines per child process: memory creeps up, and after about 500 lines Docker's 8 GB ran out


def lessons():
    for path in sorted(takes.DATA.glob("lessons/*/listening.json")):
        lesson = json.loads(path.read_text())
        if lesson.get("engine") == "nano":
            yield path.parent.name, lesson


def jobs():
    """Lines that can be recorded now: a voice needs its reference clip from the audio container first."""
    for slug, lesson in lessons():
        for item in takes.missing(lesson):
            who = lesson["cast"][item["who"]]
            clip = takes.reference(who["voice"], who.get("mood", "lively"))
            if clip.exists():
                yield slug, clip, takes.take(lesson, item), item


def fetch():
    NANO.mkdir(parents=True, exist_ok=True)
    for local, remote in FILES.items():
        path = NANO / local
        if not path.exists():
            print("downloading", remote, flush=True)
            tmp = path.with_suffix(".part")
            urllib.request.urlretrieve(REVISION + remote, tmp)
            tmp.replace(path)


def load_nano():
    """chatterbox-tts 0.1.7 predates Nano: same architecture as Turbo, smaller. Read the size from the checkpoint."""
    from chatterbox.models.t3 import llama_configs
    from chatterbox.tts_turbo import ChatterboxTurboTTS
    from safetensors import safe_open

    with safe_open(NANO / "t3_turbo_v1.safetensors", "pt") as f:
        names = list(f.keys())
        positions, width = f.get_slice(next(n for n in names if n.endswith("wpe.weight"))).get_shape()
    layers = 1 + max(int(n.split(".h.")[1].split(".")[0]) for n in names if ".h." in n)
    llama_configs.LLAMA_CONFIGS["GPT2_medium"].update(
        n_embd=width, hidden_size=width, n_layer=layers, n_head=width // 64, n_positions=positions, n_ctx=positions)
    return ChatterboxTurboTTS.from_local(NANO, "cpu")  # strict: raises if anything does not fit


def trim(audio, rate):
    """Cut the silence at both ends; the scene mixer owns the pauses. Quiet laughs stay."""
    import numpy as np

    loud = np.flatnonzero(np.abs(audio) > 0.02 * np.abs(audio).max())
    audio = audio[max(0, loud[0] - int(0.03 * rate)):loud[-1] + int(0.09 * rate)].copy()
    fade = int(0.005 * rate)
    audio[:fade] *= np.linspace(0, 1, fade)
    audio[-fade * 4:] *= np.linspace(1, 0, fade * 4)
    return audio


def record():
    import os

    os.environ["TORCH_HOME"] = str(MODELS / "torch")
    import soundfile
    import torch

    from listen import Listener

    fetch()
    nano, listener = load_nano(), Listener()
    ready = None
    # Preparing a voice is the slow part, so read one voice's lines together.
    for slug, clip, path, item in sorted(jobs(), key=lambda j: (j[0], str(j[1])))[:BATCH]:
        if ready != clip:
            nano.prepare_conditionals(str(clip))
            ready = clip
        began, takes_heard = time.time(), []
        for attempt in range(TRIES):
            torch.manual_seed(int(path.name[:8], 16) + attempt)
            audio = trim(nano.generate(item.get("say", item["text"])).squeeze().cpu().numpy(), nano.sr)
            heard = listener.check(audio, nano.sr, item["text"])
            takes_heard.append((heard, audio))
            if not heard.doubtful and heard.match >= 0.85:
                break
        heard, audio = min(takes_heard, key=lambda t: (t[0].lost, t[0].doubtful, -t[0].match))
        good = not heard.lost and heard.match >= 0.7
        path.parent.mkdir(parents=True, exist_ok=True)
        if good:
            soundfile.write(path.with_suffix(".wav"), audio, nano.sr)
        note = {"ok": good, "match": round(heard.match, 3), "doubtful": heard.doubtful, "tries": attempt + 1, "text": item["text"], "words": heard.words if good else []}
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(note, ensure_ascii=False))
        tmp.replace(path.with_suffix(".json"))
        print(f"{slug} {item['who']}: match {heard.match:.2f}, doubtful {heard.doubtful}, tries {attempt + 1}, {time.time() - began:.0f}s"
              f"{'' if good else ', left to Kokoro'} | {item['text'][:50]}", flush=True)


if __name__ == "__main__":
    if "--once" in sys.argv:
        record()
        sys.exit()
    print("waiting for lines to record", flush=True)
    while True:
        if next(jobs(), None):
            failed = subprocess.run([sys.executable, __file__, "--once"]).returncode
            if failed:
                print("recording stopped early, trying again in a minute", flush=True)
                time.sleep(60)
        time.sleep(5)
