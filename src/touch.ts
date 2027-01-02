import { Q, over } from './camera.js';
import { G, queue, tAt } from './state.js';
import { sync } from './entities.js';
import { drawMini } from './minimap.js';
import { dirKey, toggleLabels } from './keyboard.js';
import { read } from './hud.js';
import { asksDirection, closeHelp, dropSeveral, help, modalKey, moveFocus } from './dialogs.js';
import { nearbyPanel, stairs, stairsLabel } from './nearby.js';
import { settingsPanel } from './settings.js';
import { btn, open } from './modal.js';
import { explore, exploring, lockedDoor } from './explore.js';
import { askLevels } from './levels.js';
import { prefs } from './prefs.js';
import { push } from './protocol.js';
import { chooseFree } from './quick.js';
import { heroSheet } from './hero.js';
import { notebook } from './notebook.js';
import { $, el, phone } from './dom.js';

export function step(d: number, run: boolean) {
  // d: 0 = góra ekranu, zgodnie z zegarem
  if ((d === 2 || d === 6) && !over() && (!G.req || G.req.kind === 'key')) {
    G.yawT = (Math.round(G.yawT / Q) + (d === 6 ? 1 : -1)) * Q;
    G.terrDirty = true;
    sync();
    drawMini();
    return;
  }
  let k = dirKey(d);
  if (run) k = k.toUpperCase();
  G.autoTurn = false;
  read();
  if (G.req && G.req.kind !== 'key') asksDirection() ? modalKey(k) : moveFocus(d);
  else if (queue.length < 2) push('k' + k.charCodeAt(0));
}
export const act = (...a: number[]) => {
  G.autoTurn = true;
  read();
  if (queue.length < 2) push(...a);
};
[7, 0, 1, 6, -1, 2, 5, 4, 3].forEach((d, i) => {
  if (d < 0) {
    $('dpad').append(el('button', { type: 'button', className: 'mid', textContent: 'Wait', onclick: () => act(115) }));
    return;
  }
  const b = el('button', { type: 'button', textContent: '↖↑↗←•→↙↓↘'[i] });
  let t = 0;
  b.setAttribute('aria-label', ['Up', 'Up right', 'Right', 'Down right', 'Down', 'Down left', 'Left', 'Up left'][d]);
  const end = (go: boolean) => {
    if (!t) return;
    clearTimeout(t);
    t = 0;
    b.classList.remove('run');
    if (go) step(d, false);
  };
  b.onpointerdown = e => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    t = setTimeout(() => {
      t = 0;
      b.classList.add('run');
      step(d, true);
      setTimeout(() => b.classList.remove('run'), 250);
    }, 380);
  };
  b.onpointerup = () => end(true);
  b.onpointercancel = () => end(false);
  b.oncontextmenu = e => e.preventDefault();
  b.onclick = e => {
    if (!e.detail) step(d, false);
  }; // klawiatura i czytniki ekranu
  $('dpad').append(b);
});
/** [napis, klawisz albo komenda rozszerzona] */
const SHEET: [string, number | string][] = [
  ['Eat', 101],
  ['Quaff', 113],
  ['Read', 114],
  ['Cast spell', 90],
  ['Zap wand', 122],
  ['Throw', 116],
  ['Wield', 119],
  ['Wear', 87],
  ['Take off', 84],
  ['Put on', 80],
  ['Remove', 82],
  ['Drop', 100],
  ['Open', 111],
  ['Close', 99],
  ['Kick', 4],
  ['Search', 115],
  ['Apply', 97],
  ['Fire', 102],
  ['Look here', 58],
  ['Travel', 95],
  ['Pray', 'pray'],
  ['Loot', 'loot'],
  ['Chat', 'chat'],
  ['Dip', 'dip'],
  ['Force lock', 'force'],
  ['Go up', 60],
  ['Go down', 62],
];
export function sheet() {
  const go = (c: number | string) => () => {
    closeHelp();
    if (typeof c === 'string') {
      G.extNext = c;
      act(35);
    } else act(c);
  };
  const then = (f: () => void) => () => {
    closeHelp();
    f();
  };
  open(
    false,
    el('h3', { textContent: 'Actions' }),
    el(
      'div',
      { className: 'sheet' },
      btn('Nearby', nearbyPanel),
      ...(prefs.explore ? [btn('Explore', then(explore))] : []),
      btn('Level map', then(askLevels)),
      btn('Character', then(heroSheet)),
      btn('Notebook', () => notebook()),
      ...(prefs.quick ? [btn('Quick slots', then(chooseFree))] : []),
      ...(['down', 'up'] as const)
        .filter(w => stairsLabel(w).known && stairsLabel(w).text.startsWith('Stairs'))
        .map(w =>
          btn('To ' + stairsLabel(w).text.toLowerCase(), () => {
            closeHelp();
            stairs(w);
          }),
        ),
      ...SHEET.map(([n, c]) =>
        btn(
          n,
          n === 'Drop'
            ? () => {
                closeHelp();
                dropSeveral();
              }
            : go(c),
        ),
      ),
    ),
    el(
      'div',
      { className: 'btns' },
      btn('All commands', go(35)),
      btn('Messages', () => {
        closeHelp();
        $('log').classList.add('open');
        $('log').scrollTop = 1e6;
      }),
      btn('Names on/off', () => {
        toggleLabels();
        closeHelp();
      }),
      btn('Settings', settingsPanel),
      btn('Help', help),
      btn('Save & quit', go(83)),
      btn('Close', closeHelp, 1),
    ),
  );
  G.helpOpen = true;
}
const idleReq = (f: () => void) => () => {
  if (G.req?.kind === 'key') f();
};
let ctxCode = 111,
  kick = '';
