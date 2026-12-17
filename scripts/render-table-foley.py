#!/usr/bin/env python3
"""Render the original TABLE NO. 5 foley bank using Python and FFmpeg.

The profiles use filtered granular paper noise and damped material modes, not records
of players or stock recordings. Generate with: python3 scripts/render-table-foley.py
"""
import array
import math
import random
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

RATE = 32_000
SLOT = .50
R = random.Random(205)
SCENES = {}

def add(buf, start, seconds, alt, amp, sweep=0.0, modes=()):
    """Band-limited contact/drag transient, with optional resonances of the surface."""
    offset = int(start * RATE)
    n = min(int(seconds * RATE), len(buf) - offset)
    previous = low = slow = 0.0
    phases = [R.random() * math.tau for _ in modes]
    for i in range(n):
        t = i / RATE
        progress = i / max(1, n-1)
        decay = (1 - progress) ** 1.4 * min(1, t / .003)
        raw = R.uniform(-1, 1)
        filt = alt * (1 + sweep * progress)
        low += min(.91, (filt / RATE) * math.tau) * (raw - low)
        slow += .029 * (low - slow)
        resonance = sum(math.sin(math.tau * (freq * t + drift * t * t) + phase)
                        * weight * math.exp(-t * damping)
                        for (freq, drift, damping, weight), phase in zip(modes, phases))
        micro = .95 + .11 * math.sin(math.tau * 68 * t + previous)
        previous = .8 * previous + .16 * raw
        buf[offset+i] += amp * decay * ((low-slow) * micro + resonance)

def paper(buf, at, slide=.095, amp=.32, pitch=3300):
    add(buf, at, slide, pitch, amp, -.6)
    add(buf, at + slide * .72, .035, 5700, amp * .63, -.3)
    add(buf, at + slide * .87, .05, 990, amp * .42, -.3)

def knock(buf, at, loud=.35, edge=1.0):
    modes = [(240 * edge, -205, 90, .51), (610 * edge, -44, 125, .29),
             (1050 * edge, -180, 190, .13), (1570 * edge, -150, 138, .06)]
    add(buf, at, .073, 4000 * edge, loud, -.65, modes)

def clip(scene):
    SCENES[scene] = [0.0] * int(SLOT * RATE)
    return SCENES[scene]

b = clip("deal")
for i in range(3):
    paper(b, .018 + .071 * i, slide=.071, amp=.31 - i * .035, pitch=3400 + i * 275)
b = clip("play")
paper(b, .018, slide=.077, amp=.31, pitch=4100)
knock(b, .086, .19, .74)
b = clip("draw")
paper(b, .019, slide=.132, amp=.34, pitch=6300)
b = clip("roll")
for i, t in enumerate([.015,.034,.061,.114,.151,.184,.235,.282,.327]):
    knock(b, t, .42 * (1 - i * .065), R.uniform(.75, 1.25))
    add(b, t+.008,.037,2650,.08,.1)
b = clip("keep")
knock(b, .013, .24, 1.21)
b = clip("score")
knock(b, .015, .25, .83)
knock(b, .076, .16, 1.21)
b = clip("place")
knock(b, .019, .41, .74)
add(b,.043,.072,1800,.11,-.4)
b = clip("reveal")
paper(b, .01, slide=.12, amp=.45, pitch=5100)
paper(b, .105, slide=.08, amp=.22, pitch=4600)
b = clip("chip")
knock(b, .016, .29, 1.8)
knock(b, .059, .17, 1.5)
b = clip("turn")
knock(b, .011, .13, .86)
b = clip("finish")
for at, hz in [(0.014,330),(.111,440),(.208,522)]:
    add(b, at, .23, 1750, .23, -.55,
        [(hz,-58,25,.53),(hz*1.99,-61,56,.23),(hz*3.2,-80,100,.04)])


# Short, outcome-specific chimes struck on the same damped wooden instrument.
# Rise for win (above), paired notes for a draw, two warm descending notes for loss.
for scene, notes in (
    ("finish-draw", [(0.014,390),(.125,390)]),
    ("finish-loss", [(0.014,390),(.142,292)]),
):
    b = clip(scene)
    for at, hz in notes:
        add(b, at, .21, 1480, .2, -.45,
            [(hz,-53,25,.55),(hz*1.98,-58,61,.17),(hz*3.17,-70,100,.035)])

root=Path(__file__).resolve().parent.parent
out=root / "web" / "media" / "table-foley.mp3"
out.parent.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as d:
    wav=Path(d)/"foley.wav"
    with wave.open(str(wav),"wb") as w:
        w.setparams((1,2,RATE,0,"NONE","not compressed"))
        for name, samples in SCENES.items():
            peak=max(map(abs,samples))
            assert 0.025 < peak < .9, (name, peak)
            values=array.array("h",(round(x*32767) for x in samples))
            if sys.byteorder != "little":
                values.byteswap()
            w.writeframes(values.tobytes())
    subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-i",str(wav),
                    "-map_metadata","-1","-codec:a","libmp3lame","-q:a","6",str(out)],check=True)
print(out.name, out.stat().st_size, "bytes /", len(SCENES), "cues")
