import * as THREE from 'three';
import * as A from './assets.js';
import { el } from './dom.js';
import { item } from './models.js';
import { renderer } from './scene.js';

/* Miniatury przedmiotów: te same modele co w lochu, narysowane raz i zapamiętane. */
const SIZE = 64;
interface Job {
  k: string;
  cls: number;
  name: string;
  color: number;
  to: HTMLCanvasElement[];
}
const done = new Map<string, HTMLCanvasElement>();
const jobs = new Map<string, Job>();
let ready = false,
  running = false;
A.ready.then(() => {
  ready = true;
  run();
});

const scene = new THREE.Scene(),
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10),
  key = new THREE.DirectionalLight(0xfff0dc, 3.2);
key.position.set(-2, 4, 3);
scene.add(key, new THREE.HemisphereLight(0xdfe6ff, 0x5a4a3a, 2.6));
const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4 });
const pixels = new Uint8Array(SIZE * SIZE * 4);
const box = new THREE.Box3(),
  ball = new THREE.Sphere(),
  clear = new THREE.Color();
/** Karta graficzna oddaje barwy liniowe, płótno chce sRGB. */
const gamma = Uint8ClampedArray.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
});

/** Piksele z karty na obraz: odwraca wiersze, poprawia barwy i zdejmuje przemnożenie przez krycie. */
export function develop(px: Uint8Array, d: ImageData) {
  const { width: w, height: h } = d;
  for (let y = 0; y < h; y++)
    for (let i = 0; i < w; i++) {
      const s = ((h - 1 - y) * w + i) * 4,
        t = (y * w + i) * 4,
        a = px[s + 3];
      for (let q = 0; q < 3; q++) d.data[t + q] = a ? gamma[Math.min(255, Math.round((px[s + q] * 255) / a))] : 0;
      d.data[t + 3] = a;
    }
}

function draw(j: Job) {
  const g = A.itemModel(j.cls, j.name, j.color) ?? item(j.cls, j.color, j.name);
  scene.add(g);
  g.updateMatrixWorld(true);
  box.setFromObject(g).getBoundingSphere(ball);
  const r = Math.max(0.05, ball.radius) * 0.92;
  camera.left = camera.bottom = -r;
  camera.right = camera.top = r;
  camera.position.copy(ball.center).add(new THREE.Vector3(0.5, 1.6, 1.3).setLength(5));
  camera.lookAt(ball.center);
  camera.updateProjectionMatrix();
  const alpha = renderer.getClearAlpha();
  renderer.getClearColor(clear);
  renderer.setClearColor(0, 0);
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
  renderer.setRenderTarget(null);
  renderer.setClearColor(clear, alpha);
  scene.remove(g);

  const c = el('canvas', { width: SIZE, height: SIZE }),
    x = c.getContext('2d')!,
    d = x.createImageData(SIZE, SIZE);
  develop(pixels, d);
  x.putImageData(d, 0, 0);
  done.set(j.k, c);
  for (const o of j.to) o.getContext('2d')!.drawImage(c, 0, 0);
}
function run() {
  // jedna na klatkę, żeby gra się nie zacinała
  if (running || !ready || !jobs.size) return;
  running = true;
  requestAnimationFrame(() => {
    running = false;
    const [k, j] = [...jobs][0];
    jobs.delete(k);
    draw(j);
    run();
  });
}
/** Obrazek przedmiotu; pojawia się, gdy będzie gotowy. */
export function icon(cls: number, name: string, color: number) {
  const c = el('canvas', { width: SIZE, height: SIZE, className: 'ico' }),
    k = cls + '|' + name + '|' + color,
    old = done.get(k);
  c.setAttribute('aria-hidden', 'true');
  if (old) c.getContext('2d')!.drawImage(old, 0, 0);
  else {
    const j = jobs.get(k);
    if (j) j.to.push(c);
    else jobs.set(k, { k, cls, name, color, to: [c] });
    run();
  }
  return c;
}
