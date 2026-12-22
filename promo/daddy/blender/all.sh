#!/bin/bash
# Renders every shot with four Blenders side by side, one core each. What the hype video needs comes first, then the rest of the trailer.
# Stop it any time: it carries on from the frames that are missing.
cd "$(dirname "$0")"; export THREADS=1
Q=("h-scream2 t05-scream:18 h-ring   t05-scream t09-room t11-bolu t03-hands"
   "t02-arrive:32 t03-hands:10   t15-vincent t06-specstar t12-zion t02-arrive"
   "h-s15 h-s99 h-s106 h-s112 t06-specstar:5 t07-onome:5   t07-onome t04-backs t13-tolu"
   "t04-backs:11 h-goal1 h-goal2 h-controller h-decline   t01-street t08-smile t14-mighty t16-phone t10-natty")
for i in "${!Q[@]}"; do ./run.sh render ${Q[$i]} > "queue$i.log" & done; wait
cat queue*.log; echo "frames: $(find frames -name '0*.jpg' | wc -l)"
