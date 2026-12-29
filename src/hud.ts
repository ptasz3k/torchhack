import * as S from './sound.js';
import * as THREE from 'three';
import { $, calm, el } from './dom.js';
import { G } from './state.js';
import { camera } from './scene.js';
import { push } from './protocol.js';
import { help, modalKey } from './dialogs.js';
import type { Status } from './types.js';

let fresh: HTMLElement[] = [];
export function msg(s: string, urgent = false) {
  if (!s?.trim()) return;
  const p = el('p', { textContent: s, className: 'new' + (urgent ? ' urgent' : '') });
  const l = $('log');
  l.append(p);
  fresh.push(p);
  while (l.children.length > 200) l.firstChild!.remove();
  l.scrollTop = 1e6;
}
export function status({ v, cond }: Status) {
  const hp = +v[18],
    mx = +v[19],
    pw = +v[11],
    pm = +v[12],
    pct = mx ? Math.max(0, hp / mx) : 0;
  $('s-title').textContent = v[0].trim();
  $('s-level').textContent = v[20].trim();
  $('s-hp').textContent = `Health ${hp} / ${mx}`;
  $('b-hp').style.width = pct * 100 + '%';
  $('b-hp').parentElement!.classList.toggle('mid', pct > 0.33 && pct < 0.67);
  $('s-pw').textContent = `Power ${pw} / ${pm}`;
  $('b-pw').style.width = (pm ? (pw / pm) * 100 : 0) + '%';
  $('s-attr').replaceChildren(
    ...['St', 'Dx', 'Co', 'In', 'Wi', 'Ch'].map((n, i) => el('span', {}, el('small', { textContent: n }), v[i + 1])),
  );
  const more = [
    ['AC', v[14]],
    ['Lvl', v[13] + (v[21] ? '/' + v[21].replace(/^\//, '') : '')],
    ['Gold', v[10].replace(/^.*:/, '')],
    ['Turn', v[16]],
    ['', v[7]],
  ].filter(a => a[1]);
  $('s-more').replaceChildren(...more.map(([a, b]) => el('span', {}, a ? a + ' ' : '', el('b', { textContent: b }))));
  $('s-cond').replaceChildren(
    ...[v[17], v[9], ...cond].filter(s => s?.trim()).map(s => el('span', { textContent: s.trim() })),
  );
  G.low = hp > 0 && mx > 0 && (hp < 6 || hp < mx / 7);
  S.setDeaf(cond.some(c => /^Deaf/.test(c)));
  if (G.hpOld !== null && hp !== G.hpOld && v[19]) {
    const d = hp - G.hpOld;
    if (d < 0 && !calm) $('hurt').animate([{ opacity: Math.min(0.9, 0.25 - (d / mx) * 2) }, { opacity: 0 }], 500);
    if (Math.abs(d) > 1 || d < 0) float((d > 0 ? '+' : '') + d, d < 0 ? '#ff6a5c' : '#6be38a');
  }
  G.hpOld = v[19] ? hp : null;
}
function float(s: string, col: string) {
  const p = G.view === 'fpp' ? { x: 0, y: -0.1 } : new THREE.Vector3(G.hx, 1.4, G.hy).project(camera),
    b = el('b', { textContent: s });
  b.style.cssText = `left:${((p.x + 1) / 2) * innerWidth - 10}px;top:${((1 - p.y) / 2) * innerHeight - 20}px;color:${col}`;
  $('floats').append(b);
  setTimeout(() => b.remove(), 1100);
}
export function drawInv() {
  $('inv-l').replaceChildren(
    ...G.inv.map(i =>
      el(
        'button',
        {
          className: 'it' + (i.w ? ' w' : ''),
          title: 'Show available actions',
          onclick: () => {
            if (G.req?.kind === 'key') push(105, i.l.charCodeAt(0));
            else if (G.req) modalKey(i.l);
          },
        },
        el('kbd', { textContent: i.l }),
        i.n,
      ),
    ),
  );
}
$('inv-t').onclick = () => {
  const m = $('inv').classList.toggle('min');
  $('inv-t').textContent = m ? '+' : '–';
};
const ACTS = [
  ['s', 'Wait'],
  [',', 'Pick up'],
  ['o', 'Open'],
  ['e', 'Eat'],
  ['q', 'Quaff'],
  ['r', 'Read'],
  ['w', 'Wield'],
  ['W', 'Wear'],
  ['f', 'Fire'],
  ['Z', 'Cast'],
  ['>', 'Down'],
  ['<', 'Up'],
  ['_', 'Travel'],
  ['#', 'Commands'],
  ['S', 'Save'],
  ['F1', 'Help'],
];
$('acts').append(
  ...ACTS.map(([k, n]) =>
    el(
      'button',
      {
        onclick: e => {
          (e.currentTarget as HTMLElement).blur();
          k === 'F1' ? help() : G.req?.kind === 'key' && push(k.charCodeAt(0));
        },
      },
      el('kbd', { textContent: k }),
      n,
    ),
  ),
);
/** Komunikaty sprzed tej akcji są już przeczytane. */
export function read() {
  for (const p of fresh) p.classList.remove('new');
  fresh = [];
}
