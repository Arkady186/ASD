#!/bin/bash
# encode.sh framesDir outDir — собирает holl-to-kitchen.mp4 и holl-to-kitchen-back.mp4 (растворение из фото холла в начале)
set -e
F=$1; O=$2; HOLL=/home/claude/asd/assets/img/holl.jpg; CRF=${CRF:-24}
mkdir -p $O
# промежуточный кадровый ролик почти без потерь: сначала растворение из фото холла, потом сам фильм
ffmpeg -y -loglevel error -framerate 24 -i $F/f%04d.jpg -loop 1 -framerate 24 -t 1.3 -i $HOLL \
 -filter_complex "[1:v]scale=2560:1440,zoompan=z='min(1.0+0.075*on/30,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1280x720:fps=24,format=yuva420p,fade=t=out:st=0.2:d=1.05:alpha=1[ph];[0:v]format=yuv420p[v0];[v0][ph]overlay=0:0:eof_action=pass,format=yuv420p[o]" \
 -map "[o]" -c:v libx264 -preset veryfast -crf 10 -pix_fmt yuv420p $O/mid.mkv
VF="hqdn3d=1.2:1.2:5:5"
ffmpeg -y -loglevel error -i $O/mid.mkv -vf "$VF" -c:v libx264 -preset slow -crf $CRF -pix_fmt yuv420p -profile:v high -movflags +faststart -an $O/holl-to-kitchen.mp4
ffmpeg -y -loglevel error -i $O/mid.mkv -vf "reverse,$VF" -c:v libx264 -preset slow -crf $CRF -pix_fmt yuv420p -profile:v high -movflags +faststart -an $O/holl-to-kitchen-back.mp4
ls -la $O
