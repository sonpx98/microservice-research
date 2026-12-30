"""Places and sound effects, synthesized in code so there are no sample files to license.

Every generator returns float audio at 24 kHz: ambiences stereo (2, n) at RMS 1, effects mono.
"""
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 24000


def band(x, low=None, high=None, order=2):
    if low and high:
        sos = butter(order, [low, high], "bandpass", fs=SR, output="sos")
    elif low:
        sos = butter(order, low, "highpass", fs=SR, output="sos")
    else:
        sos = butter(order, high, "lowpass", fs=SR, output="sos")
    return sosfilt(sos, x)


def unit(x):
    return x / (np.sqrt(np.mean(x**2)) + 1e-9)


def noise(rng, n, low=None, high=None):
    return np.stack([unit(band(rng.standard_normal(n), low, high)) for _ in range(2)])


def swell(rng, n, period, depth):
    """Slow random loudness curve, so beds never sound like a static hiss."""
    points = max(4, int(n / SR / period) + 3)
    return 1 + depth * np.interp(np.linspace(0, points - 1, n), np.arange(points), rng.uniform(-1, 1, points))


def scatter(rng, n, per_minute, make, level=(0.5, 1.0)):
    """Drop short sounds at random times and positions."""
    out = np.zeros((2, n))
    for _ in range(rng.poisson(per_minute * n / SR / 60)):
        s = make(rng) * rng.uniform(*level)
        at = rng.integers(0, max(1, n - len(s)))
        pan = rng.uniform(0.15, 0.85)
        s = s[: n - at]
        out[0, at:at + len(s)] += s * np.sqrt(1 - pan)
        out[1, at:at + len(s)] += s * np.sqrt(pan)
    return out


def ring(freqs, decay, dur, amps=None):
    t = np.arange(int(dur * SR)) / SR
    amps = amps or [1 / (i + 1) for i in range(len(freqs))]
    return sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t / (decay / (1 + i * 0.4))) for i, (f, a) in enumerate(zip(freqs, amps)))


def thud(rng, freq=90, decay=0.05, dur=0.25, grit=0.5):
    n = int(dur * SR)
    t = np.arange(n) / SR
    return (np.sin(2 * np.pi * freq * t) + grit * band(rng.standard_normal(n), high=900)) * np.exp(-t / decay)


def tones(notes, dur, decay=0.5):
    """Notes one after another, letting each ring over the next."""
    step = int(dur * SR)
    out = np.zeros(step * len(notes) + SR)
    for i, f in enumerate(notes):
        s = ring([f, f * 2, f * 3], decay, 1.0, [1, 0.3, 0.1])
        out[i * step:i * step + len(s)] += s[: len(out) - i * step]
    return out


# ── one-shot effects (`*name` lines in a script) ──

def click(rng):
    n = int(0.03 * SR)
    return band(rng.standard_normal(n), 1500, 7000) * np.exp(-np.arange(n) / SR / 0.006)


def clink(rng):
    f = rng.uniform(2100, 3400)
    return ring([f, f * 1.51, f * 2.27], 0.12, 0.5)


def steps(rng, count=5):
    out = np.zeros(int((count * 0.52 + 0.3) * SR))
    for i in range(count):
        s = thud(rng, rng.uniform(70, 100), 0.035, 0.2, 0.9)
        at = int((i * 0.52 + rng.uniform(0, 0.03)) * SR)
        out[at:at + len(s)] += s * rng.uniform(0.7, 1)
    return out


def door(rng):
    latch, body = click(rng), thud(rng, 65, 0.09, 0.5, 1.2)
    out = np.zeros(int(0.75 * SR))
    out[: len(latch)] += latch * 0.6
    out[int(0.16 * SR):int(0.16 * SR) + len(body)] += body
    return out


def knock(rng):
    out = np.zeros(int(0.9 * SR))
    for i in range(3):
        s = thud(rng, 180, 0.03, 0.2, 0.8)
        out[int(i * 0.2 * SR):int(i * 0.2 * SR) + len(s)] += s
    return out


def phone(rng):
    t = np.arange(int(1.6 * SR)) / SR
    warble = np.sin(2 * np.pi * np.where((t * 16).astype(int) % 2, 960, 1210) * t)
    return warble * ((t % 0.8) < 0.5) * 0.6


def buzz(rng):
    t = np.arange(int(1.3 * SR)) / SR
    return np.sign(np.sin(2 * np.pi * 155 * t)) * ((t % 0.65) < 0.4) * 0.3


def typing(rng):
    out = np.zeros(int(1.5 * SR))
    for at in np.cumsum(rng.uniform(0.07, 0.2, 10)):
        s, i = click(rng) * rng.uniform(0.4, 1), int(at * SR)
        out[i:i + len(s)] += s[: max(0, len(out) - i)]
    return out


