#!/usr/bin/env python3
"""Gets real clips ready. Put files in footage/ named after a slot in cut.json (t01-street.mp4, t10-natty.mov, h-goal1.mp4, or a photo),
run this, and render again: each one replaces its stand-in. footage/starts.json can say where in the clip to begin, {"t10-natty": 2.5}."""
import json, pathlib, shutil, subprocess
from concurrent.futures import ThreadPoolExecutor
HERE = pathlib.Path(__file__).parent; F = HERE / 'footage'; OUT = F / '.frames'
VIDEO, PHOTO = {'.mp4', '.mov', '.m4v', '.webm', '.mkv', '.3gp'}, {'.jpg', '.jpeg', '.png', '.webp'}
need = {}
for cut in json.loads((HERE / 'cut.json').read_text()).values():
    for s in cut['shots']:
        if s['slot'] and s['slot'] != 'title': need[s['slot']] = max(need.get(s['slot'], 0), s['b'] - s['a'] + s.get('in', 0))
starts = json.loads((F / 'starts.json').read_text()) if (F / 'starts.json').exists() else {}
def probe(f, what, kind='v:0'): return subprocess.run(['ffprobe', '-v', 'error', '-select_streams', kind, '-show_entries', f'stream={what}', '-of', 'csv=p=0', str(f)], capture_output=True, text=True).stdout.strip().strip(',')
def one(item):
    slot, secs = item; f = next((x for x in sorted(F.glob(slot + '.*')) if x.suffix.lower() in VIDEO | PHOTO), None)
    if not f: return slot, 0
    d = OUT / slot; shutil.rmtree(d, ignore_errors=True); d.mkdir(parents=True); n = round(secs * 30) + 2
    cover = 'scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920'
    if f.suffix.lower() in PHOTO: src, vf = ['-loop', '1', '-framerate', '30', '-i', str(f)], f"scale=2160:3840:force_original_aspect_ratio=increase,crop=2160:3840,zoompan=z='1+0.0006*on':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=1080x1920:fps=30"
    else:
        hdr = probe(f, 'color_transfer') in ('arib-std-b67', 'smpte2084')  # iPhone HDR looks washed out unless it is tone-mapped
        src, vf = ['-ss', str(starts.get(slot, 0)), '-i', str(f)], ('zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,' if hdr else '') + cover + ',fps=30'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *src, '-vf', vf + ',format=yuvj420p', '-frames:v', str(n), '-q:v', '3', str(d / '%05d.jpg')], check=True)
    wav = OUT / f'{slot}.wav'; wav.unlink(missing_ok=True)
    if f.suffix.lower() in VIDEO and probe(f, 'codec_name', 'a:0'): subprocess.run(['ffmpeg', '-v', 'error', '-y', *src, '-vn', '-t', str(secs), '-ac', '1', '-ar', '48000', str(wav)], check=True)
    return slot, len(list(d.glob('*.jpg')))
if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(3) as ex: got = dict(ex.map(one, need.items()))
    (OUT / 'index.json').write_text(json.dumps({k: v for k, v in got.items() if v}))
    print('ready:', ', '.join(k for k, v in got.items() if v) or 'none'); print('still to film:', ', '.join(k for k, v in got.items() if not v) or 'none')
