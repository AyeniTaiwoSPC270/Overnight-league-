# Till Daddy Calls

The Season 3 trailer (60 s) and hype video (20 s), 1080x1920. Every shot is made in Blender. Real clips replace the 3D ones as they come in. A shot with neither shows a drawn stand-in with a label.

```bash
cd promo/daddy
python3 make-cut.py            # the edit: shot order, times and captions -> cut.json
python3 prep.py                # real clips in footage/ replace their stand-ins (names in footage/README.md)
node render.cjs trailer        # picture -> out/trailer-silent.mp4   (or: hype)
python3 mix.py trailer         # sound and final file -> out/trailer.mp4   (or: hype)
node render.cjs trailer stills 16.5,28   # a few frames to check the look
```

Needs Node with Playwright's Chromium, ffmpeg, and Python with numpy.

The 3D shots are in `blender/`. Only needed to change or remake them:

```bash
cd promo/daddy/blender
./setup.sh                     # once: Blender, the people maker, props (about 2 GB into $FILM_HOME, default ~/.cache/overnight-film)
./run.sh stills t07-onome=2    # one small test frame, 2 seconds into the shot -> look/
./all.sh                       # every shot -> frames/ (about 90 minutes on 4 cores; stop and restart any time)
python3 motion.py              # full size, 30 frames a second -> motion/, which the edit reads
```

- `film.py` holds the room, the street, the people and every shot. To remake a shot, delete its folder in `frames/` and `motion/`.
- The people are made-up characters, not likenesses of the players. The assets are CC0 (MakeHuman, Poly Haven).

- `record.py` records the narrator with ElevenLabs into `vo/`. Lines already recorded are kept: delete a file to retake it.
- `sfx/` is ElevenLabs sound generation. The music is made in `mix.py`.
- `temp-worst.mp3` and `temp-more.mp3` are stand-ins for people in the room. Real voices go in `footage/` as `say-question.*` and `say-one-more.*`.
- The numbers on screen come from Season 1 and 2 results: change them in `make-cut.py`.
- `footage/` and `out/` are not committed. This repo is public, so raw clips and photos of people stay out of it.
