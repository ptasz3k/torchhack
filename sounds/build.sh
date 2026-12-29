#!/usr/bin/env bash
# Pobiera nagrania CC0 (sources.txt) do podanego katalogu i składa z nich web/sounds/pack.bin i index.json.
#   sounds/build.sh KATALOG_NA_POBRANE      wymaga curl, python3 i Dockera (ffmpeg)
set -euo pipefail
SRC=$(realpath -m "${1:?podaj katalog na pobrane nagrania}"); HERE=$(cd "$(dirname "$0")" && pwd); OUT=$HERE/../web/sounds
mkdir -p "$SRC" "$OUT"
grep -v '^#' "$HERE/sources.txt" | while read -r d u; do
  f=$SRC/$d/$(basename "$u"); [ -s "$f" ] && continue
  mkdir -p "$SRC/$d"; curl -fsSL -o "$f" "$u"
  case $f in *.zip) python3 -I -m zipfile -e "$f" "$SRC/$d/x";; esac
done
docker run --rm --network none --user "$(id -u):$(id -g)" --entrypoint bash -v "$SRC:/src:ro" -v "$HERE:/list:ro" -v "$OUT:/out" linuxserver/ffmpeg:latest /list/pack.sh
ls -l "$OUT"
