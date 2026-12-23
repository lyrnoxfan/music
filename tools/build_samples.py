"""Render the instrument bank: one PCM sample per patch and root note.

The recipes are the Echo Workshop oscillators (gen/echo.py at 399fa57, MIT).
Melodic patches are rendered every STRIDE semitones and pitch-shifted at most
one semitone in the browser; drums are rendered once. The bass-36, bass-46, bass-54 and kick-36 recordings selected for the
Draw a Song redesign are kept as versioned input assets rather than resynthesized,
so the full bank remains reproducible without changing their sound.

    python3 tools/build_samples.py                 # full bank -> samples/
    python3 tools/build_samples.py --quick /tmp/b  # sparse bank for smoke tests
"""
import argparse, hashlib, json, math, struct, wave
from pathlib import Path

import numpy as np

RATE = 22050
STRIDE = 2
# These four redesign recordings replaced the old oscillator output in 43d7b58.
# Store the authoritative inputs separately so regeneration does not overwrite them.
OVERRIDES = Path(__file__).resolve().parent / "workshop-overrides"
OVERRIDE_NAMES = {"bass-36.wav", "bass-46.wav", "bass-54.wav", "kick-36.wav"}
PATCHES = [
    dict(id="felt", name="毡音钢琴", duration=2.1, low=48, high=86, color="#426554", voice="lead"),
    dict(id="wood", name="木片琴", duration=1.0, low=48, high=86, color="#a36547", voice="lead"),
    dict(id="glass", name="玻璃钟", duration=1.9, low=48, high=86, color="#4e6c8b", voice="lead"),
    dict(id="pluck", name="拨弦", duration=1.3, low=48, high=86, color="#75638a", voice="lead"),
    dict(id="bass", name="圆低音", duration=0.9, low=36, high=59, color="#536353", voice="bass"),
    dict(id="air", name="风琴", duration=1.5, low=48, high=86, color="#8d6a73", voice="pad"),
    dict(id="kick", name="底鼓", duration=0.42, low=36, high=36, color="#6b6252", voice="drum"),
    dict(id="snare", name="沙鼓", duration=0.32, low=36, high=36, color="#6b6252", voice="drum"),
    dict(id="hat", name="细镲", duration=0.18, low=36, high=36, color="#6b6252", voice="drum"),
]


def pcm(patch, note, vel, rate):
    """One rendered note. Deterministic: the same patch, note and velocity give the same PCM."""
    duration, n = patch["duration"], round(patch["duration"] * rate)
    t = np.arange(n, dtype=np.float64) / rate
    f, strength, name = 440 * 2 ** ((note - 69) / 12), vel, patch["id"]
    rng = np.random.default_rng((note + 1) * 7937 + sum(map(ord, name)) * 31 + round(vel * 100))

    def part(freq, decay, phase=0.0):
        return np.sin(2 * np.pi * freq * t + phase) * np.exp(-t / decay) if freq < rate * .47 else np.zeros(n)

    if name == "felt":
        y = sum((strength ** (.4 + h * .12) / h ** 1.5) * part(f * h * (1 + .00013 * h * h), (.55 + 70 / f) / (1 + h * .18), .04 * h) for h in range(1, 13))
        y += rng.normal(0, 1, n) * np.exp(-t / .016) * .045 * strength
        env = 1 - np.exp(-t / .004)
    elif name == "wood":
        y = part(f, .28 + 15 / f) + .52 * strength * part(f * 3.98, .16) + .24 * strength ** 2 * part(f * 9.97, .065)
        env = 1 - np.exp(-t / .001)
    elif name == "glass":
        y = part(f, .9) + .4 * strength * part(f * 2.756, .65) + .24 * part(f * 5.404, .45) + .11 * strength ** 2 * part(f * 8.933, .32)
        y *= 1 + .13 * np.sin(2 * np.pi * 3.3 * t)
        env = 1 - np.exp(-t / .002)
    elif name == "pluck":
        y = sum((strength ** (h * .2) / h ** 1.1) * part(f * h * (1 + .000035 * h * h), (.48 + 12 / f) / (1 + h * .28), h * .12) for h in range(1, 15))
        env = 1 - np.exp(-t / .002)
    elif name == "bass":
        y = part(f, .44) + .24 * strength * part(f * 2, .24) + .1 * strength ** 2 * part(f * 3, .12)
        env = 1 - np.exp(-t / .007)
    elif name == "air":
        y = sum(np.sin(2 * np.pi * (f * h + (.15 if h % 2 else -.2)) * t) / h ** 2 * strength ** (h * .1) for h in range(1, 9))
        env = (1 - np.exp(-t / .08)) * np.exp(-t / .6) * (1 + .035 * np.sin(2 * np.pi * 5.1 * t))
    elif name == "kick":
        phase = 2 * np.pi * (42 * t + 80 * .035 * (1 - np.exp(-t / .035)))
        y = np.sin(phase) * np.exp(-t / .09) + .12 * rng.normal(0, 1, n) * np.exp(-t / .004)
        env = 1 - np.exp(-t / .0008)
    elif name == "snare":
        noise = rng.normal(0, 1, n)
        bright = noise - np.roll(noise, 1) * .7
        y = bright * np.exp(-t / .048) * .4 + part(180, .04) * .4
        env = 1 - np.exp(-t / .0005)
    else:
        noise = rng.normal(0, 1, n)
        y = (noise - np.roll(noise, 1)) * .3 * np.exp(-t / .024)
        env = 1 - np.exp(-t / .0003)
    y = y * env * strength
    # Fade the last quarter of the tail so a trimmed sample still ends silently.
    tail = int(n * .25)
    fade = np.ones(n)
    fade[-tail:] = .5 + .5 * np.cos(np.linspace(0, np.pi, tail))
    y *= fade * np.minimum(1, (duration - t) / .02)
    y = np.tanh(y * .65) * .64
    return (np.clip(y, -1, 1) * 32760).astype("<i2")


def wav(data):
    import io

    buf = io.BytesIO()
    with wave.open(buf, "wb") as handle:
        handle.setnchannels(1), handle.setsampwidth(2), handle.setframerate(RATE), handle.writeframes(data.tobytes())
    return buf.getvalue()


def build(out, stride, quick):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    files, hashes, audio = [], set(), 0
    for patch in PATCHES:
        notes = range(patch["low"], patch["high"] + 1, stride if patch["voice"] != "drum" else 1)
        for note in ([] if quick and patch["voice"] == "drum" and patch["id"] == "snare" else notes):
            name = f"{patch['id']}-{note}.wav"
            raw = (OVERRIDES / name).read_bytes() if name in OVERRIDE_NAMES else wav(pcm(patch, note, .8, RATE))
            digest = hashlib.sha256(raw).hexdigest()
            assert digest not in hashes, "duplicate sample: " + patch["id"] + str(note)
            hashes.add(digest)
            (out / name).write_bytes(raw)
            files.append(dict(id=f"{patch['id']}-{note}", bytes=len(raw), sha256=digest))
            audio += len(raw)
    # tools/build_bank.py reads these files and writes the single manifest for the whole bank.
    return len(files), audio


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", default="samples")
    parser.add_argument("--stride", type=int, default=STRIDE)
    parser.add_argument("--quick", action="store_true", help="every 12th root, for smoke tests")
    args = parser.parse_args()
    count, total = build(args.out, 12 if args.quick else args.stride, args.quick)
    print(f"{count} samples, {total / 1048576:.1f} MiB of WAV -> {args.out}")
