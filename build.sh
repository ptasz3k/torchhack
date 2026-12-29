#!/usr/bin/env bash
# Pobiera NetHack 5.0.1, dodaje port okien web3d i kompiluje. Zapisy gry zostają.
set -euo pipefail
cd "$(dirname "$0")"
[ -d engine ] || git clone --depth 1 -b NetHack-5.0.1_Release https://github.com/NetHack/NetHack engine
cp port/winweb3d.c engine/win/shim/winweb3d.c
cd engine
if ! grep -q web3d_procs src/windows.c; then
  sed -i 's|^static struct win_choices {|extern struct window_procs web3d_procs;\n\n&|; s|^    { 0, 0 CHAINR(0) } /\* must be last \*/|    { \&web3d_procs, 0 CHAINR(0) },\n&|' src/windows.c
  sed -i 's|^WINOBJ = $(WINOBJ0)$|WINOBJ = $(WINOBJ0) $(TARGETPFX)winweb3d.o|' sys/unix/hints/linux.501
  sed -i 's|^$(TARGETPFX)winshim.o: |$(TARGETPFX)winweb3d.o: ../win/shim/winweb3d.c $(HACK_H)\n\t$(TARGET_CC) $(TARGET_CFLAGS) -c -o $@ ../win/shim/winweb3d.c\n&|' sys/unix/Makefile.src
fi
sh ../port/patch-sound.sh
(cd sys/unix && sh setup.sh hints/linux.501)
make -j"$(nproc)" all
# "make install" kasuje zapisy, więc przy aktualizacji używamy "update"
if [ -x playground/nethack ]; then make update; else make install; fi
