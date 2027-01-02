import * as THREE from 'three';
import { G } from './state.js';
import { scene } from './scene.js';
import { heroEnt } from './entities.js';

/* Siatka pól wokół bohatera, widoczna, gdy gracz trzyma Ctrl (obrót) albo Alt (ruch na ukos). */
export type Hold = '' | 'ctrl' | 'alt';
export const held = { key: '' as Hold };
const R = 6,
  PX = 64,
  N = (2 * R + 1) * PX;
function paint(diagonals: boolean) {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d')!,
    at = (i: number) => (i + R) * PX;
  if (diagonals) {
    x.fillStyle = 'rgba(232,183,90,.5)';
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) x.fillRect(at(i) + 3, at(j) + 3, PX - 6, PX - 6);
  }
  x.strokeStyle = 'rgba(255,240,210,.85)';
  x.lineWidth = 2.5;
  x.beginPath();
  for (let i = 0; i <= 2 * R + 1; i++) {
    const p = Math.min(N - 1, Math.max(1, i * PX));
    x.moveTo(p, 0);
    x.lineTo(p, N);
    x.moveTo(0, p);
    x.lineTo(N, p);
  }
  x.stroke();
  // ku brzegom siatka zanika
  x.globalCompositeOperation = 'destination-in';
  const g = x.createRadialGradient(N / 2, N / 2, PX * 1.5, N / 2, N / 2, N / 2);
  g.addColorStop(0, '#fff');
  g.addColorStop(1, 'transparent');
  x.fillStyle = g;
  x.fillRect(0, 0, N, N);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
let maps: Record<'ctrl' | 'alt', THREE.Texture> | null = null,
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
/** Wołane w każdej klatce. */
export function drawGrid(dt: number) {
  const on = G.playing && !G.over && held.key;
  if (!mesh) {
    if (!on) return;
    mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2 * R + 1, 2 * R + 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    );
    mesh.renderOrder = 3;
    scene.add(mesh);
  }
  if (on) {
    maps ??= { ctrl: paint(false), alt: paint(true) };
    if (mesh.material.map !== maps[on]) {
      mesh.material.map = maps[on];
      mesh.material.needsUpdate = true;
    }
  }
  const m = mesh.material,
    to = on ? 0.6 : 0;
  m.opacity += (to - m.opacity) * (1 - Math.exp(-dt * 18));
  mesh.visible = m.opacity > 0.02;
  const p = heroEnt()?.g.position;
  mesh.position.set(Math.round(p?.x ?? G.hx), 0.02, Math.round(p?.z ?? G.hy));
}
