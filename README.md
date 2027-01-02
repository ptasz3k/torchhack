# TorchHack

NetHack 5.0.1 in 3D, in your browser. Play it here: https://torchhack.krahl.pl

It's the original NetHack engine compiled to WebAssembly, with a new interface made in Three.js. There are four views (isometric, top-down, third person, first person), sound, and a layout for phones.

![Isometric view](docs/iso.jpg)

| Third person | First person | On a phone |
| --- | --- | --- |
| ![Third person view](docs/tpp.jpg) | ![First person view](docs/fpp.jpg) | ![Switching views and opening the large map on a phone](docs/phone.gif) |

The large map (F8):

![Large see-through map over the third person view](docs/map.jpg)

I made it by prompting Claude. It's not an official NetHack release.

## Playing

- Press F1 in the game for the controls. Keyboard, mouse, touch and gamepad all work.
- New to NetHack? Start with "Tutorial" on the start screen. "Play now" gives you a Valkyrie right away.
- Explore (F6) walks to unexplored places and stops when something happens. The original game doesn't have it; you can turn it off in Settings.
- F8, or the button next to the minimap, shows a large see-through map of the level over the game. It stays open while you walk. Gold squares are places you haven't explored yet. Click a square to go there. On a phone you can drag the map.
- F7 shows the levels you know, with maps. Hold the mouse over an item to see what it is.
- Quick slots above the action bar hold things to throw and wands. Press Alt+1 to Alt+4, or tap, then choose a direction. Press the same keys again to aim straight ahead. Right-click a slot (hold it on a phone) to change it.
- Hold Alt and press an arrow to walk diagonally; the floor shows which arrow goes where. Ctrl and an arrow turns you in place.
- F10, or a click on the status panel, opens the character sheet: statistics, equipment, known spells, skills, optional challenges, the main events of this game and your kills. You can cast a spell or advance a skill from there.
- F9 opens the notebook: creatures and items you know, also from earlier games, and a journal of this one. It is stored in your browser.
- "Past heroes" on the start screen lists your finished games, with their journals.
- Autopickup, text size, brightness, camera speed, battery saver, tips and sound are in Settings (top bar, or More on a phone). On a phone you can also hide the direction pad there.
- The weapon, shield and armor you use are visible on the hero, also in first person.
- Blood, marks left by fire, frost and lightning, different blows for different weapons, plants and dust in the torchlight. Blood and camera shake have switches in Settings.
- Some help that the original game doesn't have: a warning before you hit a creature that can kill you for it, a note if a corpse is safe to eat, advice when to pray, and short descriptions of creatures. You can also turn on a food bar and the current score. Each one has its own switch in Settings.
- When a game ends, you can save the full record of the hero to a text file.
- The game is saved in your browser after every turn, so you can close the tab and come back later.
- Saves stay in that browser. To move a game to another device, or just to keep a copy, use "Save to file" and "Load from file" on the start screen.
- After your first game it also works without the internet. If the browser offers it, use "Install" on the start screen (on an iPhone: Share, then Add to Home Screen) to get an icon and more room on the screen.
- Only one tab at a time.

## Running it yourself

You only need Docker:

    docker build -t torchhack .
    docker run -d --name torchhack --read-only --tmpfs /tmp -p 127.0.0.1:8080:8080 torchhack

Then open http://localhost:8080. If you put it on a server, use HTTPS.

To see how many people play, run `docker exec torchhack stats`. It counts page visits and started games per day. IP addresses are logged without the last part. To keep the log when you replace the container, add `-v torchhack-logs:/logs`.

`./build-wasm.sh` puts the same site in `dist/`, and any static file server can host it.

GitHub Actions builds and tests the image on every push to `main` and publishes it as `ghcr.io/ptasz3k/torchhack`, for x86 and ARM. Tags: `latest`, `sha-<commit>` and `<version>-<commit>`. The start screen shows the version and commit too; the version number is in `package.json`.

## Native version

There is also a version with the engine running as a normal program behind a small Node server. It's for one player, on localhost only.

    ./build.sh
    npm start     # http://localhost:5010

It needs gcc, make, bison, flex, git, ncurses headers and Node 22.13+. Saves are in `engine/playground/save`. Don't run `make install` in `engine`, it deletes them.

## Files

- `port/` - NetHack window port, talks to the interface in JSON
- `src/` - the interface in TypeScript: 3D scene, controls, sound. `app.ts` is the entry point, `types.ts` describes the messages from the engine
- `src/wasm/` - parts used only in the browser version: engine worker, saves
- `web/` - static files: page, styles, models, sounds, Three.js
- `wasm/` - WebAssembly build script and engine test
- `sounds/` - scripts that build the sound pack
- `server.mjs` - server for the native version

There is no bundler. The Docker build checks the types and compiles `src/` with plain `tsc`, and the native server strips the types on the fly.

## Assets

All models and sounds are CC0. Thanks to the people who made them:

- Models: [KayKit (Kay Lousberg)](https://www.kaylousberg.com/) - heroes, skeletons, dungeon; [Quaternius](https://quaternius.com/) - monsters, animals, weapons, items
- Sound effects: [rubberduck](https://opengameart.org/users/rubberduck), [Kenney](https://kenney.nl/)
- Ambience, fire and heartbeat: JaggedStone, PagDev, bart
- Animal sounds: AntumDeluge, Kerzoven, IgnasD, shadoWisp, gordonez

Full lists with sources: [models](web/models/CREDITS.md), [sounds](web/sounds/CREDITS.md).

## License

NetHack General Public License, same as NetHack (see `LICENSE`). Three.js is MIT. Other licenses are in `web/licenses/`.
