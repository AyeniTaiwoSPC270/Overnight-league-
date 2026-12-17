#!/bin/bash
# Lays the ElevenLabs sound effects on the 30 s timeline. Each cue: file, start second, volume.
set -e
cues=(
  "boom 0.3 1.0" "whoosh 1.1 0.8" "whoosh 3.2 0.8" "whoosh 6.4 0.8" "tick 6.7 0.7" "boom 8.2 0.6"
  "whoosh 9.6 0.8" "cheer 9.8 0.9" "whoosh 13.0 0.8" "cheer 13.3 0.9" "boom 16.7 1.0" "whoosh 19.6 0.8"
  "whoosh 22.8 0.8" "boom 23.2 0.8" "riser 25.1 0.9" "boom 27.6 1.0"
)
# The ambience clip tails off before 20 s, so two copies of its full part are crossfaded into one 30 s bed.
inputs=(-i sfx/ambience.mp3 -i sfx/ambience.mp3); filters="[0:a]atrim=0:17.5,asetpts=N/SR/TB[x];[1:a]atrim=0.5:17.5,asetpts=N/SR/TB[y];[x][y]acrossfade=d=3[bed];[bed]atrim=0:30,afade=t=in:d=0.6,afade=t=out:st=28.8:d=1.2,volume=0.55[a0];"; labels="[a0]"
for i in "${!cues[@]}"; do
  read -r f s v <<< "${cues[$i]}"; n=$((i+2))
  inputs+=(-i "sfx/$f.mp3")
  ms=$(python3 -c "print(int($s*1000))")
  filters+="[$n:a]adelay=${ms}|${ms},volume=$v[a$n];"; labels+="[a$n]"
done
filters+="${labels}amix=inputs=$(( ${#cues[@]} + 1 )):normalize=0:duration=longest,atrim=0:30,alimiter=limit=0.9,afade=t=out:st=29.3:d=0.7[mix]"
ffmpeg -y -v error "${inputs[@]}" -filter_complex "$filters" -map "[mix]" -ar 44100 -ac 2 mix.wav
ffmpeg -y -v error -i frames.mp4 -i mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart overnight-league-trailer.mp4
