import { G, VIEWS, isView, queue } from './state.js';
import { $, remember } from './dom.js';
import { Q, over, resetView, setMode } from './camera.js';
import { asksDirection, closeHelp, help, modalKey, moveFocus, reading, scrollBox } from './dialogs.js';
import { faceKey, sync } from './entities.js';
import { held } from './grid.js';
import { drawMini } from './minimap.js';
import { read } from './hud.js';
import { push } from './protocol.js';
import { nearbyPanel } from './nearby.js';
import { explore, exploring, stopExplore } from './explore.js';
import { toggleBig } from './bigmap.js';
import { askLevels } from './levels.js';
import { useQuick } from './quick.js';
import { heroSheet } from './hero.js';
import { toggleNotebook } from './notebook.js';

const awake = (e: Event) => {
  G.active = performance.now();
  if (e.target !== $('mini')) $('side').classList.remove('big');
};
for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, awake, { capture: true, passive: true });
addEventListener(
  'pointermove',
  e => {
    if (e.buttons) G.active = performance.now();
  },
  { capture: true, passive: true },
);
const RING = 'kulnjbhy';
const DIR: Record<string, number> = {
  ArrowUp: 0,
  ArrowRight: 2,
  ArrowDown: 4,
  ArrowLeft: 6,
  Numpad8: 0,
  Numpad9: 1,
  Numpad6: 2,
  Numpad3: 3,
  Numpad2: 4,
  Numpad1: 5,
  Numpad4: 6,
  Numpad7: 7,
  PageUp: 1,
  PageDown: 3,
  End: 5,
};
// yaw > 0 przesuwa kamerę na wschód, więc "góra ekranu" skręca na północny zachód
export const dirKey = (i: number) => RING[(i - (Math.round(G.yawT / Q) % 8) + 16) % 8];
export function toggleLabels() {
  G.labels = !G.labels;
  remember('nh3d-labels', G.labels ? '1' : '0');
}
let turnAt = 0;
/** Ctrl ze strzałką: bohater tylko się obraca, tura nie mija. W TPP i FPP obraca się kamera. */
function turn(d: number) {
  G.active = performance.now();
  if (over()) return faceKey(dirKey(d).charCodeAt(0));
  if (!d) return;
  G.yawT = (Math.round(G.yawT / Q) + (d === 4 ? 4 : d === 6 ? 1 : -1)) * Q;
  G.terrDirty = true;
  sync();
  drawMini();
}
const hold = (e: KeyboardEvent) => {
  held.key = !G.playing || G.helpOpen || e.getModifierState('AltGraph') || e.ctrlKey === e.altKey ? '' : e.ctrlKey ? 'ctrl' : 'alt';
  G.active = performance.now();
  // sam Alt otwierałby menu przeglądarki
  if (e.key === 'Alt' && G.playing) e.preventDefault();
};
addEventListener('keydown', hold);
addEventListener('keyup', hold);
addEventListener('blur', () => {
  held.key = '';
});
const nextMode = () => setMode(VIEWS[(VIEWS.indexOf(G.mode) + 1) % VIEWS.length]);
for (const b of $('views').querySelectorAll<HTMLElement>('button[data-v]'))
  b.onclick = () => {
    const v = b.dataset.v;
    if (v === G.mode && G.view === v) resetView();
    else if (isView(v)) setMode(v);
    b.blur();
  };
