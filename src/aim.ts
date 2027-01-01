import * as THREE from 'three';
import { G } from './state.js';
import { $, el, phone } from './dom.js';
import { camera } from './scene.js';
import { dirKey } from './keyboard.js';
import { asksDirection } from './dialogs.js';
import { reply } from './protocol.js';

/* Pytanie o kierunek na komputerze: strzałki leżą na polach wokół bohatera, więc nic nie zasłania celu. */
const KEYS = 'ykuhlbjn',
  WAY = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
/** Czy strzałki na mapie wystarczą, bez krzyżaka w oknie. */
export const aimOnMap = () => G.view !== 'fpp' && !phone();
/** Klawisz dla pola krzyżaka: w TPP i FPP góra to przód bohatera, tak jak przy strzałkach na klawiaturze. */
export const padKey = (i: number) => (i === 4 ? '.' : dirKey([7, 0, 1, 6, -1, 2, 5, 4, 3][i]));
const answer = (k: string) => reply(String(k.charCodeAt(0)));
const layer = el('div', { id: 'aim', hidden: true });
const arrows = WAY.map((_, i) => {
  const b = el('button', { type: 'button', tabIndex: -1, onclick: () => answer(KEYS[i]) }, el('i', { textContent: '➤' }));
  b.setAttribute('aria-label', ['North-west', 'North', 'North-east', 'West', 'East', 'South-west', 'South', 'South-east'][i]);
  layer.append(b);
  return b;
});
document.body.append(layer);
const v = new THREE.Vector3();
const spot = (x: number, y: number) => {
  v.set(x, 0.05, y).project(camera);
  return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
};
/** Wołane w każdej klatce, bo kamera może się ruszać. */
export function drawAim() {
  const on = !G.helpOpen && !$('modal').hidden && asksDirection() && aimOnMap();
  layer.hidden = !on;
  if (!on) return;
  const [cx, cy] = spot(G.hx, G.hy);
  arrows.forEach((b, i) => {
    const [x, y] = spot(G.hx + WAY[i][0], G.hy + WAY[i][1]);
    // za plecami kamery nie ma czego pokazać
    b.hidden = v.z > 1;
    b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    (b.firstChild as HTMLElement).style.transform = `rotate(${Math.atan2(y - cy, x - cx).toFixed(2)}rad)`;
  });
}
/** Kliknięte pole jako kierunek; fałsz, gdy nie leży w linii prostej od bohatera. */
export function aimAt(x: number, y: number) {
  const dx = x - G.hx,
    dy = y - G.hy;
  if (!dx && !dy) return answer('.'), true;
  if (dx && dy && Math.abs(dx) !== Math.abs(dy)) return false;
  answer(KEYS[WAY.findIndex(w => w[0] === Math.sign(dx) && w[1] === Math.sign(dy))]);
  return true;
}
