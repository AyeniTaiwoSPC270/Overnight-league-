# League trailer

The 30 second vertical hype video at `public/overnight-league-trailer.mp4`.

- `scene.html` draws every frame on a canvas: `draw(t)` paints the picture at `t` seconds, so a render is exact and repeatable. The numbers in it are real league data, typed in by hand: update them for a new season.
- `sfx/` holds the sound effects, made with ElevenLabs sound generation (whooshes, booms, crowd, riser, ticks and the night stadium bed).
- `mix.sh` lays the effects on the timeline (the `cues` list: file, second, volume) and joins them to the picture.

Re-make it (needs Node with Playwright's Chromium, and ffmpeg):

```bash
cd promo
node render.cjs stills   # a few PNG frames to check the look
node render.cjs video    # frames.mp4, silent
bash mix.sh              # mix.wav + overnight-league-trailer.mp4
cp overnight-league-trailer.mp4 ../public/
```

Fonts are Barlow Condensed and Inter (SIL Open Font License).
