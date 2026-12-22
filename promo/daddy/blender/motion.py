#!/usr/bin/env python3
"""Turns the Blender frames into full-size 30 fps shots for the edit: frames/<shot>/ -> motion/<shot>/ plus motion/index.json.
Shots rendered with fewer frames a second are filled in by following the movement between frames."""
import json, pathlib, re, shutil, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
H = pathlib.Path(__file__).parent; src = (H / 'film.py').read_text(); FPS = {m[2].replace('_', '-'): int(m[1] or 15) for m in re.finditer(r'@shot\([\d.]+(?:, (\d+))?\)\ndef (\w+)', src)}
lift = lambda a, b: f"curves=all='0/0 0.05/0.045 0.2/{a} 0.5/{b} 1/1'"   # brighter midtones, blacks stay black
FACE = lift(.27, .62) + ",curves=red='0/0 0.4/0.425 1/1':blue='0/0 0.4/0.385 1/1'"; LOUD = 'eq=gamma=.88:contrast=1.04:saturation=1.12'   # colour, shot by shot
GRADE = {**{k: FACE for k in 't06-specstar t07-onome t08-smile t10-natty t11-bolu t12-zion t13-tolu t14-mighty'.split()}, 't05-scream': LOUD, 'h-scream2': LOUD, 't15-vincent': lift(0.24, 0.56), 't02-arrive': lift(0.26, 0.58), 't04-backs': lift(0.26, 0.56), 't09-room': lift(0.22, 0.54), 't01-street': lift(0.24, 0.55)}
def one(d):
    n, fps = d.name, FPS.get(d.name, 15); o = H / 'motion' / n; k = len(list(d.glob('0*.jpg')))
    if o.exists() and len(list(o.glob('*.jpg'))) >= (k - 1) * 30 // fps: return n, len(list(o.glob('*.jpg')))
    shutil.rmtree(o, ignore_errors=True); o.mkdir(parents=True); fill = '' if fps >= 30 else 'minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none,'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(fps), '-i', str(d / '%05d.jpg'), '-vf', fill + GRADE.get(n, 'null') + ',scale=1080:1920:flags=lanczos,unsharp=5:5:0.5:5:5:0,format=yuvj420p', '-q:v', '3', str(o / '%05d.jpg')], check=True); return n, len(list(o.glob('*.jpg')))
if __name__ == '__main__':
    ds = [d for d in sorted((H / 'frames').iterdir()) if (d / '00002.jpg').exists() and (len(sys.argv) < 2 or d.name in sys.argv[1:])]
    with ThreadPoolExecutor(4) as ex: got = dict(ex.map(one, ds))
    f = H / 'motion/index.json'; old = json.loads(f.read_text()) if f.exists() else {}; old.update(got); f.write_text(json.dumps(old)); print(len(old), 'shots ready:', old)