const ctx = btn('Open', () => (kick ? act(4, kick.charCodeAt(0)) : ctxCode ? act(ctxCode) : explore()));
/** Gdy pierwszy przycisk zajmuje schody albo drzwi, zwiedzanie jest tutaj; Apply jest też pod More. */
const spare = btn('Apply', () => (ctxCode && prefs.explore ? explore() : act(97)));
$('tact').append(
  btn('Pick up', () => act(44)),
  btn('Items', () => act(105)),
  ctx,
  btn('Fire', () => act(102)),
  spare,
  btn('More', idleReq(sheet)),
);
export function context() {
  // przycisk zależny od miejsca: schody albo drzwi
  const t = tAt(G.hx, G.hy),
    up = [25, 27, 29, 31].includes(t) && G.depth > 1, // na pierwszym poziomie to wyjście z gry
    down = [26, 28, 30, 32].includes(t);
  const shut = [15, 16].some(d => [tAt(G.hx - 1, G.hy), tAt(G.hx + 1, G.hy), tAt(G.hx, G.hy - 1), tAt(G.hx, G.hy + 1)].includes(d));
  // zamknięte drzwi obok: otwórz; poza tym zwiedzaj dalej
  ctxCode = up ? 60 : down ? 62 : shut || !prefs.explore ? 111 : 0;
  kick = shut && !up && !down ? lockedDoor() : '';
  const go = exploring() ? 'Stop' : 'Explore';
  ctx.textContent = up ? 'Go up' : down ? 'Go down' : kick ? 'Kick door' : ctxCode ? 'Open' : go;
  spare.textContent = ctxCode && prefs.explore ? go : 'Apply';
  ctx.classList.toggle('hot', up || down);
}
$('stat').onclick = () => {
  phone() ? $('stat').classList.toggle('open') : heroSheet();
};
$('log').onclick = () => {
  if (phone()) $('log').classList.remove('open');
};
$('modal').onclick = e => {
  if (e.target === $('modal') && G.helpOpen) closeHelp();
};
