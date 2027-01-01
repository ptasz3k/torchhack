// Błysk biegnący po ostrzu: przy ciosie i od czasu do czasu, gdy bohater stoi.
import * as THREE from 'three';
import { calm } from './dom.js';
import { heroEnt } from './entities.js';
import { inHand, swing } from './hand.js';
import { eco, scene } from './scene.js';
import { G } from './state.js';

const METAL = /sword|dagger|axe|spear|scythe|sickle/;
const c = document.createElement('canvas');
c.width = c.height = 64;
const pen = c.getContext('2d')!;
pen.translate(32, 32);
const core = pen.createRadialGradient(0, 0, 0, 0, 0, 14);
core.addColorStop(0, '#fff');
core.addColorStop(1, 'rgba(255,255,255,0)');
pen.fillStyle = core;
pen.fillRect(-14, -14, 28, 28);
pen.fillStyle = 'rgba(255,255,255,.9)';
for (let i = 0; i < 4; i++) {
  // cztery wąskie promienie
  pen.rotate(Math.PI / 2);
  pen.beginPath();
  pen.moveTo(0, -2);
  pen.lineTo(i % 2 ? 22 : 31, 0);
  pen.lineTo(0, 2);
  pen.fill();
}
const star = new THREE.Sprite(
  new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(0xfff0d0).multiplyScalar(1.7), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
);
star.visible = false;
star.renderOrder = 4;
scene.add(star);

/** Ostrze: przedmiot i jego dwa końce w układzie rodzica. */
interface Blade {
  o: THREE.Object3D;
  a: THREE.Vector3;
  b: THREE.Vector3;
}
const known = new WeakMap<THREE.Object3D, Blade>(),
  box = new THREE.Box3(),
  one = new THREE.Box3(),
  m4 = new THREE.Matrix4(),
  inv = new THREE.Matrix4();
function bladeOf(o: THREE.Object3D): Blade {
  let q = known.get(o);
  if (q) return q;
  o.updateWorldMatrix(true, true);
  inv.copy(o.matrixWorld).invert();
  box.makeEmpty();
  o.traverse(m => {
    const g = (m as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!g) return;
    g.computeBoundingBox();
    box.union(one.copy(g.boundingBox!).applyMatrix4(m4.multiplyMatrices(inv, m.matrixWorld)));
  });
  // broń leży wzdłuż najdłuższego boku; rękojeść jest bliżej początku układu
  const s = box.getSize(new THREE.Vector3()),
    mid = box.getCenter(new THREE.Vector3()),
    ax = s.y >= s.x && s.y >= s.z ? 'y' : s.x >= s.z ? 'x' : 'z',
    lo = mid.clone(),
    hi = mid.clone();
  lo[ax] = box.min[ax];
  hi[ax] = box.max[ax];
  const [grip, tip] = lo.lengthSq() < hi.lengthSq() ? [lo, hi] : [hi, lo];
  known.set(o, (q = { o, a: grip.clone().lerp(tip, 0.35), b: tip }));
  return q;
}
const EVERY = 5200,
  LAST = 650;
export function drawGlint(now: number) {
  star.visible = false;
  if (calm || eco || !G.playing || G.trans || G.view === 'top' || G.view === 'iso') return;
  const g = heroEnt()?.g.children[0],
    hero = g?.userData.rider ?? g,
    name: string = hero?.userData.arm ?? '';
  if (!METAL.test(name)) return;
  const o = G.view === 'fpp' ? inHand() : (hero.userData.blade as THREE.Object3D | undefined);
  if (!o) return;
  const hit = swing(now),
    idle = (now % EVERY) / LAST,
    q = hit > 0 ? hit : idle < 1 ? idle : 0;
  if (!q) return;
  const e = bladeOf(o);
  o.updateWorldMatrix(true, false);
  star.position.lerpVectors(e.a, e.b, q).applyMatrix4(o.matrixWorld);
  star.scale.setScalar(Math.sin(q * Math.PI) * (G.view === 'fpp' ? 0.055 : 0.3) * (hit > 0 ? 1 : 0.7));
  star.material.rotation = q * 0.9;
  star.visible = true;
}
