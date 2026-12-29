#!/bin/bash
# Uruchamiane przez build.sh w kontenerze z ffmpeg: przycina, wyrównuje głośność, koduje do MP3 i skleja w jeden plik.
set -euo pipefail
T=$(mktemp -d); cd "$T"
declare -A S=([K]=50-rpg-sound-effects [H]=100-cc0-sfx [V]=100-cc0-sfx-2 [R]=80-cc0-rpg-sfx [C]=80-cc0-creature-sfx [D]=80-cc0-creture-sfx-2 [W]=40-cc0-water-splash-slime-sfx [M]=100-cc0-metal-and-wood-sfx [B]=25-cc0-bang-firework-sfx)
find_src() { local d=${1%%/*} n=${1#*/} f; d=${S[$d]:-$d}; f=$(find "/src/$d" -type f \( -name "$n.ogg" -o -name "$n.wav" -o -name "$n.mp3" -o -name "$n.flac" \) -not -path '*__MACOSX*' | sort | head -1); [ -n "$f" ] || { echo "brak nagrania $1" >&2; exit 1; }; echo "$f"; }
gain() { ffmpeg -hide_banner -nostats -i "$1" -af volumedetect -f null - 2>&1 | awk -v t="$2" '/mean_volume/{m=$(NF-1)}/max_volume/{x=$(NF-1)}END{g=t-m;l=-1.5-x+6;if(g>l)g=l;printf "%.1f",g}'; }
MP3="-ac 1 -ar 44100 -c:a libmp3lame -q:a 6 -map_metadata -1 -id3v2_version 0"
one() { # nagranie, limit, wynik
  local f; f=$(find_src "$1")
  ffmpeg -v error -i "$f" -ac 1 -ar 44100 -af "silenceremove=start_periods=1:start_threshold=-50dB,atrim=0:$2,areverse,afade=t=in:d=0.04,areverse" "$3.wav"
  ffmpeg -v error -i "$3.wav" -af "volume=$(gain "$3.wav" -20)dB,alimiter=limit=0.85:level=0" $MP3 "$3.mp3"
}
loop() { # początek, długość, zakładka, nagranie, wynik: koniec przenika w początek, potem 0,3 s zapasu na opóźnienie MP3
  local f L=$2 X=$3; f=$(find_src "$4")
  if [ "$X" = 0 ]; then ffmpeg -v error -i "$f" -ac 1 -ar 44100 -af "atrim=0:$L" "$5.b.wav"
  else ffmpeg -v error -ss "$1" -t "$(awk "BEGIN{print $L+$X}")" -i "$f" -ac 1 -ar 44100 "$5.a.wav"
    ffmpeg -v error -i "$5.a.wav" -filter_complex "[0]asplit=3[p][q][r];[p]atrim=0:$X,afade=t=in:d=$X:curve=qsin[a];[q]atrim=$L,asetpts=PTS-STARTPTS,afade=t=out:d=$X:curve=qsin[b];[a][b]amix=2:normalize=0[h];[r]atrim=$X:$L,asetpts=PTS-STARTPTS[c];[h][c]concat=n=2:v=0:a=1" "$5.b.wav"
  fi
  ffmpeg -v error -i "$5.b.wav" -filter_complex "[0]asplit[p][q];[q]atrim=0:0.3[t];[p][t]concat=n=2:v=0:a=1,volume=$(gain "$5.b.wav" -24)dB,alimiter=limit=0.85:level=0" $MP3 "$5.mp3"
}
: > pack.bin; off=0; J='{'
add() { local n; n=$(stat -c %s "$1"); cat "$1" >> pack.bin; R="[$off,$n"; off=$((off + n)); }
i=0; while read -r g max files; do [[ $g = '#' || -z $g ]] && continue
  k=0; for f in $files; do one "$f" "$max" "$g-$k" & k=$((k + 1)); i=$((i + 1)); (( i % 6 )) || wait; done
done < /list/list.txt; wait
while read -r g max files; do [[ $g = '#' || -z $g ]] && continue
  J+="\"$g\":["; k=0; for f in $files; do add "$g-$k.mp3"; J+="$R],"; k=$((k + 1)); done; J="${J%,}],"
done < /list/list.txt
while read -r g s l x f; do [[ $g = '#' || -z $g ]] && continue
  loop "$s" "$l" "$x" "$f" "loop-$g"; add "loop-$g.mp3"; L=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "loop-$g.b.wav"); J+="\"~$g\":[$R,$L]],"
done < /list/loops.txt
printf '%s}\n' "${J%,}" > /out/index.json; cp pack.bin /out/pack.bin
