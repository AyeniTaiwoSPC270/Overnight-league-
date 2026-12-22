#!/usr/bin/env python3
"""The sound for one cut: python3 mix.py <trailer|hype>. Narrator, room, effects, the clips' own sound and an original score made here with numpy.
Joins it to out/<cut>-silent.mp4 as out/<cut>.mp4. Real voices: footage/say-question.* and footage/say-one-more.* replace the two stand-in lines."""
import json, pathlib, re, subprocess, sys, wave
import numpy as np
HERE = pathlib.Path(__file__).parent; SR = 48000; which = sys.argv[1] if len(sys.argv) > 1 else 'trailer'
CUT = json.loads((HERE / 'cut.json').read_text())[which]; N = int(CUT['dur'] * SR); rng = np.random.default_rng(4)
def load(p, af='anull'): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-af', af, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(float)
def norm(x, peak=0.8): return x / (np.abs(x).max() + 1e-9) * peak
def fade(x, a=0.01, b=0.05): x = x.copy(); n, m = int(a * SR), int(b * SR); x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m); return x
def band(x, lo=0, hi=1e9): X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); X *= 1 / (1 + (lo / np.maximum(f, 1e-3)) ** 6) ** .5 / (1 + (f / hi) ** 6) ** .5; return np.fft.irfft(X, len(x))
def T(d): return np.arange(int(d * SR)) / SR
def track(): return np.zeros((N, 2))
def put(tr, x, t, g=1.0, pan=0.0):
    i = int(round(t * SR)); x = x[max(0, -i):]; i = max(0, i); x = x[: max(0, N - i)]
    tr[i:i + len(x), 0] += x * g * np.sqrt((1 - pan) / 2) * 1.414; tr[i:i + len(x), 1] += x * g * np.sqrt((1 + pan) / 2) * 1.414
def bed(p, a, b, g, tr, fi=0.4, fo=0.4):  # loops a short ambience with crossfades so no seam is heard
    x = load(p); x = x / (np.sqrt((x ** 2).mean()) + 1e-9) * 0.05; L, c = len(x), int(0.8 * SR); need = int((b - a) * SR); y = np.zeros(need + L); w = np.ones(L); w[:c] = np.sin(np.linspace(0, np.pi / 2, c)); w[-c:] = np.cos(np.linspace(0, np.pi / 2, c))
    for i in range(0, need, L - c): y[i:i + L] += x[: len(y) - i] * w
    put(tr, fade(y[:need], fi, fo), a, g)
def reverb(tr, secs=2.4, wet=0.3):
    t = T(secs); out = tr.copy()
    for c in (0, 1): ir = band(rng.standard_normal(len(t)) * np.exp(-t * 6.9 / secs), 180, 5200); ir /= np.sqrt((ir ** 2).sum()); n = N + len(ir); out[:, c] += wet * np.fft.irfft(np.fft.rfft(tr[:, c], n) * np.fft.rfft(ir, n), n)[:N]
    return out
# ---- instruments
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def piano(m, d=4.0, v=1.0):  # soft felt piano: a few slightly sharp partials, a dull attack and a little hammer noise
    t, f, x = T(d), hz(m), 0
    for k, a in enumerate([1, .42, .2, .1, .05, .025], 1): x = x + a * v ** (k * .3) * np.sin(2 * np.pi * f * k * np.sqrt(1 + 3e-4 * k * k) * t + k) * np.exp(-t * (0.7 + .55 * k) * (f / 220) ** .35)
    return fade(x * (1 - np.exp(-t * 180)) + band(rng.standard_normal(len(t)), 200, 1400) * np.exp(-t * 70) * .05, .002, .4) * .4 * v
def drone(m, d, v=1.0):
    t, f = T(d), hz(m); x = sum(np.sin(2 * np.pi * f * k * (1 + e) * t + k * 9 * e * 1e3) / k ** 1.5 for k in range(1, 7) for e in (-.0021, 0, .0019)); return x * (.8 + .2 * np.sin(2 * np.pi * .13 * t)) * .1 * v
