"""Turns lessons/<slug>/listening.json into audio.

    python render.py --watch      render whatever is missing or changed, forever
    python render.py [slug ...]   render once (all lessons, or just these)

Writes lessons/<slug>/audio/{scene.mp3, clean.mp3, timeline.json}. timeline.json lands last, so its presence
(with a matching source hash) means the lesson is complete.
"""
import hashlib
import json
import os
import subprocess
import sys
import time
import traceback
from pathlib import Path

import numpy as np

import scenes
from voice import SR, Voice

DATA = Path(os.environ.get("DATA_DIR", "/data"))
VERSION = 2  # bump to re-render everything after a mixer change
SPEED = {"A1": 0.74, "A2": 0.78, "B1": 0.88, "B2": 1.02, "C1": 1.1, "C2": 1.14}
VOICE_RMS = 0.13
LEAD, TAIL = 1.4, 1.6  # seconds of place before the first and after the last line

CROWD_LINES = [
    "So I told him we could probably do it next week, but he wasn't really sure about that.",
    "No, I think it's the other one, the place with the blue door, just past the bridge.",
    "Did you see the game last night? I couldn't believe it, honestly, right at the end.",
    "We were thinking of going up there in the spring, when it's a little bit warmer.",
    "Yeah, that's exactly what I said, and then she just laughed and walked away.",
    "Could we get two more of these, please? And maybe some water when you have a minute.",
]
CROWD_VOICES = ["af_sarah", "am_michael", "bf_emma", "bm_george", "af_nova", "am_eric", "af_kore", "am_liam", "bf_lily", "bm_lewis"]


def crowd(voice):
    """Half a minute of many people talking at once: every voice says its lines in its own order, then the room smears it."""
    cache = DATA / ".cache" / "crowd.npy"
    if cache.exists():
        return np.load(cache)
    rng, n = np.random.default_rng(7), 30 * SR
    out = np.zeros((2, n))
    for name in CROWD_VOICES:
        for _ in range(2):
            order = rng.permutation(len(CROWD_LINES))
            talk = np.concatenate([np.pad(voice.say(CROWD_LINES[i], name, rng.uniform(0.95, 1.15))[0], (0, int(rng.uniform(0.2, 1.5) * SR))) for i in order])
            talk = np.roll(np.resize(talk, n), rng.integers(0, n)) * rng.uniform(0.5, 1)
            pan = rng.uniform(0.05, 0.95)
            out += np.stack([talk * np.sqrt(1 - pan), talk * np.sqrt(pan)])
    out = np.stack([scenes.band(c, 150, 2600) for c in out])
    out = out * 0.5 + scenes.reverb(out, 0.9, rng)
    out /= np.sqrt(np.mean(out**2))
    cache.parent.mkdir(parents=True, exist_ok=True)
    np.save(cache, out.astype(np.float32))
    return out


def add(track, sound, at):
    i = int(at * SR)
    track[:, i:i + sound.shape[-1]] += sound