setMode(G.mode);
addEventListener('keydown', e => {
  if (!G.playing || e.isComposing || e.metaKey) return;
  if (G.over) {
    // po końcu gry działają już tylko przyciski na ekranie końcowym
    if (e.key === 'F1' || e.key === 'F3' || (e.repeat && e.key === 'Enter')) e.preventDefault();
    return;
  }
  if (e.key === 'F1') {
    e.preventDefault();
    G.helpOpen ? closeHelp() : help();
    return;
  }
  if (e.key === 'F2') {
    e.preventDefault();
    if (!e.repeat) nextMode();
    return;
  }
  if (e.key === 'F3') {
    e.preventDefault();
    toggleLabels();
    return;
  }
  if (e.key === 'F4') {
    e.preventDefault();
    if (G.helpOpen) closeHelp();
    else if (G.req?.kind === 'key') nearbyPanel();
    return;
  }
  if (e.key === 'F6') {
    e.preventDefault();
    if (!e.repeat) explore();
    return;
  }
  if (e.key === 'F7') {
    e.preventDefault();
    if (G.helpOpen) closeHelp();
    else askLevels();
    return;
  }
  if (e.key === 'F8') {
    e.preventDefault();
    if (!e.repeat) toggleBig();
    return;
  }
  if (e.key === 'F10') {
    e.preventDefault();
    if (!e.repeat) heroSheet();
    return;
  }
  if (e.key === 'F9') {
    e.preventDefault();
    if (!e.repeat) toggleNotebook();
    return;
  }
  if (exploring()) {
    e.preventDefault();
    return stopExplore();
  }
  const slot = e.altKey && !e.ctrlKey ? /^Digit([1-4])$/.exec(e.code) : null;
  if (slot) {
    e.preventDefault(); // w przeglądarce Alt+cyfra bywa zmianą karty
    if (!e.repeat) useQuick(+slot[1] - 1);
    return;
  }
  if (reading() && !e.ctrlKey && !e.altKey && !((e.key === ' ' || e.key === 'Enter') && (e.target as HTMLElement).tagName === 'BUTTON') && (e.target as HTMLElement).tagName !== 'INPUT' && scrollBox(e.key)) {
    e.preventDefault();
    return;
  }
  if (G.helpOpen) {
    if (e.key !== 'Escape' && $('box').contains(document.activeElement)) return; // przyciski w oknie
    if (['Escape', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      closeHelp();
    }
    return;
  }
  const tag = (e.target as HTMLElement).tagName;
  if (tag === 'INPUT') return;
  // tylko przycisk w oknie; ten pod spodem, kliknięty wcześniej, nie może przejąć odpowiedzi
  // a w menu z zaznaczaniem Enter zatwierdza; na klikniętym przed chwilą wierszu odznaczałby go
  const row = e.key === 'Enter' && G.req?.kind === 'menu' && G.req.how === 2 && (e.target as HTMLElement).classList.contains('it');
  if (tag === 'BUTTON' && (e.key === 'Enter' || e.key === ' ') && !row && $('box').contains(e.target as Node)) return;
  if (['Shift', 'Control', 'Alt', 'AltGraph', 'Tab'].includes(e.key) || /^F\d/.test(e.key)) return;
  if (G.req?.kind !== 'menu' && (e.code === 'Home' || (e.key === 'Home' && !e.code))) return resetView();
  if (e.ctrlKey && 'rcv'.includes(e.key) && e.key !== 'v') return; // odświeżanie i kopiowanie zostają przeglądarce
  e.preventDefault();
  let d = DIR[e.code] ?? DIR[e.key];
  const arrow = /^Arrow/.test(e.code || e.key),
    walks = !G.req || G.req.kind === 'key' || asksDirection(),
    slant = arrow && e.altKey && !e.ctrlKey && walks;
  if (arrow && e.ctrlKey && !e.altKey && walks && !asksDirection()) return turn(d);
  // z Altem strzałka idzie na ukos: o pół skrętu dalej zgodnie z zegarem
  if (slant) d = (d + 1) % 8;
  let k = e.key;
  if (d !== undefined && G.req && !['key', 'menu'].includes(G.req.kind) && !asksDirection()) return moveFocus(d);
  if (d !== undefined && G.req?.kind !== 'menu') {
    const side = !slant && /^Arrow(Left|Right)$/.test(e.code || e.key) && !over();
    if (side && !e.shiftKey && (!G.req || G.req.kind === 'key')) {
      // obrót w miejscu nie zużywa tury
      if (e.repeat && performance.now() - turnAt < 170) return;
      turnAt = performance.now();
      G.yawT = (Math.round(G.yawT / Q) + (d === 6 ? 1 : -1)) * Q;
      G.terrDirty = true;
      sync();
      drawMini();
      return;
    }
    k = dirKey(d);
    if (e.shiftKey && !side) k = k.toUpperCase();
  }
  G.autoTurn = d === undefined;
  if (G.req && G.req.kind !== 'key') {
    modalKey(k);
    return;
  }
  let c = k === 'Escape' ? 27 : k === 'Enter' ? 13 : k === 'Backspace' ? 8 : k.length === 1 ? k.charCodeAt(0) : 0;
  if (!c || c > 126 || (G.req?.kind === 'key' && G.req.cmd && (c === 13 || c === 32))) return;
  if (e.ctrlKey) c &= 31;
  else if (e.altKey && !slant) c |= 128;
  read();
  if (queue.length < 2) push(d === undefined ? c : 'k' + c);
});
