#!/usr/bin/env python3
"""The edit. Writes cut.json: every shot (slot, scene, start, end) for the picture, read by scene.html, render.cjs and mix.py.
A slot is the file name to use in footage/ (t01-street.mp4 and so on). Times are seconds."""
import json, pathlib
def trailer():
    s = [  # slot, scene, end, what to film, extra
        ('t01-street', 'street', 3.6, 'Outside the shop at night', {}),
        ('t02-arrive', 'arrive', 7.0, 'People walking in', {}),
        ('t03-hands', 'hands', 9.3, 'Hands on a controller, close', {}),
        ('t04-backs', 'backs', 11.9, 'From behind the players, TV in front', {}),
        ('t05-scream', 'scream', 14.2, 'A real goal reaction', {}),
        ('t06-specstar', 'portrait', 18.2, 'Specstar, silent, looking at the camera', {'look': 'specstar'}),
        ('t07-onome', 'portrait', 26.0, 'Onome, silent, looking at the camera (10 s)', {'look': 'onome'}),
        ('t08-smile', 'portrait', 29.3, 'Specstar starts to smile', {'look': 'specstar', 'smile': 1, 'score': '10\u20136', 'at': 1.1}),
        ('t09-room', 'room', 30.9, 'Everyone in the room, facing the camera', {'line': 'Who\u2019s the worst player here?', 'at': 0.3}),
        ('t10-natty', 'portrait', 33.0, 'Natty answers', {'look': 'natty', 'name': 'NATTY', 'note': 'Scored 9 in one game. Didn\u2019t win.'}),
        ('t11-bolu', 'portrait', 35.1, 'Bolu answers', {'look': 'bolu', 'name': 'BOLU', 'note': '35 games. 20 defeats.'}),
        ('t12-zion', 'portrait', 37.2, 'Zion answers', {'look': 'zion', 'name': 'ZION', 'note': 'Lost 11\u20132.'}),
        ('t13-tolu', 'portrait', 39.3, 'Tolu answers', {'look': 'tolu', 'name': 'TOLU', 'note': 'Best defence. No trophy.'}),
        ('t14-mighty', 'portrait', 41.4, 'Mighty answers', {'look': 'mighty', 'name': 'MIGHTY', 'note': 'Finished 7th of 8.'}),
        ('t15-vincent', 'chair', 49.4, 'Vincent alone in the chair (10 s)', {}),
        ('t16-phone', 'phone', 55.0, 'Phone ringing on the table, a hand turns it over', {'flip': 3.2}),
        ('title', 'title', 60.0, None, {}),
    ]
    out, a = [], 0
    for slot, scene, b, film, x in s: out.append(dict(slot=slot, scene=scene, a=a, b=b, film=film, **x)); a = b
    return dict(dur=60, shots=out)
BEAT = 16 / 30   # 16 frames a beat, 112.5 BPM, so every cut lands exactly on a frame
def hype():
    G = lambda n, side: (f'h-goal{n}', 'goal', f'Goal {n}, PS5 recording', {'side': side, 'b3d': 'h-goal2' if n == 2 else 'h-goal1'})
    P = lambda **k: ('t16-phone', 'phone', None, {'ring': 1, 'b3d': 'h-decline' if k else 'h-ring', **k})
    SC = lambda n, m: (f'h-scream{n}', 'scream', f'Reaction {n}', {'mood': m, 'b3d': 't05-scream' if n == 1 else 'h-scream2'})
    S = lambda a, x, b: (None, 'score', None, {'home': a, 'res': x, 'away': b, 'b3d': {'15': 'h-s15', '9\u2013': 'h-s99', '6\u2013': 'h-s106', '2\u2013': 'h-s112'}[x[:2]]})
    hands, arrive = ('t03-hands', 'hands', None, {}), ('t02-arrive', 'arrive', None, {'in': 1.4})
    backs, drop = ('t04-backs', 'backs', None, {}), ('h-controller', 'drop', 'A controller put down in disgust', {})
    spec, ono = ('t06-specstar', 'portrait', None, {'look': 'specstar'}), ('t07-onome', 'portrait', None, {'look': 'onome'})
    vin = ('t15-vincent', 'chair', None, {})
    s = [(2, P()), (1, G(1, 1)), (1, SC(1, 0)),
         (1, P()), (1, hands), (1, G(2, -1)), (1, backs),
         (1, P()), (1, G(3, 1)), (1, SC(2, 1)), (1, S('SPECSTAR', '15\u20130', 'VINCENT')),
         (1, P()), (1, arrive), (1, drop), (1, S('ONOME', '9\u20139', 'NATTY')),
         (.5, P()), (.5, G(1, 1)), (.5, SC(1, 0)), (.5, spec), (.5, ono), (.5, S('ONOME', '6\u201310', 'SPECSTAR')), (.5, SC(2, 1)), (.5, G(2, -1)),
         (.5, P()), (.5, hands), (.5, S('ZION', '2\u201311', 'TOLU')), (.5, vin), (.5, drop), (.5, G(3, 1)), (.5, SC(1, 0)), (.5, backs), (.5, SC(2, 1)), (.5, G(1, 1)), (.5, S('SPECSTAR', '15\u20130', 'VINCENT')), (.5, SC(1, 0)),
         (2, P(decline=.8))]
    out, b = [], 0
    for n, (slot, scene, film, x) in s: out.append(dict(slot=slot, scene=scene, a=round(b * BEAT, 4), b=round((b + n) * BEAT, 4), film=film, **x)); b += n
    out.append(dict(slot='title', scene='title', a=round(b * BEAT, 4), b=20, film=None, late=1))
    return dict(dur=20, beat=BEAT, shots=out)
pathlib.Path(__file__).with_name('cut.json').write_text(json.dumps(dict(trailer=trailer(), hype=hype()), indent=1, ensure_ascii=False))
c = hype(); print('hype cuts stop at', c['shots'][-1]['a'], 's,', len(c['shots']), 'shots')