def mix(lesson, seed, voice, bed):
    rng = np.random.default_rng(seed)
    cast, base = lesson["cast"], SPEED[lesson["level"]]
    seats = np.linspace(-0.45, 0.45, len(cast)) if len(cast) > 1 else [0.0]
    seat = dict(zip(cast, seats))

    # 1. Lay the script out on a clock. `gap` is the pause before a line; negative means cutting in.
    clock, end, previous, placed = LEAD, LEAD, None, []
    for item in lesson["lines"]:
        if "sfx" in item:
            sound = scenes.SFX[item["sfx"]](rng)
            sound = sound / (np.abs(sound).max() + 1e-9) * 0.28
            at = end + 0.2
            placed.append(("sfx", at, sound, item))
            end = at + min(len(sound) / SR, 1.2)
            previous = None
            continue
        who = cast[item["who"]]
        audio, words = voice.say(item["text"], who["voice"], base * who.get("pace", 1.0) * item.get("pace", 1.0))
        audio = audio * VOICE_RMS / (np.sqrt(np.mean(audio[np.abs(audio) > 0.01] ** 2)) + 1e-9)
        gap = item.get("gap")
        if gap is None:
            gap = rng.uniform(0.18, 0.35) if item["who"] == previous else rng.uniform(0.28, 0.62)
        at = max(clock, end + gap)
        placed.append(("line", at, audio, {**item, "words": words}))
        clock, end, previous = at + 0.2, at + len(audio) / SR, item["who"]

    total = max(at + len(s) / SR for _, at, s, _ in placed) + TAIL
    n = int(total * SR)
    dry, wet, clean, lines = np.zeros((2, n)), np.zeros((2, n)), np.zeros((2, n)), []
    seconds, room, _ = scenes.PLACES[lesson["scene"]["place"]]

    # 2. Place every sound in the room, and keep a dry voices-only version beside it.
    for kind, at, sound, item in placed:
        if kind == "sfx":
            both = np.stack([sound, sound]) * 0.7
            add(dry, both, at)
            add(wet, both * max(room, 0.1), at)
            continue
        who = cast[item["who"]]
        through, gain, extra = scenes.channel(sound, item.get("via", who.get("via")))
        angle = (seat[item["who"]] + 1) * np.pi / 4
        both = np.stack([through * np.cos(angle), through * np.sin(angle)]) * gain * np.sqrt(2)
        add(dry, both, at)
        add(wet, both * (room + extra), at)
        add(clean, np.stack([sound, sound]), at)
        lines.append({
            "who": item["who"], "text": item["text"], "start": round(at, 3), "end": round(at + len(sound) / SR, 3),
            "words": [{"t": w["t"], "s": round(at + w["s"], 3), "e": round(at + w["e"], 3)} for w in item["words"]],
        })

    scene = dry + scenes.reverb(wet, seconds, rng) + scenes.ambience(lesson["scene"]["place"], rng, n, bed) * VOICE_RMS
    return scene, clean, {"duration": round(total, 3), "lines": lines}


def write_mp3(path, audio):
    size = np.abs(audio)
    audio = np.where(size > 0.6, np.sign(audio) * (0.6 + 0.3 * np.tanh((size - 0.6) / 0.3)), audio)  # soft limiter, tops out at 0.9
    tmp = path.with_suffix(".tmp.mp3")
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
         "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "96k", str(tmp)],
        input=audio.T.astype("<f4").tobytes(), check=True)
    tmp.replace(path)


def source_hash(raw):
    """Covers only what is heard, so fixing a quiz question does not re-render the scene."""
    lesson = json.loads(raw)
    heard = [VERSION, SPEED[lesson["level"]], lesson["scene"]["place"], lesson["cast"], lesson["lines"]]
    return hashlib.sha256(json.dumps(heard, ensure_ascii=False).encode()).hexdigest()[:16]


def pending(only=()):
    for path in sorted(DATA.glob("lessons/*/listening.json")):
        if only and path.parent.name not in only:
            continue
        digest, out = source_hash(path.read_bytes()), path.parent / "audio"
        done = out / "timeline.json"
        failed = out / "error.txt"
        if done.exists() and json.loads(done.read_text()).get("source") == digest:
            continue
        if not only and failed.exists() and failed.read_text().startswith(digest):
            continue  # wait for the script to change before trying again
        yield path, digest


def run(engine, only=()):
    for path, digest in pending(only):
        slug, out = path.parent.name, path.parent / "audio"
        out.mkdir(exist_ok=True)
        began = time.time()
        try:
            engine.setdefault("voice", None) or engine.update(voice=Voice())
            if "crowd" not in engine:
                engine["crowd"] = crowd(engine["voice"])
            scene, clean, timeline = mix(json.loads(path.read_text()), int(digest[:8], 16), engine["voice"], engine["crowd"])
            write_mp3(out / "scene.mp3", scene)
            write_mp3(out / "clean.mp3", clean)
            tmp = out / "timeline.tmp"
            tmp.write_text(json.dumps({"source": digest, **timeline}, ensure_ascii=False))
            tmp.replace(out / "timeline.json")
            (out / "error.txt").unlink(missing_ok=True)
            print(f"{slug}: {timeline['duration']:.0f}s of audio in {time.time() - began:.0f}s", flush=True)
        except Exception as error:
            (out / "error.txt").write_text(f"{digest}\n{error}\n")
            print(f"{slug}: FAILED", flush=True)
            traceback.print_exc()


if __name__ == "__main__":
    args = sys.argv[1:]
    engine = {}
    if args == ["--watch"]:
        print("watching for lessons to render", flush=True)
        while True:
            run(engine)
            time.sleep(5)
    run(engine, args)
