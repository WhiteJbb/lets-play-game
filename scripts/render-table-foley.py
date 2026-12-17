#!/usr/bin/env python3
"""Build the optional mono foley atlas. Needs FFmpeg and the CC0 source folder.

See docs/table-foley.md for the provenance and source filenames. This script
never downloads anything; build/test uses the checked-in atlas.
"""
import argparse
import array
import json
import math
import sys
import subprocess
import tempfile
import wave
from functools import lru_cache
from pathlib import Path

RATE = 32_000
GUARD = 0.044  # silence between takes (larger than an encoded MP3 frame)


def frames(seconds):
    return round(seconds * RATE)


def edge_fades(values, intro=.003, outro=.017):
    for i in range(len(values)):
        gain = min(1, (i + 1) / frames(intro), (len(values) - i) / frames(outro))
        values[i] *= gain * gain * (3 - 2 * gain)
    return values


@lru_cache(maxsize=None)
def recording(path, low, high, tempo):
    filters = f'highpass=f={low}:p=2,lowpass=f={high}:p=2,atempo={tempo}'
    decoded = subprocess.check_output([
        'ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(path),
        '-af', filters, '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-'])
    samples = array.array('f')
    samples.frombytes(decoded)
    if sys.byteorder == 'big':
        samples.byteswap()
    step = frames(.003)
    curve = [max(map(abs, samples[i:i + step])) for i in range(0, len(samples), step)]
    threshold = max(curve) * .135
    heard = [i for i, v in enumerate(curve) if v > threshold]
    if not heard:
        raise ValueError(f'No audible signal: {path}')
    a = max(0, heard[0] * step - frames(.007))
    b = min(len(samples), (heard[-1] + 1) * step + frames(.016))
    peak = max(map(abs, samples[a:b]))
    return tuple(v / peak for v in samples[a:b])


class Take:
    def __init__(self, sources):
        self.src = sources
        self.samples = [0.] * frames(.72)

    def contact(self, name, at=0, gain=.2, span=.25, low=120, high=6500,
                tempo=1, seek=0, release=.014):
        source = self.src / name if name.startswith('wood') else self.src / 'Audio' / (name + '.ogg')
        data = recording(source, low, high, tempo)
        offset, first = frames(at), frames(seek)
        trimmed = edge_fades(list(data[first:first + frames(span)]), outro=release)
        for i, v in enumerate(trimmed):
            self.samples[offset + i] += gain * v
        return self

    def render(self, duration, target):
        values = edge_fades(self.samples[:frames(duration)])
        peak = max(map(abs, values))
        if peak < .015:
            raise ValueError('Silent contact')
        gain = (10 ** (target / 20)) / peak
        return [x * gain for x in values]


