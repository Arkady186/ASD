#!/bin/bash
# encode.sh framesDir outDir — собирает holl-to-kitchen.mp4 и holl-to-kitchen-back.mp4
#  framesDir: готовые кадры f0000.jpg … (после grade), k0.jpg берётся из assets/img/kitchen
#  начало: растворение из фото холла; конец: растворение в k0.jpg (финальный кадр сайта)
set -e
F=$1; O=$2
HOLL=/home/claude/asd/assets/img/holl.jpg; K0=/home/claude/asd/assets/img/kitchen/k0.jpg
CRF=${CRF:-23}; XF=0.9; N=$(ls $F/f*.jpg | wc -l); LEN=$(python3 -c "print($N/24)")
mkdir -p $O
ffmpeg -y -loglevel error -framerate 24 -i $F/f%04d.jpg -loop 1 -framerate 24 -t 1.3 -i $HOLL -loop 1 -framerate 24 -t $(python3 -c "print($XF+0.5)") -i $K0 \
 -filter_complex "\
[0:v]hqdn3d=2.0:2.0:7:7,scale=1280:720:flags=lanczos,unsharp=5:5:0.55:5:5:0,format=yuv420p,tpad=stop_mode=clone:stop_duration=$XF[film];\
[1:v]scale=2560:1440,zoompan=z='min(1.0+0.075*on/30,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1280x720:fps=24,format=yuva420p,fade=t=out:st=0.2:d=1.05:alpha=1[ph];\
[film][ph]overlay=0:0:eof_action=pass,format=yuv420p[a];\
[2:v]scale=1280:720:flags=lanczos,format=yuv420p,setsar=1[k];\
[a][k]xfade=transition=fade:duration=$XF:offset=$LEN,noise=alls=3:allf=t,format=yuv420p[o]" \
 -map "[o]" -c:v libx264 -preset veryfast -crf 10 -pix_fmt yuv420p $O/mid.mkv
ffmpeg -y -loglevel error -i $O/mid.mkv -c:v libx264 -preset slow -crf $CRF -pix_fmt yuv420p -profile:v high -movflags +faststart -an $O/holl-to-kitchen.mp4
ffmpeg -y -loglevel error -i $O/mid.mkv -vf "reverse" -c:v libx264 -preset slow -crf $CRF -pix_fmt yuv420p -profile:v high -movflags +faststart -an $O/holl-to-kitchen-back.mp4
ls -la $O
