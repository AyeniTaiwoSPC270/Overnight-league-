#!/usr/bin/env python3
"""Records the narrator with ElevenLabs, one file per line, into vo/. Existing files are kept: delete one to retake it.
   ELEVENLABS_API_KEY=... python3 record.py [line ...]"""
import json, os, sys, time, urllib.request, urllib.error, pathlib
from concurrent.futures import ThreadPoolExecutor
HERE = pathlib.Path(__file__).parent
ARMAN = 'YGoleLoJg5Y6OkKrTexX'   # Nigerian-accented male, "authoritative and commanding"
WILL = 'bIHbv24MWmeRgasZH58o'    # stand-in for the people in the room, until the real clips arrive
LINES = {
    '01-ten':      (ARMAN, "Ten o'clock, most people are heading home. ... These ones are just getting here."),
    '02-game':     (ARMAN, "They'll tell you it's only a game. ... Don't sit next to one of them when it's nil-nil."),
    '03-specstar': (ARMAN, "Specstar won the first season. ... Barely."),
    '04-onome':    (ARMAN, "Then Onome came back, went fourteen games without losing, and took it."),
    '05-one':      (ARMAN, "Only one person beat Onome all season."),
    '06-vincent':  (ARMAN, "Vincent played twenty-one games last season. ... Lost all twenty-one."),
    '07-missed':   (ARMAN, "Never missed a single one."),
    '08-late':     (ARMAN, "Season Three. ... Tell daddy you'll be late."),
    'temp-worst':  (WILL, "Who's the worst player here?"),
    'temp-more':   (WILL, "One more."),
}
def rec(name):
    voice, text = LINES[name]; out = HERE / 'vo' / f'{name}.mp3'
    if out.exists(): return f'{name}: kept'
    body = {'text': text, 'model_id': 'eleven_v4', 'voice_settings': {'stability': 0.5, 'similarity_boost': 0.8}}
    req = urllib.request.Request(f'https://api.elevenlabs.io/v1/text-to-speech/{voice}?output_format=mp3_44100_128', json.dumps(body).encode(),
                                 {'Content-Type': 'application/json', 'xi-api-key': os.environ.get('ELEVENLABS_API_KEY', 'proxy')})
    for wait in (3, 6, 0):
        try:
            with urllib.request.urlopen(req, timeout=50) as r:
                out.write_bytes(r.read()); return f"{name}: ok, cost {r.headers.get('character-cost')}"
        except urllib.error.HTTPError as e:
            msg = e.read().decode()[:300]
            if e.code != 429 or not wait: return f'{name}: FAILED {e.code} {msg}'
            time.sleep(wait)
if __name__ == '__main__':
    with ThreadPoolExecutor(2) as ex:
        for r in ex.map(rec, sys.argv[1:] or LINES): print(r, flush=True)
