# TorchHack

Interfejs 3D w przeglądarce dla oryginalnego silnika NetHack 5.0.1.

    ./build.sh    # pobiera źródła (jeśli ich brak) i kompiluje; zapisy gry zostają
    npm start     # http://localhost:5010 (inny port: PORT=8080 npm start)

Wymagania: gcc, make, bison, flex, git, nagłówki ncurses, Node 18+ i przeglądarka z WebGL2.

| Plik | Rola |
|---|---|
| `port/winweb3d.c` | port okien NetHacka: zdarzenia i pytania jako linie JSON na stdio |
| `server.mjs` | uruchamia silnik i łączy go z przeglądarką (SSE + POST, tylko localhost) |
| `web/app.js` | scena Three.js, HUD, okna dialogowe, sterowanie |
| `web/assets.js` | wczytywanie modeli z `web/models`, dobór do nazw potworów, przedmiotów i ekwipunku |
| `web/models.js` | proceduralne modele tam, gdzie nie ma gotowych |

Sterowanie jest pod F1 w grze. Ctrl+C w terminalu zapisuje trwającą grę.
Zapisy leżą w `engine/playground/save`; nie uruchamiaj ręcznie `make install` w `engine`, bo je kasuje.

NetHack: licencja NGPL (`engine/dat/license`). Three.js: MIT (`web/vendor/LICENSE`). Modele: CC0 (`web/models/CREDITS.md`). Pozostałe licencje: `web/licenses/`, strona dla graczy: `web/about.html`.

## Wersja bez serwera (WebAssembly)

`./build-wasm.sh` kompiluje silnik w kontenerze Dockera i składa w `dist/` samodzielną stronę. Potrzebny jest tylko Docker; źródła NetHacka pobiera `Dockerfile`.
Wystarczy dowolny serwer plików statycznych, np. `python3 -m http.server 5011 --bind 127.0.0.1 -d dist`.

- Silnik działa w Web Workerze gracza, więc każda przeglądarka ma własną grę i własne zapisy (IndexedDB).
- Punkt kontrolny powstaje po każdej turze; po zamknięciu lub odświeżeniu karty gra wraca do ostatniej tury.
- W jednej przeglądarce można grać tylko w jednej karcie naraz (Web Locks, wymaga https albo localhost).
- Na telefonie włącza się osobny układ: krzyżak, przyciski, gesty i lżejsza grafika (klasa `m` w `web/style.css`, sekcja „dotyk” w `web/app.js`).
- Dźwięki: `port/patch-sound.sh` włącza zdarzenia w silniku, `web/sound.js` je odtwarza, `sounds/build.sh KATALOG` pobiera nagrania CC0 i składa `web/sounds/`.
- Interfejs pochodzi z `web/` bez zmian; `wasm/local.js` podstawia lokalny silnik w miejsce serwera.

### Obraz z nginx

    docker build -t torchhack .
    docker run -d --name torchhack --restart unless-stopped --read-only --tmpfs /tmp -p 127.0.0.1:8080:8080 torchhack

Kontener działa bez roota i nie trzyma żadnego stanu (zapisy są u graczy), więc aktualizacja to podmiana obrazu.
Przed nim powinno stać reverse proxy z HTTPS: bez https nie działa blokada drugiej karty.
Zapisy są przypisane do adresu strony, więc zmiana domeny oznacza dla graczy pustą listę gier.

### GitHub i VPS

`.github/workflows/build.yml` po każdym pushu do `main` buduje obraz, testuje go (`wasm/test.mjs`) i publikuje dla x86 i ARM jako `ghcr.io/ptasz3k/torchhack:latest`. Tag `v1.2.3` daje dodatkowo obraz `1.2.3`. Pull requesty są tylko budowane i testowane.

Produkcja: https://torchhack.krahl.pl, `/opt/torchhack/compose.yml` w sieci `proxy_network`, HTTPS zapewnia Caddy. Aktualizacja na serwerze:

    cd /opt/torchhack && docker compose pull && docker compose up -d

## Licencja

NetHack General Public License (`LICENSE`), tak jak sam NetHack. Biblioteki i modele w `web/vendor/` i `web/models/` zachowują własne licencje (MIT i CC0).