def design(src):
    takes = {k: [] for k in ['deal', 'play', 'draw', 'roll', 'roll-light', 'sticks', 'keep', 'score', 'wood', 'stone', 'tile', 'reveal', 'cup', 'chip', 'finish', 'finish-draw', 'finish-loss']}
    card = [1, 3, 4]
    slide = [2, 5, 8]
    for i in range(3):
        c, s = card[i], slide[i]
        front = f'card-place-{c}'
        slip = f'card-slide-{s}'
        chip = f'chip-lay-{i + 1}'
        wood = f'wood{[1, 2, 4][i]}.flac'
        single = f'die-throw-{i + 1}'
        takes['deal'].append(Take(src)
            .contact(slip, .012, .15, .12, high=5700)
            .contact(f'card-place-{[3, 1, 2][i]}', .091 + i*.007, .19, .12, high=6100)
            .contact(front, .180 - i*.007, .13, .13, high=4700)
            .contact(f'card-slide-{[4, 7, 1][i]}', .218, .096, .11, high=5300).render(.35, -17))
        takes['play'].append(Take(src).contact(slip, .006, .115, .063 + i*.008, high=5500)
            .contact(front, .039 + i*.007, .24, .13, high=6200).render(.21, -16))
        takes['draw'].append(Take(src).contact(f'card-slide-{[1, 4, 7][i]}', .006, .27, .16, high=6200)
            .contact(front, .113 - i*.009, .092, .10, high=3900).render(.23, -18))
        takes['roll'].append(Take(src)
            .contact(f'dice-shake-{i + 1}', .005, .095, .102, high=4700)
            .contact(f'dice-throw-{i + 1}', .062 + i*.012, .29, .42, low=105, high=4700, tempo=1.04 + .06*i, release=.032)
            .contact(f'die-throw-{(i + 1) % 4 + 1}', .315 + i*.018, .088, .17, low=115, high=3300, tempo=1.08, release=.032)
            .contact(wood, .435 - i*.012, .052, .11, low=140, high=2300, release=.020).render(.58, -12.5))
        takes['roll-light'].append(Take(src)
            .contact(single, .024 + i*.016, .23, .36, low=118, high=4800, tempo=1.02 + i*.055, release=.025)
            .contact(wood, .245 - i*.011, .082, .13, low=135, high=2300, release=.03).render(.43, -15.5))
        stick = Take(src).contact(f'card-slide-{[6, 3, 5][i]}', .006, .052, .075, high=3700)
        for j, (at, volume) in enumerate(zip([.094 + i*.021, .179 - i*.007, .241 + i*.028, .369 + i*.015], [.28,.21,.16,.10])):
            stick.contact(f'wood{[1, 4, 2, 3][(i+j)%4]}.flac', at, volume,
               .14 - j*.009, 106, [4080,3280,3930,2690][j], 1.0 + j*.08, release=.021)
        takes['sticks'].append(stick.contact(wood, .47 + i*.017, .045, .13, high=2100).render(.63, -12.5))
        takes['keep'].append(Take(src).contact(single, .005, .21, .092, high=4300, release=.027).render(.13, -22.5))
        takes['score'].append(Take(src).contact(slip, .002, .21, .100, low=260, high=4500, tempo=1.16)
            .contact(front, .072, .055, .085, high=2550).render(.18, -24))
        takes['wood'].append(Take(src).contact(wood, .008, .29, .122, 115, 3800, 1.10 + i*.09, release=.034)
            .contact(front, .025, .038, .1, 260, 5600).render(.17, -17))
        takes['stone'].append(Take(src).contact(wood, .009, .15, .10, 145, 4200, 1.2, release=.024)
            .contact(chip, .003 + i*.003, .17, .095, 510, 7200, 1.16, release=.021).render(.15, -16.5))
        takes['tile'].append(Take(src).contact(wood, .008, .15, .12, 170, 3200)
            .contact(single, .017 + i*.004, .20, .16, 300, 6600, release=.029).render(.20, -17.5))
        takes['reveal'].append(Take(src).contact(f'card-fan-{i%2+1}', .006, .13, .14, 220, 5500)
            .contact(front, .056 + i*.013, .22, .125, high=6000).render(.24, -17.8))
        takes['cup'].append(Take(src).contact(f'dice-grab-{i%2+1}', .04, .17, .203, low=130, high=4400, tempo=1.10)
            .contact(wood, .105 + i*.009, .085, .14, high=3050).render(.28, -18))
        takes['chip'].append(Take(src).contact(chip, .005, .24, .18, 230, 6300)
            .contact(f'chips-stack-{[1, 4, 6][i]}', .059 + i*.009, .085, .125, 175, 5400, release=.026).render(.23, -16.5))
        # A shut table, not a score jingle. The small physical variations make
        # the outcomes recognizable without a melodic penalty for losing.
        takes['finish'].append(Take(src).contact(front, .015, .11, .12, high=4000)
            .contact(wood, .091 + i*.009, .17, .115, low=112, high=3200)
            .contact(chip, .158 + i*.008, .073, .16, low=220, high=4700).render(.34, -21.5))
        takes['finish-draw'].append(Take(src).contact(wood, .018, .12, .108, low=125, high=3200)
            .contact(wood, .112 + i*.008, .105, .108, low=125, high=3200).render(.24, -24))
        takes['finish-loss'].append(Take(src).contact(slip, .012, .10, .133, high=3500)
            .contact(wood, .09 + i*.009, .18, .13, low=95, high=2800).render(.25, -23.5))
    return takes


def bank(takes, out):
    table = {}
    n = 0
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / 'foley.wav'
        with wave.open(str(path), 'wb') as audio:
            audio.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
            for name, clips in takes.items():
                table[name] = []
                for values in clips:
                    table[name].append([round(n / RATE, 6), round(len(values) / RATE, 6)])
                    pcm = array.array('h', (round(v * 32767) for v in values))
                    if sys.byteorder == 'big':
                        pcm.byteswap()
                    audio.writeframes(pcm.tobytes() + b'\0\0' * frames(GUARD))
                    n += len(values) + frames(GUARD)
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(path),
                        '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-q:a', '7', str(out)], check=True)
    return table


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sources', type=Path)
    options = parser.parse_args()
    root = Path(__file__).resolve().parent.parent
    out = root / 'web' / 'media' / 'table-foley.mp3'
    atlas = root / 'web' / 'foley-atlas.ts'
    takes = design(options.sources)
    data = bank(takes, out)
    atlas.write_text('// Generated by scripts/render-table-foley.py; start and duration in seconds.\n'
        + 'export const foley = ' + json.dumps(data, indent=2) + ' as const;\n', encoding='utf8')
    print(out.stat().st_size, 'bytes;', sum(map(len,takes.values())), 'takes')


if __name__ == '__main__':
    main()
