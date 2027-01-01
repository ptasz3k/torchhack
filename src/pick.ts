import * as THREE from 'three';
import { el, phone } from './dom.js';
import { G, H, W, queue, picking } from './state.js';
import { btn, open } from './modal.js';
import { reply } from './protocol.js';
import { scene } from './scene.js';

/* Wskazywanie pola na mapie: pasek z przyciskami i zaznaczone pola, których gra dosięgnie (broń drzewcowa, skok). */
const marks = new THREE.InstancedMesh(
  new THREE.PlaneGeometry(0.86, 0.86).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x59d8ff, transparent: true, opacity: 0.34, depthWrite: false, toneMapped: false }),
  W * H,
);
marks.frustumCulled = false;
marks.visible = false;
marks.count = 0;
marks.raycast = () => {}; // nie łapie kliknięć
scene.add(marks);
let drawn: number[] | null = null;
const M = new THREE.Matrix4();
/** Wołane w każdej klatce. */
export function drawPick() {
  const ok = picking() && !queue.length && G.req?.kind === 'key' ? G.req.ok : undefined;
  marks.visible = !!ok?.length;
  if (!ok || ok === drawn) return;
  drawn = ok;
  marks.count = ok.length / 2;
  for (let i = 0; i < marks.count; i++) marks.setMatrixAt(i, M.makeTranslation(ok[i * 2], 0.06, ok[i * 2 + 1]));
  marks.instanceMatrix.needsUpdate = true;
}
export function pickBar() {
  const far = G.req?.kind === 'key' && G.req.ok?.length,
    key = (c: number) => () => reply('k' + c);
  open(
    true,
    el(
      'div',
      { className: 'aimbar pickbar' },
      el('h3', { textContent: 'Choose a square' }),
      el('span', {
        textContent: (phone() ? 'Tap it on the map.' : 'Click it, or use the arrow keys and Enter.') + (far ? ' Blue squares are in reach.' : ''),
      }),
      btn(phone() ? 'Next creature' : 'Next creature (m)', key(109)),
      btn(phone() ? 'This square' : 'This square (.)', key(46)),
      btn('Cancel (Esc)', key(27)),
    ),
  );
}
