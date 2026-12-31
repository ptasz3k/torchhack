#!/usr/bin/env bash
# Uruchamiane w Dockerfile. Nakłada zmiany na źródła NetHacka w /build i kompiluje do WebAssembly.
set -euo pipefail
cd /build
sed -i 's|^static struct win_choices {|extern struct window_procs web3d_procs;\n\n&|; s|^    { 0, 0 CHAINR(0) } /\* must be last \*/|    { \&web3d_procs, 0 CHAINR(0) },\n&|' src/windows.c
grep -q '&web3d_procs' src/windows.c
sh /wasm/patch-sound.sh
P1=sys/unix/hints/include/cross-pre1.501 P2=sys/unix/hints/include/cross-pre2.501
sed -i '/^ifdef CROSS_TO_WASM/,/^endif/s|^HACKDIR=/$|HACKDIR=/nh|' $P1
sed -i '/^ifdef CROSS_TO_WASM/,/^endif  # CROSS_TO_WASM/{
s|\.\./win/shim/winshim\.c$|& ../win/shim/winweb3d.c|
s|$(TARGETPFX)winshim\.o$|& $(TARGETPFX)winweb3d.o|
s|SYSCF_FILE=\\"/sysconf\\"|SYSCF_FILE=\\"/nh/sysconf\\" -DSELF_RECOVER|
s|^EMCC_CFLAGS += -Werror|EMCC_CFLAGS += -sSUPPORT_LONGJMP=emscripten|
s|$(WASM_DATA_DIR)@/$|$(WASM_DATA_DIR)@/nh|
s|^EMCC_LFLAGS += -lidbfs.js|EMCC_LFLAGS += -sSUPPORT_LONGJMP=emscripten -sEXIT_RUNTIME=1 -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=2MB -sASYNCIFY_STACK_SIZE=262144 -sENVIRONMENT=worker,node|
s|, "IDBFS"||
}' $P2
grep -q 'winweb3d.o' $P2; grep -q '@/nh' $P2
# libnhmain.c nie kończy trybu odtwarzania (unixmain.c to robi), więc bez tego gra
# po pierwszym odświeżeniu karty przestałaby zapisywać punkty kontrolne
sed -i 's|^\( *\)resuming = TRUE; /\* not starting new game \*/|&\n\1program_state.in_self_recover = FALSE;|' sys/libnh/libnhmain.c
grep -q 'in_self_recover = FALSE' sys/libnh/libnhmain.c
# nasze okno od pierwszej chwili: domyślne „shim” połyka komunikaty o błędach w opcjach gracza
sed -i 's|choose_windows(DEFAULT_WINDOW_SYS);|choose_windows("web3d");|' sys/libnh/libnhmain.c
grep -q 'choose_windows("web3d")' sys/libnh/libnhmain.c
# jedna osoba na przeglądarkę: pliki gry noszą imię postaci, bez limitu graczy
sed -i 's/^MAXPLAYERS=.*/MAXPLAYERS=0/; s/^OPTIONS=perm_invent/#&/; s/^WIZARDS=.*/WIZARDS=/' sys/libnh/sysconf
(cd sys/unix && sh setup.sh hints/linux.501)
make -j"$(nproc)" CROSS_TO_WASM=1 WANT_WIN_TTY=0 all > /tmp/log 2>&1 || { grep -n -i 'error\|\*\*\*' /tmp/log | cut -c1-300 | tail -30; exit 1; }
ls -l targets/wasm/nethack.js targets/wasm/nethack.wasm
