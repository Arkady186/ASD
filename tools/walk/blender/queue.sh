#!/bin/bash
# ждём все 541 кадр фильма, затем считаем 10 видов кухни двумя процессами
cd /home/claude/bl
while [ $(ls frames/*.exr 2>/dev/null | wc -l) -lt 541 ]; do sleep 20; done
sleep 5
python3 still_k.py /home/claude/bl/kitchen 1600 900 20 0,2,4,6,8 1 > logs/k0.log 2>&1 &
python3 still_k.py /home/claude/bl/kitchen 1600 900 20 1,3,5,7,9 1 > logs/k1.log 2>&1 &
wait
echo done > logs/stills.done
