"""Placeholder sound effects, synthesized so the repo has no licensing questions.
Regenerate with: python3 scripts/assets/make-sounds.py assets/sounds
Replace with real sound design later; keep the file names (src/audio/sfx.ts)."""
import math, random, struct, sys, wave

RATE = 44100
out = sys.argv[1] if len(sys.argv) > 1 else 'assets/sounds'
random.seed(7)

def tone(freqs, dur, vol=0.35, decay=8.0, attack=0.004, bend=0.0):
    n = int(RATE * dur)
    for i in range(n):
        t = i / RATE
        env = min(1.0, t / attack) * math.exp(-decay * t)
        f_mul = 1 + bend * t
        yield vol * env * sum(math.sin(2 * math.pi * f * f_mul * t) for f in freqs) / len(freqs)

def noise(dur, vol=0.3, decay=30.0):
    for i in range(int(RATE * dur)):
        t = i / RATE
        yield vol * math.exp(-decay * t) * (random.random() * 2 - 1)

def mix(*parts):
    parts = [list(p) for p in parts]
    n = max(len(p) for p in parts)
    return [sum(p[i] for p in parts if i < len(p)) for i in range(n)]

def seq(*parts):
    return [s for p in parts for s in p]

def write(name, samples):
    with wave.open(f'{out}/{name}', 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, s)) * 32767)) for s in samples))

# UI
write('select.wav', tone([1800], 0.05, vol=0.22, decay=60))
write('deselect.wav', tone([1300], 0.05, vol=0.18, decay=60))
write('discard.wav', mix(noise(0.18, vol=0.25, decay=18), tone([220], 0.15, vol=0.15, decay=20, bend=-1.5)))
write('play.wav', mix(noise(0.08, vol=0.2, decay=40), tone([330, 495], 0.12, vol=0.2, decay=25)))
# Scoring: chips climb a pentatonic ladder as a hand scores.
ladder = [880, 988, 1109, 1319, 1480, 1760, 1976, 2217]
for i, f in enumerate(ladder):
    write(f'chip-{i}.wav', tone([f, f * 1.5], 0.11, vol=0.28, decay=28))
write('chip.wav', tone([880, 1320], 0.12, decay=25))  # kept for the native check screen
write('mult.wav', tone([392, 587], 0.18, vol=0.4, decay=16))
write('xmult.wav', mix(tone([196, 294, 392], 0.45, vol=0.5, decay=6, bend=0.4), noise(0.2, vol=0.25, decay=14)))
write('total.wav', seq(tone([784, 1175], 0.07, decay=30), tone([1047, 1568], 0.22, vol=0.4, decay=9)))
# Moments
write('upgrade.wav', seq(*[tone([f, f * 2], 0.07, vol=0.3, decay=20) for f in (659, 880, 1175, 1568)]))
write('clear.wav', seq(*[tone([f, f * 2], 0.13, decay=10) for f in (523.25, 659.25, 783.99, 1046.5)]))
write('lose.wav', seq(*[tone([f], 0.2, vol=0.35, decay=6) for f in (392, 349, 311, 262)]))
write('contribute.wav', seq(tone([523, 784], 0.1, decay=14), tone([659, 988], 0.1, decay=14), tone([784, 1175, 1568], 0.35, vol=0.4, decay=5)))
# Card variants
write('lucky.wav', seq(*[tone([f, f * 1.5], 0.05, vol=0.25, decay=30) for f in (1319, 1568, 1976, 2637)]))
write('shatter.wav', mix(noise(0.35, vol=0.45, decay=11), *[seq([0.0] * int(RATE * d), tone([f], 0.12, vol=0.18, decay=26)) for d, f in ((0.0, 3520), (0.04, 2960), (0.09, 4186), (0.15, 2489))]))
