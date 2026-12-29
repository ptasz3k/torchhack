# TorchHack

NetHack 5.0.1 in 3D, in your browser. Play it here: https://torchhack.krahl.pl

It's the original NetHack engine compiled to WebAssembly, with a new interface made in Three.js. There are four views (isometric, top-down, third person, first person), sound, and a layout for phones.

I made it by prompting Claude. It's not an official NetHack release.

## Playing

- Press F1 in the game for the controls.
- The game is saved in your browser after every turn, so you can close the tab and come back later.
- Saves stay in that browser. They don't move to other devices.
- Only one tab at a time.

## Running it yourself

You only need Docker:

    docker build -t torchhack .
    docker run -d --name torchhack --read-only --tmpfs /tmp -p 127.0.0.1:8080:8080 torchhack

Then open http://localhost:8080. If you put it on a server, use HTTPS.

`./build-wasm.sh` puts the same site in `dist/`, and any static file server can host it.

GitHub Actions builds and tests the image on every push to `main` and publishes it as `ghcr.io/ptasz3k/torchhack`, for x86 and ARM.

## Native version

There is also a version with the engine running as a normal program behind a small Node server. It's for one player, on localhost only.

    ./build.sh
    npm start     # http://localhost:5010

It needs gcc, make, bison, flex, git, ncurses headers and Node 18+. Saves are in `engine/playground/save`. Don't run `make install` in `engine`, it deletes them.

## Files

- `port/` - NetHack window port, talks to the interface in JSON
- `web/` - the interface: 3D scene, controls, sound, models
- `wasm/` - WebAssembly build, browser saves, engine test
- `sounds/` - scripts that build the sound pack
- `server.mjs` - server for the native version

## License

NetHack General Public License, same as NetHack (see `LICENSE`). Models and sounds are CC0, Three.js is MIT. Credits are in `web/models/CREDITS.md`, `web/sounds/CREDITS.md` and on the [about page](https://torchhack.krahl.pl/about.html).
