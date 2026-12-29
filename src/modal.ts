import { $, el, phone } from './dom.js';
import { G } from './state.js';

export function closeModal() {
  $('modal').hidden = true;
  $('modal').className = '';
  $('box').replaceChildren();
  G.helpOpen = false;
}
/** Okno dialogowe; low = na dole ekranu, żeby nie zasłaniało bohatera. */
export function open(low: boolean, ...kids: Node[]) {
  $('modal').hidden = false;
  $('modal').className = low ? 'low' : '';
  $('box').replaceChildren(...kids);
}
/** Co zrobić po zamknięciu okna interfejsu; prawda = pytanie silnika już obsłużone. */
export const afterHelp: { f: () => boolean } = { f: () => false };
export const btn = (t: string, f: () => void, pri?: 1) =>
  el('button', {
    textContent: phone() ? t.replace(/ \((Esc|Enter)\)$/, '') : t,
    onclick: f,
    className: pri ? 'pri' : '',
    type: 'button',
  });
