import { $, calm } from './dom.js';
import { G, VIEWS, queue, tAt } from './state.js';
import { LIM, cams, over, resetView, setMode } from './camera.js';
import { asksDirection, closeHelp, modalKey } from './dialogs.js';
import { act, sheet, step } from './touch.js';
import { nearbyPanel } from './nearby.js';
import { settingsPanel } from './settings.js';
import { push, reply } from './protocol.js';
import { prefs } from './prefs.js';
import { msg } from './hud.js';
import { sync } from './entities.js';

/* Pad w układzie standardowym: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Back, 9 Start, 11 R3, 12–15 krzyżak */
let old: boolean[] = [],
  dir = -1,
  dirAt = 0,
  /** klatki od zmiany kierunku; przy wolnej grafice krótkie naciśnięcie to nadal jeden krok */
  frames = 0,
  /** po stracie życia trzymany kierunek przestaje działać, aż się go puści */
  hold = false,
  hp: number | null = null,
  last = 0,
  greeted = false,
  turning = false;
const root = document.documentElement;
for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => root.classList.remove('gp'), true);
addEventListener('gamepaddisconnected', () => root.classList.remove('gp'));

/** Kierunek z krzyżaka lub lewej gałki: 0 = góra, zgodnie z zegarem; -1 = brak. */
function direction(p: Gamepad) {
  const b = (i: number) => (p.buttons[i]?.pressed ? 1 : 0);
  let x = b(15) - b(14),
    y = b(13) - b(12);
  if (!x && !y) {
    x = p.axes[0] ?? 0;
    y = p.axes[1] ?? 0;
    if (Math.hypot(x, y) < 0.55) return -1;
  }
  return (Math.round(Math.atan2(x, -y) / (Math.PI / 4)) + 8) % 8;
}
const panel = () => (!$('modal').hidden ? $('box') : !$('start').hidden ? $('start') : null);
const targets = (r: HTMLElement) =>
  [...r.querySelectorAll<HTMLElement>('button,input:not([type=file]),a[href]')].filter(
    e => !(e as HTMLButtonElement).disabled && e.offsetParent,
  );
const focused = (r: HTMLElement) =>
  document.activeElement instanceof HTMLElement && r.contains(document.activeElement) && document.activeElement !== r
    ? document.activeElement
    : null;
function focus(e?: HTMLElement) {
  e?.focus();
  e?.scrollIntoView({ block: 'nearest' });
}
const first = (r: HTMLElement) =>
  r.querySelector<HTMLElement>('.it,.sheet button') ?? r.querySelector<HTMLElement>('.pri') ?? targets(r)[0];
