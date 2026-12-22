#!/bin/bash
# Renders every shot with four Blenders side by side, one core each. Stop it any time: it carries on from the frames that are missing.
cd "$(dirname "$0")"; export THREADS=1
Q=("t16-phone t06-specstar t01-street t09-room h-ring h-s15 h-s99"
   "t10-natty t07-onome t11-bolu t03-hands h-controller h-s106 h-s112"
   "t15-vincent t02-arrive t12-zion h-goal1 h-goal2 h-decline"
   "t05-scream t13-tolu t08-smile t14-mighty t04-backs h-scream2")
for i in "${!Q[@]}"; do ./run.sh render ${Q[$i]} > "queue$i.log" & done; wait
cat queue*.log; echo "frames: $(find frames -name '0*.jpg' | wc -l)"
