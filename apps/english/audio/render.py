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
import wave
from pathlib import Path

import numpy as np

import scenes
import takes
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


def mix(lesson, seed, say, bed):
    rng = np.random.default_rng(seed)
    cast = lesson["cast"]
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
        audio, words = say(item)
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


def kokoro(lesson, voice):
    def say(item):
        who = lesson["cast"][item["who"]]
        return voice.say(item["text"], who["voice"], SPEED[lesson["level"]] * who.get("pace", 1.0) * item.get("pace", 1.0))
    return say


def stretch(audio, tempo):
    """Change speed, keep pitch."""
    out = subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", f"atempo={tempo:.4f}", "-f", "f32le", "-"],
        input=audio.astype("<f4").tobytes(), check=True, capture_output=True).stdout
    return np.frombuffer(out, dtype="<f4").astype(np.float64)


def nano(lesson, voice):
    """Nano's takes, with Kokoro reading any line that Nano could not get right.

    Nano has no speed setting. Kokoro at the level's speed is the yardstick: each person gets one tempo for the whole
    scene, so their voice keeps its own rhythm from line to line.
    """
    fallback, length = kokoro(lesson, voice), {}
    recorded = {}
    for i, item in enumerate(lesson["lines"]):
        path = takes.take(lesson, item) if "who" in item else None
        note = json.loads(path.with_suffix(".json").read_text()) if path else {"ok": False}
        if not note["ok"]:
            continue
        with wave.open(str(path.with_suffix(".wav"))) as f:
            assert f.getframerate() == SR and f.getnchannels() == 1 and f.getsampwidth() == 2
            audio = np.frombuffer(f.readframes(f.getnframes()), "<i2") / 32768
        recorded[i] = (audio, note["words"])
        if "say" not in item:  # laughs add time that is not speech
            mine, theirs = length.get(item["who"], (0, 0))
            length[item["who"]] = (mine + len(audio), theirs + len(fallback(item)[0]))
    tempo = {who: min(1.2, max(0.78, mine / theirs)) for who, (mine, theirs) in length.items()}
    index = {id(item): i for i, item in enumerate(lesson["lines"])}

    def say(item):
        found = recorded.get(index[id(item)])
        if not found:
            return fallback(item)
        (audio, words), speed = found, tempo.get(item["who"], 1.0)
        if abs(speed - 1) > 0.02:
            audio = stretch(audio, speed)
            words = [{"t": w["t"], "s": w["s"] / speed, "e": w["e"] / speed} for w in words]
        end = len(audio) / SR
        return audio, [{"t": w["t"], "s": min(w["s"], end), "e": min(w["e"], end)} for w in words]
    return say


def needs_references():
    lessons = [json.loads(p.read_text()) for p in DATA.glob("lessons/*/listening.json")]
    wanted = {(w["voice"], w.get("mood", "lively")) for x in lessons if x.get("engine") == "nano" for w in x["cast"].values()}
    return sorted(w for w in wanted if not takes.reference(*w).exists())


def write_references(voice):
    """A short clip of each cast voice for Nano to imitate."""
    for name, mood in needs_references():
        clip = takes.reference(name, mood)
        audio, _ = voice.say(takes.mood_text(name, mood), name)
        assert len(audio) > 5.5 * SR, f"{name} {mood}: Nano needs more than five seconds"
        clip.parent.mkdir(parents=True, exist_ok=True)
        tmp = clip.with_suffix(".tmp")
        with wave.open(str(tmp), "wb") as f:
            f.setnchannels(1), f.setsampwidth(2), f.setframerate(SR)
            f.writeframes((audio / np.abs(audio).max() * 0.8 * 32767).astype("<i2").tobytes())
        tmp.replace(clip)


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
    if lesson.get("engine") == "nano":
        heard.append(["nano", takes.VERSION])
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
        lesson = json.loads(path.read_text())
        if lesson.get("engine") == "nano" and takes.missing(lesson):
            continue  # nano/ is still recording; the previous version keeps playing meanwhile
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
            lesson = json.loads(path.read_text())
            say = (nano if lesson.get("engine") == "nano" else kokoro)(lesson, engine["voice"])
            scene, clean, timeline = mix(lesson, int(digest[:8], 16), say, engine["crowd"])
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
            if needs_references():
                engine.setdefault("voice", None) or engine.update(voice=Voice())
                write_references(engine["voice"])
            run(engine)
            time.sleep(5)
    run(engine, args)
