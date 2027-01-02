import * as THREE from 'three';
import * as A from './assets.js';
import { calm, el, lite } from './dom.js';
import { develop } from './icons.js';
import { heroEnt, heroNow } from './entities.js';
import { monster } from './models.js';
import { renderer } from './scene.js';

/*
 * Bohater w tym, co ma na sobie, na karcie postaci; przeciąganie i strzałki go obracają.
 * Rysuje go karta graficzna gry, a potem obraz trafia na zwykłe płótno.
 */
const W = 300,
  H = 380,
  STEP = lite ? 90 : 50;
const scene = new THREE.Scene(),
  camera = new THREE.PerspectiveCamera(26, W / H, 0.1, 20),
  key = new THREE.DirectionalLight(0xffe6c4, 3),
  rim = new THREE.DirectionalLight(0x8fb0ff, 1.6),
  clear = new THREE.Color(),
  box = new THREE.Box3();
key.position.set(-1.6, 2.6, 3);
rim.position.set(2, 2, -2.5);
scene.add(key, rim, new THREE.HemisphereLight(0xdfe6ff, 0x4a3a2c, 1.7));
let target: THREE.WebGLRenderTarget | null = null,
  pixels: Uint8Array | null = null;
function figure() {
  const look = heroNow();
  if (look) return A.creature(look);
  // zmieniony w potwora: model tego, czym teraz jest
  const e = heroEnt(),
    ch = e?.ch ?? 64,
    s = e && A.monsterSpec(ch, e.c ?? 7, e.n);
  return (s && A.creature(s)) || monster(ch, e?.c ?? 7, e?.n ?? '');
}
export function portrait() {
  const cv = el('canvas', { width: W, height: H, className: 'portrait', tabIndex: 0 }),
    x = cv.getContext('2d')!,
    img = x.createImageData(W, H);
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', 'Your hero. Drag, or press the left and right arrows, to turn.');
  target ??= new THREE.WebGLRenderTarget(W, H, { samples: 4 });
  pixels ??= new Uint8Array(W * H * 4);
  const spin = new THREE.Group();
  spin.rotation.y = -0.45;
  let g: THREE.Object3D | null = null,
    last = 0,
    stale = true,
    shown = false;
  const shoot = () => {
    const alpha = renderer.getClearAlpha(),
      shadows = renderer.shadowMap.autoUpdate;
    renderer.getClearColor(clear);
    scene.add(spin);
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target!, 0, 0, W, H, pixels!);
    renderer.setRenderTarget(null);
    renderer.setClearColor(clear, alpha);
    renderer.shadowMap.autoUpdate = shadows;
    scene.remove(spin);
    develop(pixels!, img);
    x.putImageData(img, 0, 0);
  };
  const tick = (now: number) => {
    // okno zamknięte albo inna zakładka: koniec rysowania
    if (shown && !cv.isConnected) return;
    shown ||= cv.isConnected;
    requestAnimationFrame(tick);
    if (now - last < STEP) return;
    const dt = Math.min(0.2, (now - last) / 1000);
    last = now;
    if (!g) {
      g = figure();
      if (!g) return; // model jeszcze się wczytuje
      spin.add(g);
      g.updateMatrixWorld(true);
      box.setFromObject(g, true);
      const tall = Math.max(0.5, box.max.y),
        mid = tall * 0.5;
      camera.position.set(0, mid + 0.25, Math.max(tall, 1) * 2.75);
      camera.lookAt(0, mid, 0);
      stale = true;
    }
    if (!calm) A.animate(g, dt, false, now);
    if (!calm || stale) shoot();
    stale = false;
  };
  requestAnimationFrame(tick);
  const turn = (a: number) => {
    spin.rotation.y += a;
    stale = true;
  };
  cv.onpointerdown = e => cv.setPointerCapture(e.pointerId);
  cv.onpointermove = e => {
    if (cv.hasPointerCapture(e.pointerId)) turn(e.movementX * 0.012);
  };
  cv.onkeydown = e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    turn(e.key === 'ArrowLeft' ? -0.3 : 0.3);
  };
  return cv;
}
