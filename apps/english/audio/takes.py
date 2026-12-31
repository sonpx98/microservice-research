"""What the two audio containers agree on: where Nano leaves its takes, and which lines need one.

audio/  mixes scenes and reads with Kokoro      -> writes a reference clip per voice and mood
nano/   reads lines with Chatterbox Nano        -> writes one take per line, or a note that it failed
"""
import hashlib
import json
import os
from pathlib import Path

DATA = Path(os.environ.get("DATA_DIR", "/data"))
CACHE = DATA / ".cache" / "nano"
VERSION = 1  # bump to record every line again

US = {
    "calm": "Well, I suppose we could just sit here for a while. It's been a long day, hasn't it? You know, I was thinking about what you said, and I think you were right. Let's take our time.",
    "lively": "Wait, seriously? No way! That's incredible! Oh man, I can't believe we actually did it. Okay, okay, come on, let's go! We have to tell everyone right now!",
}
UK = {
    "calm": "Good morning, do come in. I've just put the kettle on, so there's no hurry at all. It was rather a long journey, wasn't it? Never mind. Sit down, and tell me all about it.",
    "lively": "Right then, what have we here? Oh dear, you've just missed it, I'm afraid! Never mind. Go on, quickly now, down the stairs and turn left! Good luck!",
}
MOODS = tuple(US)


def mood_text(voice, mood):
    return (UK if voice[0] == "b" else US)[mood]


def reference(voice, mood):
    return CACHE / "voices" / f"{voice}-{mood}.wav"


def take(lesson, item):
    """Path of a line's take, without suffix: .json always lands last, .wav beside it when the take is good."""
    who = lesson["cast"][item["who"]]
    key = json.dumps([VERSION, who["voice"], who.get("mood", "lively"), item.get("say", item["text"])])
    return CACHE / "takes" / hashlib.sha256(key.encode()).hexdigest()[:20]


def spoken(lesson):
    return [item for item in lesson["lines"] if "who" in item]


def missing(lesson):
    return [item for item in spoken(lesson) if not take(lesson, item).with_suffix(".json").exists()]
