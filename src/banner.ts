import { $, calm, el } from './dom.js';
import { G } from './state.js';
import { levelName } from './journal.js';

/* Nazwa poziomu na chwilę po wejściu; nie zatrzymuje gry i nie przyjmuje kliknięć. */
const TIME = 2300;
const b = el('div', { id: 'floor', hidden: true });
b.setAttribute('role', 'status');
$('hud').append(b);
let timer = 0;
export function hideFloor() {
  clearTimeout(timer);
  b.hidden = true;
}
/** Wołane przy pierwszym poleceniu na nowym poziomie. */
export function showFloor() {
  const [name, more] = levelName();
  hideFloor();
  if (!G.playing || G.over) return;
  b.replaceChildren(el('b', { textContent: name }), ...(more ? [el('span', { textContent: more })] : []));
  b.hidden = false;
  if (!calm)
    b.animate(
      [
        { opacity: 0, letterSpacing: '.12em' },
        { opacity: 1, letterSpacing: '.03em', offset: 0.16 },
        { opacity: 1, letterSpacing: '.03em', offset: 0.72 },
        { opacity: 0, letterSpacing: '.03em' },
      ],
      { duration: TIME, easing: 'ease-out' },
    );
  timer = setTimeout(hideFloor, TIME - 30);
}
