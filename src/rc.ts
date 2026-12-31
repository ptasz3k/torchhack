import { el, recall, remember } from './dom.js';
import { RC, host } from './host.js';
import { btn, open } from './modal.js';
import { G } from './state.js';

/* Własne opcje NetHacka: treść .nethackrc, wspólna dla nowych bohaterów w tej przeglądarce. */
const EXAMPLE = `# Lines starting with # are ignored.
OPTIONS=autodig,fruit:pierogi
OPTIONS=dogname:Reks,catname:Mruczek
OPTIONS=pettype:cat
AUTOPICKUP_EXCEPTION="<*corpse*"`;
export const ownOptions = () => (host.saves && recall(RC)) || '';
/** Okno z opcjami; back() wraca tam, skąd je otwarto. Pusta lista, gdy wersja gry czyta prawdziwy plik. */
export function rcButton(back: () => void) {
  if (!host.saves) return [];
  return [btn('NetHack options…', () => rcPanel(back))];
}
function rcPanel(back: () => void) {
  const t = el('textarea', { value: recall(RC) ?? '', placeholder: EXAMPLE, spellcheck: false, rows: 12 }),
    note = el('p', { className: 'hint' }),
    pick = el('input', { type: 'file', hidden: true });
  t.setAttribute('aria-label', 'NetHack options');
  note.setAttribute('role', 'status');
  pick.onchange = async () => {
    const f = pick.files?.[0];
    pick.value = '';
    if (!f) return;
    if (f.size > 65536) return void (note.textContent = 'This file is too big for an options file.');
    t.value = await f.text();
    note.textContent = `Loaded ${f.name}. Press Save to keep it.`;
  };
  const box = el(
    'div',
    { className: 'panel' },
    el('h3', { textContent: 'NetHack options' }),
    el(
      'div',
      { className: 'items rc' },
      el('p', { textContent: 'For players who know NetHack: the same lines as in a .nethackrc file. They work for heroes you start from now on. Movement keys and the look of the map stay as they are here.' }),
      t,
      note,
    ),
    el(
      'div',
      { className: 'btns' },
      btn(
        'Save',
        () => {
          remember(RC, t.value.trim());
          back();
        },
        1,
      ),
      btn('Load a file', () => pick.click()),
      btn('Cancel (Esc)', back),
      pick,
    ),
  );
  box.onkeydown = e => {
    e.stopPropagation(); // pisanie nie steruje bohaterem
    if (e.key === 'Escape') back();
  };
  open(false, box);
  if (G.playing) G.helpOpen = true;
  t.focus();
}