/** Przenosi zaznaczenie na najbliższą rzecz w danym kierunku. */
function move(r: HTMLElement, d: number) {
  const from = focused(r);
  if (!from) return focus(first(r));
  const [dx, dy] = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ][Math.floor(((d + 1) % 8) / 2)],
    range = from instanceof HTMLInputElement && from.type === 'range';
  if (range && dx) {
    from.value = String(+from.value + dx * 5);
    from.dispatchEvent(new Event('input'));
    from.dispatchEvent(new Event('change'));
    return;
  }
  const mid = (e: HTMLElement) => {
    const q = e.getBoundingClientRect();
    return { x: q.left + q.width / 2, y: q.top + q.height / 2, q };
  };
  const a = mid(from);
  let best: HTMLElement | undefined,
    score = Infinity;
  for (const e of targets(r)) {
    if (e === from) continue;
    const b = mid(e),
      along = dx ? (b.x - a.x) * dx : (b.y - a.y) * dy;
    if (along < 4) continue;
    // przy ruchu w pionie szerokie wiersze leżą "na wprost", gdy zachodzą na siebie
    const side = dx
        ? Math.max(0, b.q.top - a.q.bottom, a.q.top - b.q.bottom)
        : Math.max(0, b.q.left - a.q.right, a.q.left - b.q.right),
      // w poziomie liczy się odstęp, bo środek szerokiego przycisku obok bywa daleko
      way = dx ? Math.max(0, dx > 0 ? b.q.left - a.q.right : a.q.left - b.q.right) : along,
      s = way + side * 3 + (dx ? Math.abs(b.y - a.y) : Math.abs(b.x - a.x)) * 0.2;
    if (s < score) {
      score = s;
      best = e;
    }
  }
  focus(best);
}
function cancel() {
  if (G.helpOpen) return closeHelp();
  const k = G.req?.kind;
  if (k === 'line' || k === 'ext') return reply('x');
  if (k) modalKey('Escape');
  else $('box').querySelector<HTMLElement>('.pri')?.click();
}
function pressInPanel(i: number, r: HTMLElement) {
  if (i === 0) {
    if ((!G.helpOpen && asksDirection()) && !focused(r)) return modalKey('.');
    const e = focused(r) ?? first(r);
    if (e instanceof HTMLInputElement) {
      if (e.type === 'text') r.querySelector<HTMLElement>('.pri,#make .go')?.focus();
    } else e?.click();
  } else if (i === 1 && r === $('box')) cancel();
  else if (i === 1 && !$('make').hidden) $('q-back').click();
  else if (i === 2 || i === 9) {
    if (r === $('box')) r.querySelector<HTMLElement>('.btns .pri')?.click();
  } else if (i === 4 || i === 5) {
    const l = r.querySelector('.items,pre,.sheet') ?? r;
    l.scrollBy(0, (i === 4 ? -0.8 : 0.8) * l.clientHeight);
  }
}
function pressInGame(i: number) {
  if (i === 8) return setMode(VIEWS[(VIEWS.indexOf(G.mode) + 1) % VIEWS.length]);
  if (i === 11) return resetView();
  if (G.req?.kind !== 'key') return;
  if (!G.req.cmd) {
    // wybieranie pola na mapie
    if (i === 0) push(46);
    else if (i === 1) push(27);
    return;
  }
  const t = tAt(G.hx, G.hy);
  if (i === 0) act([26, 28, 30, 32].includes(t) ? 62 : [25, 27, 29, 31].includes(t) && G.depth > 1 ? 60 : 44);
  else if (i === 1) act(115);
  else if (i === 2) act(97);
  else if (i === 3) act(105);
  else if (i === 4) nearbyPanel();
  else if (i === 6) sheet();
  else if (i === 7) act(102);
  else if (i === 9) settingsPanel();
}
/** Wołane w każdej klatce. */
export function pollPad(now: number) {
  const p = pad();
  if (!p) return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const down = p.buttons.map(b => b.pressed || b.value > 0.5),
    d = direction(p),
    [rx, ry] = [2, 3].map(i => (Math.abs(p.axes[i] ?? 0) > 0.18 ? p.axes[i] : 0));
  const any = d >= 0 || rx || ry || down.some((x, i) => x && !old[i]);
  if (any) {
    G.active = performance.now();
    if (!root.classList.contains('gp')) {
      root.classList.add('gp');
      if (G.playing && !greeted) {
        greeted = true;
        msg('Gamepad ready. F1 or More, Help shows what the buttons do.');
      }
    }
  }
  const r = panel();
  if (r && r === $('box') && root.classList.contains('gp') && !focused(r) && !(!G.helpOpen && asksDirection())) focus(first(r));
  const lost = hp !== null && G.hpOld !== null && G.hpOld < hp;
  hp = G.hpOld;
  if (lost) hold = true;
  frames = d === dir ? frames + 1 : 0;
  if (d < 0) {
    dir = -1;
    hold = false;
  } else if (d !== dir || (!hold && now > dirAt && frames > 3)) {
    // pierwszy krok od razu, następne po chwili i dopiero gdy gra skończy poprzedni
    const again = d === dir;
    if (r && !(!G.helpOpen && asksDirection())) {
      if (!again || now > dirAt) move(r, d);
      dirAt = now + (again ? 110 : 380);
      dir = d;
    } else if (!again || (G.req?.kind === 'key' && !queue.length)) {
      step(d, !!down[5]);
      const turn = (d === 2 || d === 6) && !over();
      dirAt = now + (turn ? (again ? 220 : 350) : again ? 130 : 300);
      dir = d;
      if ((!G.helpOpen && asksDirection()) || down[5]) hold = true;
    }
  }
  down.forEach((x, i) => {
    if (!x || old[i]) return;
    const q = panel();
    if (q) pressInPanel(i, q);
    else if (G.playing) pressInGame(i);
  });
  old = down;
  if (!panel() && G.playing && (rx || ry)) {
    const c = cams[G.view],
      L = LIM[G.view],
      k = dt * prefs.cam;
    G.yawT -= rx * 2.6 * k;
    if (calm) G.yaw = G.yawT;
    // w widoku z góry nie ma pochylenia, więc gałka przybliża
    if (G.view === 'top') c.zoom = Math.max(L[2], Math.min(L[3], c.zoom * (1 + ry * 1.4 * k)));
    else c.pitch = Math.max(L[0], Math.min(L[1], c.pitch + ry * (G.view === 'fpp' ? -1.4 : 1.4) * k));
    turning = true;
  } else if (turning) {
    turning = false;
    G.terrDirty = true;
    sync();
  }
}
export const PAD_HELP: [string, string][] = [
  ['Left stick, D-pad', 'walk; hold RB to run'],
  ['Right stick', 'camera; press it to reset the view'],
  ['A', 'take the stairs or pick up'],
  ['B', 'search and wait'],
  ['X', 'apply a tool'],
  ['Y', 'inventory'],
  ['LB', 'what is nearby'],
  ['LT', 'all actions'],
  ['RT', 'fire'],
  ['Back', 'view'],
  ['Start', 'settings'],
  ['In windows', 'A chooses, B cancels, X confirms, LB and RB scroll'],
];
const pad = () => navigator.getGamepads?.().find(q => q?.connected && q.mapping === 'standard');
export const padHere = () => !!pad();
