import { el, recall, remember } from './dom.js';
import { G } from './state.js';
import { btn, open } from './modal.js';
import { closeHelp } from './dialogs.js';
import { prefs } from './prefs.js';

/* Krótkie wprowadzenie przy pierwszym szybkim starcie, zamiast długiego wstępu NetHacka. */
let want = false;
export const introduce = (on: boolean) => {
  want = on && recall('nh3d-intro') !== '1';
};
const line = (head: string, text: string) => el('p', {}, el('b', { textContent: head + ' ' }), text);
/** Wywoływane, gdy silnik czeka na polecenie. */
export function showIntro() {
  if (!want || G.helpOpen) return;
  want = false;
  open(
    false,
    el(
      'div',
      { className: 'items intro' },
      el('h3', { textContent: 'Your quest' }),
      line('The goal.', 'Find the Amulet of Yendor at the bottom of the dungeon and bring it back up.'),
      line(
        'First step.',
        'Find the stairs down ▼ on this level.' + (prefs.explore ? ' The Explore button walks to places you have not seen yet.' : ''),
      ),
      line('Your pet', 'fights at your side. Do not attack it.'),
      line('One life.', 'The game saves by itself, but when your hero dies, you start again in a new dungeon.'),
    ),
    el(
      'div',
      { className: 'btns' },
      btn(
        'Start (Enter)',
        () => {
          remember('nh3d-intro', '1');
          closeHelp();
        },
        1,
      ),
    ),
  );
  G.helpOpen = true;
}