def horn(rng):
    t = np.arange(int(0.5 * SR)) / SR
    return sum(np.sin(2 * np.pi * f * k * t) / k for f in (400, 505) for k in (1, 2, 3)) * np.minimum(1, (0.5 - t) * 20) * 0.4


def applause(rng, dur=2.6):
    n = int(dur * SR)
    out = scatter(rng, n, 7000, click).mean(0) + 0.15 * band(rng.standard_normal(n), 800, 5000)
    t = np.arange(n) / SR
    return out * np.minimum(1, t / 0.3) * np.clip((dur - t) / 1.2, 0, 1)


def pour(rng):
    n = int(1.8 * SR)
    t = np.arange(n) / SR
    return band(rng.standard_normal(n), 500, 3500) * np.minimum(1, t * 6) * np.clip((1.8 - t) * 4, 0, 1) * swell(rng, n, 0.06, 0.6)


def train(rng):
    n = int(3.5 * SR)
    t = np.arange(n) / SR
    rumble = unit(band(rng.standard_normal(n), 60, 700)) * np.sin(np.pi * t / 3.5) ** 2
    squeal = np.sin(2 * np.pi * (2300 - 90 * t) * t) * np.exp(-((t - 2.6) ** 2) / 0.15) * 0.15
    return rumble + squeal


SFX = {
    "door": door, "knock": knock, "phone": phone, "buzz": buzz, "typing": typing, "steps": steps, "horn": horn,
    "applause": applause, "pour": pour, "train": train,
    "clink": lambda r: clink(r),
    "beep": lambda r: ring([1900], 1.0, 0.12),
    "doorbell": lambda r: tones([659, 523], 0.45, 0.6),
    "bell": lambda r: ring([1760, 2640, 4100, 5300], 0.5, 1.4),
    "chime": lambda r: tones([523, 659, 784, 659], 0.38, 0.7),
    "jingle": lambda r: tones([392, 494, 587, 784, 587, 784], 0.19, 0.5),
}


# ── ambience beds ──

def chirp(rng):
    out = []
    for _ in range(rng.integers(2, 6)):
        n = int(rng.uniform(0.05, 0.12) * SR)
        f = np.linspace(rng.uniform(3000, 4200), rng.uniform(3500, 5200), n)
        out += [np.sin(2 * np.pi * np.cumsum(f) / SR) * np.hanning(n), np.zeros(int(0.05 * SR))]
    return np.concatenate(out)


def car(rng):
    n = int(rng.uniform(3, 6) * SR)
    return unit(band(rng.standard_normal(n), 100, 1100)) * np.hanning(n) ** 1.5


def clack(rng, n):
    """Two wheels over a rail joint, again and again."""
    out = np.zeros((2, n))
    for at in np.arange(0.4, n / SR - 0.6, 1.25):
        for d in (0, 0.17):
            s, i = thud(rng, 75, 0.05, 0.25, 0.9), int((at + d) * SR)
            out[:, i:i + len(s)] += s
    return out


def beat(n):
    t = np.arange(n) / SR
    kick = np.sin(2 * np.pi * 55 * t) * np.exp(-(t % 0.5) / 0.09)
    bass = np.sin(2 * np.pi * np.choose((t / 2).astype(int) % 4, [98, 110, 82, 73]) * t) * 0.4
    return np.stack([band(kick + bass, high=300)] * 2)


def loop(bed, rng, n):
    """Cut a stretch out of a prerendered bed (the crowd), starting anywhere."""
    at = rng.integers(0, bed.shape[1])
    reps = int(np.ceil((at + n) / bed.shape[1]))
    return np.tile(bed, reps)[:, at:at + n]


# name -> (reverb seconds, wet level, layers as (dB relative to the voices, generator)).
# Generators take (rng, n, crowd).
def _crowd(r, n, c): return loop(c, r, n)
def _far_crowd(r, n, c): return band(loop(c, r, n), high=900)
def _hum(r, n, c): return noise(r, n, 60, 260)
def _air(r, n, c): return noise(r, n, 150, 900)
def _traffic(r, n, c): return noise(r, n, 40, 420) * swell(r, n, 4, 0.5) + 0.9 * scatter(r, n, 14, car)
def _rain(r, n, c): return noise(r, n, 900, 7000) * swell(r, n, 3, 0.25) + 0.5 * scatter(r, n, 900, click, (0.1, 0.9))
def _wind(r, n, c): return noise(r, n, 80, 500) * swell(r, n, 2.5, 0.7)
def _waves(r, n, c): return noise(r, n, 200, 3500) * np.clip(swell(r, n, 3.2, 0.95), 0.05, None) ** 2
def _sizzle(r, n, c): return noise(r, n, 2500, 9000) * swell(r, n, 0.08, 0.5)


