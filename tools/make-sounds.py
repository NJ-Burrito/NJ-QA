"""Render the NJ-QA notification sounds to brand/sounds/<name>.wav (stdlib only, no downloaded or licensed audio).

The recipes are the SOUNDS block of hub/js/core/notify-types.js (strict JSON between /*SOUNDS*/ and /*END*/), the same ones the hub
plays through Web Audio, so the toast and the hub sound alike. 22050 Hz, mono, 16-bit PCM with a plain 44-byte header (toast.ps1
scales the samples for the volume setting). Each note: sine or triangle (never square), linear attack, exponential release,
an optional quiet second partial, an optional vibrato (v depth, vr Hz), then a gentle one-pole low-pass. Every notification sound
stays <= 600 ms; the crew sounds (the /*CREW*/ block, brand/sounds/crew-<id>.wav) stay <= 700 ms.

    uv run tools/make-sounds.py          (or: python tools/make-sounds.py)
    python tools/make-sounds.py --check  exit 1 when a file is missing, stale or too long (600 / crew 700 ms)
"""
import json
import math
import os
import re
import struct
import sys
import wave

HOME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(HOME, 'hub', 'js', 'core', 'notify-types.js')
OUT = os.path.join(HOME, 'brand', 'sounds')
RATE = 22050
MAX_MS = 600
CREW_MAX_MS = 700


def block(text, name):
    m = re.search(r'/\*' + name + r'\*/(.*?)/\*END\*/', text, re.S)
    if not m:
        raise SystemExit('no /*' + name + '*/ block in ' + SRC)
    return json.loads(m.group(1))


def recipes():
    """[(file name, recipe, max ms)]: the notification types, then the crew."""
    text = open(SRC, encoding='utf-8').read()
    out = [(k, r, MAX_MS) for k, r in block(text, 'SOUNDS').items()]
    out += [('crew-' + k, r, CREW_MAX_MS) for k, r in block(text, 'CREW').items()]
    return out


def length_ms(rec):
    return max(n['t'] + n['d'] for n in rec['notes']) + 20


def render(rec):
    total = int(RATE * length_ms(rec) / 1000)
    buf = [0.0] * total
    for n in rec['notes']:
        start, dur = int(RATE * n['t'] / 1000), max(1, int(RATE * n['d'] / 1000))
        atk = max(1, int(RATE * n.get('a', 10) / 1000))
        f0, f1 = float(n['f']), float(n.get('f2', n['f']))
        g, h, wave_kind = float(n['g']), float(n.get('h', 0)), n.get('w', 'sine')
        vib, vr = float(n.get('v', 0)), float(n.get('vr', 0))
        phase = 0.0
        for i in range(dur):
            k = start + i
            if k >= total:
                break
            x = i / dur
            f = f0 * (f1 / f0) ** x  # exponential glide, like exponentialRampToValueAtTime
            if vib:  # vibrato: an LFO adding f0 * v Hz, like the hub's LFO into the oscillator frequency
                f += f0 * vib * math.sin(2 * math.pi * vr * i / RATE)
            phase += 2 * math.pi * f / RATE
            if wave_kind == 'triangle':
                s = 2 / math.pi * math.asin(math.sin(phase))
            else:
                s = math.sin(phase)
            if h:
                s += h / max(g, 1e-6) * math.sin(2 * phase)
            if i < atk:
                env = g * i / atk
            else:  # exponential release from g to 0.0001 at the end of the note
                env = g * (0.0001 / g) ** ((i - atk) / max(1, dur - atk))
            buf[k] += s * env
    # gentle one-pole low-pass (the hub uses a BiquadFilter low-pass at the same cutoff)
    lp = rec.get('lp', 6000)
    a = 1 - math.exp(-2 * math.pi * lp / RATE)
    y = 0.0
    for i, v in enumerate(buf):
        y += a * (v - y)
        buf[i] = y
    return buf


def write(path, samples):
    frames = b''.join(struct.pack('<h', max(-32768, min(32767, int(round(v * 32767))))) for v in samples)
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(frames)


def same(path, samples):
    with wave.open(path, 'rb') as w:
        if (w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()) != (1, 2, RATE, len(samples)):
            return False
        have = struct.unpack('<%dh' % len(samples), w.readframes(len(samples)))
    return all(abs(a - max(-32768, min(32767, round(v * 32767)))) <= 1 for a, v in zip(have, samples))


def main():
    check = '--check' in sys.argv
    os.makedirs(OUT, exist_ok=True)
    bad = 0
    for name, rec, cap in recipes():
        path = os.path.join(OUT, name + '.wav')
        ms = length_ms(rec)
        if ms > cap:
            print(f'FAIL {name}: {ms} ms > {cap} ms')
            bad += 1
            continue
        if check:
            ok = os.path.exists(path) and same(path, render(rec))   # the sound itself: a checkout or an unrelated edit changes the dates, not the samples
            print(('ok   ' if ok else 'STALE ') + name)
            bad += 0 if ok else 1
            continue
        samples = render(rec)
        peak = max(abs(v) for v in samples)
        write(path, samples)
        print(f'wrote {name}.wav  {ms} ms  peak {20 * math.log10(max(peak, 1e-9)):.1f} dBFS')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