def kick(v=1.0): t = T(.42); return np.sin(2 * np.pi * (46 * t + 95 / 26 * (1 - np.exp(-26 * t)))) * np.exp(-t * 8.5) * v
def shaker(v=1.0): t = T(.09); return band(rng.standard_normal(len(t)), 5200, 14000) * np.minimum(1, t / .012) * np.exp(-t * 42) * v
def clap(v=1.0): t = T(.3); e = sum(np.where(t >= o, np.exp(-(t - o) * 90), 0) for o in (0, .011, .023)) + np.exp(-t * 17) * .5; return band(rng.standard_normal(len(t)), 900, 5200) * e * .5 * v
def log(m, d=.42, v=1.0): t = T(d); f = hz(m); ph = 2 * np.pi * (f * t + f * .9 / 38 * (1 - np.exp(-38 * t))); return fade(np.tanh(2.4 * (np.sin(ph) + .35 * np.sin(2 * ph) * np.exp(-t * 16))) * np.exp(-t * 5.2), .002, .05) * .55 * v
def buzz(d=1.0): t = T(d); m = np.tanh(2.6 * np.sin(2 * np.pi * 163 * t + 1.2 * np.sin(2 * np.pi * 7 * t))) ; r = band(rng.standard_normal(len(t)), 700, 3600) * (np.sin(2 * np.pi * 163 * t) > .55); return fade(band(m, 120, 1500) * .5 + r * .5, .03, .05) * .8
ELEV = norm(load(HERE / 'sfx/buzz.mp3')[int(1.62 * SR):int(2.62 * SR)], .7)
def ring(d=1.0): x = buzz(d); n = min(len(x), len(ELEV)); x[:n] += fade(ELEV[:n], .03, .05) * .6; return x * .7
VOFX = 'highpass=f=70,equalizer=f=150:t=q:w=1.1:g=2.5,equalizer=f=3200:t=q:w=1.4:g=1.5,acompressor=threshold=-20dB:ratio=3:attack=6:release=140'
def vo(name): return norm(load(HERE / f'vo/{name}.mp3', VOFX), .85)
def said(name, temp):
    f = next(iter(sorted((HERE / 'footage').glob(f'say-{name}.*'))), None); return (norm(load(f, VOFX), .75), True) if f else (norm(load(HERE / f'vo/{temp}.mp3', 'highpass=f=140,lowpass=f=6500'), .6), False)
clipwav = lambda slot: HERE / 'footage/.frames' / f'{slot}.wav'
voice, room, fx, music, dry = track(), track(), track(), track(), track()
S = lambda n: HERE / 'sfx' / f'{n}.mp3'; OLD = lambda n: HERE.parent / 'sfx' / f'{n}.mp3'
def clips(only, g=.9):  # the sound recorded with the real shots
    for s in CUT['shots']:
        if s['slot'] and re.match(only, s['slot']) and clipwav(s['slot']).exists(): x = load(clipwav(s['slot'])); i = int(s.get('in', 0) * SR); put(dry, fade(norm(x[i:i + int((s['b'] - s['a']) * SR)], .8), .02, .04), s['a'], g)
if which == 'trailer':
    for n, t in [('01-ten', 1.3), ('02-game', 7.3), ('03-specstar', 14.8), ('04-onome', 18.5), ('05-one', 23.3), ('06-vincent', 42.4), ('07-missed', 47.2)]: put(voice, vo(n), t)
    clips(r't0[2459]|t1[0-4]')
    bed(S('street'), 0, 7.4, 1.0, room, .9, .7); bed(S('room'), 4.6, 14.4, 1.1, room, 1.6, .3); bed(S('room'), 14.2, 29.3, .3, room); bed(S('room'), 29.3, 41.4, 1.0, room, .1, .03); bed(S('room'), 49.4, 53.1, .35, room, .5, .05)
    if not clipwav('t05-scream').exists(): put(fx, fade(norm(load(S('scream')), .8)[int(.25 * SR):int(2.7 * SR)], .02, .35), 11.85, .75)
    q, real = said('question', 'temp-worst')
    if real or not clipwav('t09-room').exists(): put(dry, q, 29.55, .8, -.25)
    # score: starts on Specstar, stops dead before Vincent
    put(music, fade(drone(26, 15.1), 2.2, .03) + fade(drone(38, 15.1, .5), 4, .03), 14.2, .85)
    for t, m, v in [(14.3, 50, .8), (15.9, 57, .6), (17.4, 53, .65), (18.3, 46, .8), (19.6, 58, .55), (20.8, 62, .6), (21.9, 65, .55), (23.2, 45, .8), (24.4, 61, .5)]: put(music, piano(m, 5, v), t, .8, (m - 55) / 40)
    d = 3.0; tt = T(d); put(music, fade(band(sum(np.sin(2 * np.pi * hz(m) * tt * (1 + .0015 * np.sin(2 * np.pi * 5.3 * tt + m))) for m in (74, 77, 81)), 0, 4000) * (tt / d) ** 2 * (.75 + .25 * np.sin(2 * np.pi * 11 * tt)), .5, .02), 23.0, .06)
    put(music, piano(26, 5, 1) + piano(38, 5, .9), 26.0, 1.0); put(music, piano(33, 4, .8), 27.1, .8)
    b = 2.1 / 4  # the answers: a small dry groove, four beats to a face
    for i in range(20):
        t = 30.9 + i * b; put(music, kick(.5), t, .55 if i % 4 in (0, 2) else 0)
        for k in range(4): put(music, shaker([.5, .22, .38, .25][k]), t + k * b / 4 + (.012 if k % 2 else 0), .35, .3)
        for o, m in {0: [(0, 38), (.75, 38)], 1: [(.5, 41)], 2: [(.25, 36), (.75, 38)], 3: [(.5, 33)]}[i % 4]: put(music, log(m, .4, .8), t + o * b, .42, -.1)
    put(music, piano(53, 5, .55) + piano(57, 5, .42) + piano(60, 5, .36), 48.75, .6)   # one warm chord for Vincent
    for t in (49.9, 51.35): put(fx, ring(1.04), t, .5)
    put(fx, norm(load(S('flip')), .8), 52.92 - .26, .9); more, _ = said('one-more', 'temp-more'); put(dry, more, 53.75, .95)
    put(fx, norm(load(OLD('boom')), .8), 55.35, .55); put(music, piano(26, 4.6, 1), 55.45, 1.0)
    for t, m, v in [(55.75, 50, .8), (56.7, 57, .6), (57.6, 53, .6), (58.5, 50, .55)]: put(music, piano(m, 4, v), t, .75, (m - 53) / 30)
    TARGET = -16