PLACES = {
    "cafe": (0.45, 0.16, [(-21, _crowd), (-36, _air), (-26, lambda r, n, c: scatter(r, n, 14, clink)), (-30, lambda r, n, c: scatter(r, n, 1.5, pour))]),
    "restaurant": (0.5, 0.16, [(-20, _crowd), (-24, lambda r, n, c: scatter(r, n, 24, clink))]),
    "party": (0.5, 0.18, [(-17, _crowd), (-18, lambda r, n, c: beat(n)), (-28, lambda r, n, c: scatter(r, n, 12, clink))]),
    "office": (0.35, 0.12, [(-34, _hum), (-31, _far_crowd), (-28, lambda r, n, c: scatter(r, n, 12, typing))]),
    "meeting": (0.4, 0.15, [(-38, _hum), (-40, lambda r, n, c: scatter(r, n, 3, typing))]),
    "home": (0.3, 0.10, [(-42, _hum), (-38, _far_crowd)]),
    "kitchen": (0.35, 0.13, [(-32, _sizzle), (-38, _hum), (-30, lambda r, n, c: scatter(r, n, 8, clink))]),
    "rain": (0.3, 0.10, [(-29, _rain), (-40, _hum)]),
    "street": (0.25, 0.06, [(-20, _traffic), (-32, _far_crowd), (-28, lambda r, n, c: scatter(r, n, 2, horn))]),
    "park": (0.2, 0.03, [(-32, _wind), (-28, lambda r, n, c: scatter(r, n, 16, chirp)), (-34, _far_crowd)]),
    "beach": (0.2, 0.02, [(-22, _waves), (-34, _wind)]),
    "station": (1.5, 0.22, [(-23, _crowd), (-28, _air), (-27, lambda r, n, c: scatter(r, n, 1.6, train)), (-34, lambda r, n, c: scatter(r, n, 8, steps))]),
    "airport": (1.3, 0.20, [(-23, _crowd), (-32, _air), (-36, lambda r, n, c: scatter(r, n, 6, steps))]),
    "train": (0.25, 0.08, [(-23, _hum), (-27, _air), (-24, lambda r, n, c: clack(r, n)), (-34, _far_crowd)]),
    "car": (0.12, 0.08, [(-22, _hum), (-31, _air)]),
    "shop": (0.5, 0.14, [(-27, _crowd), (-36, _hum), (-31, lambda r, n, c: scatter(r, n, 9, SFX["beep"]))]),
    "clinic": (0.4, 0.14, [(-38, _hum), (-34, _far_crowd), (-38, lambda r, n, c: scatter(r, n, 5, steps))]),
    "class": (0.6, 0.18, [(-31, _far_crowd), (-40, _hum)]),
    "hall": (1.2, 0.22, [(-34, _far_crowd), (-38, _air)]),
    "workshop": (0.7, 0.18, [(-28, _hum), (-29, lambda r, n, c: scatter(r, n, 14, knock)), (-32, _far_crowd)]),
    "studio": (0.12, 0.04, [(-60, _hum)]),
}


def ambience(place, rng, n, crowd):
    out = np.zeros((2, n))
    for db, make in PLACES[place][2]:
        out += _level(make(rng, n, crowd)) * 10 ** (db / 20)
    edge = min(n // 2, int(0.8 * SR))
    out[:, :edge] *= np.linspace(0, 1, edge)
    out[:, -edge:] *= np.linspace(1, 0, edge)
    return out


def _level(x):
    """Beds go to RMS 1. Sparse layers (a clink now and then) go to peak 4 instead, or silence would inflate them."""
    rms, peak = np.sqrt(np.mean(x**2)), np.abs(x).max()
    if peak < 1e-9:
        return x
    return x / rms if peak / rms < 8 else x * 4 / peak


def reverb(x, seconds, rng):
    """Stereo room tail for a (2, n) signal; same length in, same length out."""
    n = int(seconds * SR)
    ir = rng.standard_normal((2, n)) * np.exp(-6.9 * np.arange(n) / n)
    ir[:, : int(0.008 * SR)] = 0
    ir = np.stack([band(c, 150, 5000, 1) for c in ir])
    ir /= np.sqrt((ir**2).sum(1, keepdims=True))
    return np.stack([fftconvolve(a, b)[: x.shape[1]] for a, b in zip(x, ir)])


CHANNELS = ("phone", "pa", "radio", "far")


def channel(x, kind):
    """What the voice travels through. Returns (audio, gain, extra reverb wet)."""
    if kind == "phone":
        return unit_like(np.tanh(3 * band(x, 320, 3300, 4)), x), 0.8, 0.0
    if kind == "radio":
        return unit_like(np.tanh(2 * band(x, 200, 5000, 3)), x), 0.9, 0.0
    if kind == "pa":
        return unit_like(np.tanh(2 * band(x, 400, 4200, 3)), x), 0.8, 0.5
    if kind == "far":
        return band(x, high=3500), 0.5, 0.35
    return x, 1.0, 0.0


def unit_like(x, ref):
    return x * np.sqrt(np.mean(ref**2) / (np.mean(x**2) + 1e-12))
