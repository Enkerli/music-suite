# Make a made-up Cushion answer for the Twirl sample take: the take's notes as plain sines (the "dry"
# sound Cushion heard) and the same through a simple reverb (the "wet" sound, with its tail).
import struct, sys, json, wave
import numpy as np
folder = sys.argv[1]
data = open(f"{folder}/take.mid", "rb").read()
assert data[:4] == b"MThd"
ntrk, div = struct.unpack(">HH", data[10:14])
pos, notes = 14, []
def vlq(b, i):
    v = 0
    while True:
        c = b[i]; i += 1; v = (v << 7) | (c & 0x7f)
        if not c & 0x80: return v, i
tempo = 500000
for _ in range(ntrk):
    assert data[pos:pos+4] == b"MTrk"
    ln = struct.unpack(">I", data[pos+4:pos+8])[0]; i, end = pos + 8, pos + 8 + ln; pos = end
    tick, run, on = 0, 0, {}
    while i < end:
        d, i = vlq(data, i); tick += d
        st = data[i]
        if st == 0xff:
            typ = data[i+1]; l, j = vlq(data, i+2)
            if typ == 0x51: tempo = int.from_bytes(data[j:j+3], "big")
            i = j + l; continue
        if st & 0x80: run = st; i += 1
        hi = run & 0xf0
        if hi in (0x80, 0x90):
            n, v = data[i], data[i+1]; i += 2
            if hi == 0x90 and v: on[n] = (tick, v)
            elif n in on: t0, v0 = on.pop(n); notes.append((t0, tick, n, v0))
        elif hi in (0xc0, 0xd0): i += 1
        else: i += 2
sec = lambda t: t / div * tempo / 1e6
rate, take = 16000, 8.0
dry = np.zeros(int(rate * take))
for t0, t1, n, v in notes:
    a, b = int(sec(t0) * rate), min(len(dry), int(sec(t1) * rate))
    if b <= a: continue
    tt = np.arange(b - a) / rate
    f = 440 * 2 ** ((n - 69) / 12)
    env = np.minimum(1, tt / 0.01) * np.minimum(1, (tt[-1] - tt + 1e-9) / 0.05)
    dry[a:b] += (v / 127) * 0.2 * env * (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(4 * np.pi * f * tt))
rng = np.random.default_rng(7)
tail = 2.5
ir = rng.standard_normal(int(rate * tail)) * np.exp(-np.arange(int(rate * tail)) / rate * 6.9 / tail)
ir *= 0.05
wet = np.convolve(dry, ir)[: len(dry) + len(ir)]
wet = 0.5 * np.pad(dry, (0, len(wet) - len(dry))) + wet
peak = max(np.abs(dry).max(), np.abs(wet).max())
def write(name, x):
    with wave.open(f"{folder}/{name}", "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes((np.clip(x / peak * 0.8, -1, 1) * 32767).astype("<i2").tobytes())
write("cushion-dry.wav", dry); write("cushion-wet.wav", wet)
print(len(notes), "notes", len(dry) / rate, len(wet) / rate)
