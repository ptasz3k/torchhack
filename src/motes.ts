// Kurz wirujący w świetle pochodni; w Gehennomie zamiast niego iskry unoszące się z ziemi.
import * as THREE from 'three';
import { calm, lite } from './dom.js';
import { camera, eco, scene, torch } from './scene.js';
import { G, seen, tAt } from './state.js';

const N = lite ? 40 : 90,
  R = 3.6,
  TOP = 1.25;
const dust = Array.from({ length: N }, () => ({ x: Math.random() * 2 * R, y: Math.random() * TOP, z: Math.random() * 2 * R, t: Math.random() * 100, v: 0.5 + Math.random() }));
const dot = document.createElement('canvas');
dot.width = dot.height = 32;
const pen = dot.getContext('2d')!,
  haze = pen.createRadialGradient(16, 16, 0, 16, 16, 16);
haze.addColorStop(0, '#fff');
haze.addColorStop(0.35, 'rgba(255,255,255,.6)');
haze.addColorStop(1, 'rgba(255,255,255,0)');
pen.fillStyle = haze;
pen.fillRect(0, 0, 32, 32);
const geo = new THREE.BufferGeometry(),
  pos = new THREE.BufferAttribute(new Float32Array(N * 3), 3),
  tint = new THREE.BufferAttribute(new Float32Array(N * 3), 3);
geo.setAttribute('position', pos);
geo.setAttribute('color', tint);
const cloud = new THREE.Points(
  geo,
  new THREE.PointsMaterial({
    map: new THREE.CanvasTexture(dot),
    size: 0.035,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  }),
);
cloud.frustumCulled = false;
cloud.renderOrder = 3;
cloud.visible = false;
scene.add(cloud);
const wrap = (a: number, n: number) => ((a % n) + n) % n;
export function drawMotes(now: number, dt: number) {
  cloud.visible = !calm && !eco && G.playing && G.view !== 'top';
  if (!cloud.visible) return;
  const hell = G.theme === 'hell',
    cx = torch.position.x,
    cz = torch.position.z,
    t = now / 1000;
  dust.forEach((d, i) => {
    d.x += Math.sin(t * 0.3 * d.v + d.t) * 0.06 * dt;
    d.z += Math.cos(t * 0.23 * d.v + d.t * 2) * 0.06 * dt;
    d.y += (hell ? 0.35 * d.v : Math.sin(t * 0.2 + d.t) * 0.03 - 0.008) * dt;
    // chmura idzie za bohaterem, ale każdy pyłek ma własne miejsce w świecie
    const x = wrap(d.x - cx, 2 * R) - R + cx,
      z = wrap(d.z - cz, 2 * R) - R + cz,
      y = wrap(d.y, TOP),
      px = Math.round(x),
      pz = Math.round(z),
      away = Math.hypot(x - cx, z - cz) / R,
      // tuż przed okiem byłyby z nich wielkie kule
      close = Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z),
      k = away < 1 && close > 0.9 && tAt(px, pz) > 11 && seen(px, pz) ? (1 - away) ** 1.3 * (0.35 + 0.65 * Math.sin(t * d.v + d.t * 7) ** 2) * Math.min(1, y * 8, (TOP - y) * 8, (close - 0.9) * 2) : 0;
    pos.setXYZ(i, x, y, z);
    if (hell) tint.setXYZ(i, 1.6 * k, 0.45 * k, 0.1 * k);
    else tint.setXYZ(i, 0.75 * k, 0.6 * k, 0.4 * k);
  });
  pos.needsUpdate = tint.needsUpdate = true;
}
