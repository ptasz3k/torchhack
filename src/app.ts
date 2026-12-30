import * as A from './assets.js';
import { drawStart } from './start.js';
import { frame } from './loop.js';
import { G, cells, ents } from './state.js';
import { cams } from './camera.js';
import { camera, renderer } from './scene.js';
import { dots, pass, pathKey } from './pointer.js';
import { handle } from './protocol.js';
import type { EngineMessage } from './types.js';
import { dirKey } from './keyboard.js';
import './nearby.js';
import './settings.js';
import './levels.js';
import './report.js';
import { drawExplore } from './explore.js';

drawStart();
drawExplore();
requestAnimationFrame(frame);
// dostęp dla testów i konsoli
Object.assign(window, {
  __nh: {
    cam: () => ({ view: G.view, ...cams[G.view], pos: camera.position.toArray(), rot: camera.rotation.z }),
    dots,
    get path() {
      return [pathKey, dots.count, pass(G.hx, G.hy), dots.instanceMatrix.array.slice(12, 15).join()];
    },
    feed: (o: EngineMessage) => handle(o),
    get err() {
      return A.itemNames().length;
    },
    get kit() {
      return G.kitOK;
    },
    get view() {
      return G.view;
    },
    get yaw() {
      return G.yawT;
    },
    cells,
    ents,
    get req() {
      return G.req;
    },
    renderer,
    dirKey,
  },
});
