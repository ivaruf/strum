#!/bin/sh
# Build Strum's melody voice with raea: tools/audio/melody.tsx -> audio/melody.m4a.
#
#   sh tools/audio/build.sh        (any working directory)
#
# 1. fetches the Versilian vibraphone (CC0) with `raea sounds get` into media/sounds/ (ignored by git; only once)
#    and evens it: the library recorded each root at whatever level it came out at (the vibraphone's span 31 dB,
#    and its C5 is almost all left; starswing's build.sh found this), so each root is folded to mono and set to one
#    loudness, its loudest 400 ms at EVEN LUFS;
# 2. renders melody.tsx into out/melody.wav (raea renders offline, so no sound device);
# 3. encodes the take, whole, as mono AAC. Nothing is cut apart: the game slices the notes out itself.
#
# Needs raea (curl -fsSL https://raea.io/install | sh) and ffmpeg.
set -e
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:$PATH"
command -v raea > /dev/null || { echo "raea is not on PATH: curl -fsSL https://raea.io/install | sh"; exit 1; }
EVEN=-20

mmax() { # the loudest 400 ms of a file's first 1.5 s, in LUFS
  ffmpeg -hide_banner -nostdin -t 1.5 -i "$1" -af "apad=pad_dur=0.5,ebur128" -f null - 2>&1 |
    awk '/ M: *-?[0-9]/ { for (i = 1; i <= NF; i++) if ($i == "M:") { v = $(i + 1) + 0; if (m == "" || v > m) m = v } } END { print m }'
}

dir=media/sounds/vcsl-vibraphone
[ -d "$dir" ] || raea sounds get vcsl/vibraphone -o "$dir" | head -1
if [ ! -f "$dir/.even" ]; then
  for f in "$dir"/*.wav; do
    gain=$(awk "BEGIN { print $EVEN - ($(mmax "$f")) }")
    ffmpeg -hide_banner -nostdin -loglevel error -y -i "$f" -af "pan=mono|c0=0.5*c0+0.5*c1,volume=${gain}dB" -c:a pcm_f32le "$f.tmp.wav"
    mv "$f.tmp.wav" "$f"
  done
  touch "$dir/.even"
  echo "evened $dir"
fi

mkdir -p out ../../audio
raea render melody.tsx -o out/melody.wav | grep -E "raea render:|out/"
ffmpeg -hide_banner -nostdin -loglevel error -y -i out/melody.wav -ac 1 -ar 48000 -c:a aac -b:a 48k -movflags +faststart ../../audio/melody.m4a
ls -l ../../audio/melody.m4a | awk '{ printf "audio/melody.m4a: %d KB\n", $5 / 1024 }'
