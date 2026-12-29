#!/bin/sh
# Dopisuje bibliotekę dźwięku "web3d" (port/winweb3d.c) do źródeł NetHacka. Uruchamiać w ich głównym katalogu; można wielokrotnie.
set -eu
grep -q soundlib_web3d include/sndprocs.h && exit 0
sed -i 's|^    soundlib_notused$|    soundlib_web3d,\n&|; s/^#if defined(SND_LIB_QTSOUND) || defined(SND_LIB_PORTAUDIO)/#if 1 || defined(SND_LIB_QTSOUND) || defined(SND_LIB_PORTAUDIO)/' include/sndprocs.h
# warunek był odwrócony (!wskaźnik), więc te efekty nigdy by nie zagrały
sed -i 's/if (iflags.sounds && !soundprocs.sound_soundeffect /if (iflags.sounds \&\& soundprocs.sound_soundeffect /' include/sndprocs.h
sed -i 's|^static struct sound_procs nosound_procs = {|extern struct sound_procs web3dsound_procs;\n\n&|
/^} soundlib_choices\[\] = {/,/^};/s|^};|    { \&web3dsound_procs },\n};|' src/sounds.c
sed -i '/^static struct soundlib_information soundlib_opts/,/^};/s|^    { 0, 0, 0, FALSE },|    { soundlib_web3d, "soundlib_web3d", "", FALSE },\n&|' src/mdlib.c
grep -q '^    soundlib_web3d' include/sndprocs.h && grep -q '^#if 1 || defined(SND' include/sndprocs.h
grep -q '&& soundprocs.sound_soundeffect  *\\' include/sndprocs.h
[ "$(grep -c 'web3dsound_procs' src/sounds.c)" = 2 ] && grep -q soundlib_web3d src/mdlib.c