else:
    B = CUT['beat']; shots = CUT['shots']; stop = next(s['a'] + s['decline'] for s in shots if s.get('decline'))
    put(voice, vo('08-late'), 15.25); clips(r'h-scream|h-goal|h-controller', .6)
    bed(S('room'), 0, stop, .9, room, .05, .01)
    for i, s in enumerate(shots):
        a, L = s['a'], s['b'] - s['a']; up = .5 + .5 * min(1, a / 12)
        if s['scene'] == 'phone': put(fx, ring(min(L, stop - a) if s.get('decline') else L), a, .5 + .2 * up)
        if s['scene'] == 'goal': put(fx, fade(norm(load(OLD('cheer')), .8)[int(.35 * SR):int((.35 + L + .15) * SR)], .01, .15), a, .5 * up); put(fx, kick(1.0), a + .2, .5)
        if s['scene'] == 'scream' and not clipwav(s['slot']).exists(): k = .9 if i % 2 else .7; put(fx, fade(norm(load(S('scream')), .8)[int(k * SR):int((k + L + .12) * SR)], .01, .12), a, .8 * up)
        if s['scene'] == 'drop': put(fx, norm(load(S('thud')), .8), a + .13 - .14, .9)
        if s['scene'] in ('score', 'portrait', 'chair'): put(fx, norm(load(OLD('boom')), .8)[: int(1.1 * SR)], a, .4 * up)
    beats = int(stop / B) + 1
    for i in range(beats):  # each bar adds something, until the call is declined and it all stops
        bar, t = i // 4, i * B
        if bar == 0: put(music, kick(.9), t, .6 if i % 2 == 0 else 0)
        else: put(music, kick(1), t, .75)
        if bar >= 1:
            for k in range(4): put(music, shaker([.5, .25, .42, .28][k] * (1 + bar * .08)), t + k * B / 4 + (.012 if k % 2 else 0), .5, .35)
        if bar >= 2:
            pat = {0: [(0, 38), (.75, 38)], 1: [(.5, 41), (.75, 43)], 2: [(.25, 38), (.75, 36)], 3: [(0, 33), (.5, 45), (.75, 43)]}[i % 4]
            for o, m in pat + ([(.25, 50)] if bar >= 4 and i % 2 else []): put(music, log(m, .4, .9), t + o * B, .5 + .03 * bar, -.12)
        if bar >= 3 and i % 2: put(music, clap(1), t, .5, .1)
        if bar >= 5: put(music, clap(.5), t + B * .75, .3, -.3)
    put(fx, norm(load(OLD('riser')), .7), stop - 2.45, .5)
    for tr in (room, fx, music): n = int(stop * SR); tr[n:n + 240] *= np.linspace(1, 0, 240)[:, None]; tr[n + 240:] = 0
    put(fx, norm(load(S('flip')), .8), stop - .26, .7); put(music, piano(26, 4.5, 1) + piano(38, 4.5, .6), 15.35, .8); put(music, piano(50, 3, .7), 17.9, .6)
    TARGET = -14
env = np.abs(voice).max(1); k = int(.12 * SR); env = np.convolve(env, np.ones(k) / k, 'same'); duck = (1 - .55 * np.clip(env / .16, 0, 1))[:, None]  # everything steps back while the narrator talks
out = reverb(voice, 1.3, .07) * .95 + dry + reverb(room + fx, .7, .12) * duck + reverb(music, 2.8, .32) * duck * .8
end = int(.5 * SR); out[-end:] *= np.linspace(1, 0, end)[:, None]; out = out / max(1, np.abs(out).max() / .97)
(HERE / 'out').mkdir(exist_ok=True); wav = HERE / 'out' / f'{which}.wav'
with wave.open(str(wav), 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(out, -1, 1) * 32767).astype('<i2').tobytes())
def lufs(f, af=''): r = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(f), '-af', af + 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr; return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', r)[-1]), float(re.findall(r'Peak:\s+(-?[\d.]+) dBFS', r)[-1])
gain = TARGET - lufs(wav)[0]; af = f'volume={gain:.2f}dB,alimiter=limit=0.8:attack=4:release=80:level=false'
silent = HERE / 'out' / f'{which}-silent.mp4'; final = HERE / 'out' / f'{which}.mp4'
if silent.exists():
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', str(silent), '-i', str(wav), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', af, '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-t', str(CUT['dur']), '-movflags', '+faststart', str(final)], check=True); print(which, 'loudness %.1f LUFS, true peak %.1f dB' % lufs(final))
