import { $, el, phone } from './dom.js';
import { about, holy, uses } from './info.js';
import { corpseText } from './help.js';
import type { InvItem } from './types.js';

/** Dymek przy wskaźniku: nazwa, opis i podpowiedź, co można zrobić. */
export function showTip(x: number, y: number, name: string, text = '', keys: (string | Node)[] = []) {
  const t = $('tip');
  t.classList.toggle('rich', !!text || !!keys.length);
  t.replaceChildren(
    text || keys.length ? el('b', { textContent: name }) : name,
    ...(text ? [el('p', { textContent: text })] : []),
    ...(keys.length ? [el('small', {}, ...keys)] : []),
  );
  t.hidden = false;
  // przy krawędzi okna dymek staje po drugiej stronie wskaźnika
  const z = Number(getComputedStyle(document.documentElement).getPropertyValue('--ui')) || 1,
    r = t.getBoundingClientRect(),
    left = x + 16 + r.width > innerWidth - 8 ? Math.max(8, x - 12 - r.width) : x + 16,
    top = y + 14 + r.height > innerHeight - 8 ? Math.max(8, y - 10 - r.height) : y + 14;
  t.style.left = left / z + 'px';
  t.style.top = top / z + 'px';
}
export const hideTip = () => {
  $('tip').hidden = true;
};
/** Opis rzeczy z ekwipunku po najechaniu myszą. */
export function itemTip(e: HTMLElement, i: InvItem) {
  e.onpointermove = v => {
    if (v.pointerType === 'touch' || phone()) return;
    showTip(
      v.clientX,
      v.clientY,
      i.n,
      [corpseText(i) || about(i.c, i.m), holy(i)].filter(Boolean).join(' '),
      uses(i).flatMap(([n, k]) => [el('kbd', { textContent: k }), ` ${n}  `]),
    );
  };
  e.onpointerleave = hideTip;
}
