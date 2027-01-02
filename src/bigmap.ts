import { $, el, phone, recall, remember } from './dom.js';
import { G, H, W, cells, isEff, isWall, itemName, key, seen, tAt } from './state.js';
import { over } from './camera.js';
import { drawn } from './minimap.js';
import { deadEnds, openEnds } from './explore.js';
import { marksHere } from './levels.js';
import { PLACES, placeName } from './nearby.js';
import { WARN } from './models.js';
import { travel } from './pointer.js';
import { hideTip, showTip } from './tip.js';
import type { Cell } from './types.js';

/*
 * Duża mapa poziomu: przezroczysta nakładka, pod którą gra toczy się dalej.
 * Leży w górnej części ekranu, żeby nie zasłaniać bohatera na środku.
 */
const cv = el('canvas', { id: 'big', hidden: true }),
  c = cv.getContext('2d')!;
cv.setAttribute('role', 'img');
cv.setAttribute('aria-label', 'Map of this level');
$('hud').prepend(cv);
const b = el('button', { id: 'big-b', type: 'button', className: 'glass', title: 'Large map over the game (F8)', textContent: '\u2922' });
b.setAttribute('aria-label', 'Large map (F8)');
$('side').append(b);

let on = recall('nh3d-big') === '1',
  /** piksele na pole; znany kawałek poziomu; rozmiar widocznej części i jej lewy górny róg, w polach */
  cell = 10,
  x0 = 0,
  y0 = 0,
  x1 = W,
  y1 = H,
  cols = W,
  rows = H,
  ox = 0,
  oy = 0,
  /** przesunięcie palcem lub myszą; znika, gdy bohater się ruszy */
  px = 0,
  py = 0,
  hero = '',
  old = '',
  laidAt = 0,
  laidFor = -1,
  ends = new Set<string>(),
  /** ślepe końce; prawda = już przeszukany */
  dead = new Map<string, boolean>(),
  endsFor = -1;
export function toggleBig() {
  on = !on;
  remember('nh3d-big', on ? '1' : '0');
  px = py = 0;
  laidAt = 0;
  old = '';
  if (!on) hideTip();
}
b.onclick = () => {
  b.blur();
  toggleBig();
};
const clamp = (v: number, a: number, z: number) => Math.max(a, Math.min(z, v));
/** Miejsce na mapę między panelami. */
function lay() {
  const r = (id: string) => $(id).getBoundingClientRect();
  let x = 8,
    y: number,
    w = innerWidth - 16,
    h: number;
  if (phone()) {
    const wide = innerWidth > innerHeight;
    y = r('log').top + (wide ? 0 : 92);
    if (wide) {
      x = r('dpad').right + 8;
      w = r('tact').left - 8 - x;
    }
    h = innerHeight * (wide ? 0.8 : 0.5) - y;
    cell = 10;
  } else {
    x = r('stat').right + 14;
    w = b.getBoundingClientRect().left - 14 - x;
    const hint = $('hint').hidden ? null : r('hint');
    y = Math.max(r('cam').bottom, hint && hint.right > x ? hint.bottom : 0) + 10;
    h = innerHeight * 0.48 - y;
    cell = clamp(Math.floor(Math.min(w / W, h / H)), 8, 18);
  }
  // tylko to, co już znane: pusta ramka zasłaniałaby grę i łapała kliknięcia
  x0 = x1 = G.hx;
  y0 = y1 = G.hy;
  for (const q of cells.values()) {
    if (q.t <= 0 && q.k === 'c') continue;
    x0 = Math.min(x0, q.x);
    x1 = Math.max(x1, q.x);
    y0 = Math.min(y0, q.y);
    y1 = Math.max(y1, q.y);
  }
  x0--;
  y0--;
  x1 += 2;
  y1 += 2;
  cols = Math.min(x1 - x0, Math.max(20, w / cell));
  rows = Math.min(y1 - y0, Math.max(9, h / cell));
  const cw = Math.round(cols * cell),
    ch = Math.round(rows * cell),
    d = devicePixelRatio || 1;
  cv.style.left = Math.round(x + Math.max(0, w - cw) / 2) + 'px';
  cv.style.top = Math.round(y) + 'px';
  cv.style.width = cw + 'px';
  cv.style.height = ch + 'px';
  if (cv.width !== Math.round(cw * d) || cv.height !== Math.round(ch * d)) {
    cv.width = Math.round(cw * d);
    cv.height = Math.round(ch * d);
    old = '';
  }
}
/** Wołane w każdej klatce; rysuje tylko, gdy coś się zmieniło. */
export function drawBig(now: number) {
  const show = on && G.playing && !G.over;
  if (cv.hidden === show) {
    cv.hidden = !show;
    b.setAttribute('aria-pressed', String(show));
  }
  if (!show) return;
  if (now - laidAt > 400 || laidFor !== drawn) {
    laidFor = drawn;
    laidAt = now;
    lay();
  }
  const at = G.lvl + ':' + key(G.hx, G.hy);
  if (at !== hero) {
    hero = at;
    px = py = 0;
  }
  const s = [drawn, at, over() ? '' : G.yaw.toFixed(2), px.toFixed(1), py.toFixed(1), x0, y0, cv.width, cv.height].join();
  if (s === old) return;
  old = s;
  if (endsFor !== drawn) {
    endsFor = drawn;
    ends = openEnds();
    dead = deadEnds(ends);
  }
  paint();
}
const DOOR = '#d0935a',
  GLYPH = '#7fe0ff';
function paint() {
  const d = devicePixelRatio || 1;
  ox = clamp(G.hx + 0.5 - cols / 2 + px, x0, x1 - cols);
  oy = clamp(G.hy + 0.5 - rows / 2 + py, y0, y1 - rows);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, cv.width, cv.height);
  c.setTransform(cell * d, 0, 0, cell * d, -ox * cell * d, -oy * cell * d); // dalej liczymy w polach
  const line = 1.6 / cell;
  const walls = new Path2D();
  for (const q of cells.values()) {
    const { x, y } = q,
      t = q.t;
    if (isWall(t)) {
      // ściana jako linia przez środki pól
      let n = 0;
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ]) {
        const o = tAt(x + dx, y + dy);
        if (!isWall(o) && !(o >= 12 && o <= 16)) continue;
        n++;
        walls.moveTo(x + 0.5, y + 0.5);
        walls.lineTo(x + 0.5 + dx / 2, y + 0.5 + dy / 2);
      }
      if (!n) walls.rect(x + 0.4, y + 0.4, 0.2, 0.2);
      continue;
    }
    if (t <= 0 || isEff(t)) continue;
    c.fillStyle = t === 38 || t === 48 ? 'rgba(60,120,215,.6)' : t === 40 ? 'rgba(235,100,45,.6)' : seen(x, y) ? 'rgba(122,146,214,.58)' : 'rgba(92,110,168,.42)';
    c.fillRect(x + 0.04, y + 0.04, 0.92, 0.92);
    if (t >= 12 && t <= 16) {
      // drzwi: pełne, gdy zamknięte
      c.fillStyle = c.strokeStyle = DOOR;
      c.lineWidth = line;
      if (t === 15 || t === 16) c.fillRect(x + 0.16, y + 0.16, 0.68, 0.68);
      else c.strokeRect(x + 0.2, y + 0.2, 0.6, 0.6);
    }
  }
  c.lineWidth = line;
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(206,214,236,.85)';
  c.stroke(walls);
  for (const k of ends) {
    const [x, y] = k.split(',').map(Number);
    c.fillStyle = 'rgba(232,183,90,.38)';
    c.strokeStyle = '#e8b75a';
    c.fillRect(x + 0.08, y + 0.08, 0.84, 0.84);
    c.strokeRect(x + 0.08, y + 0.08, 0.84, 0.84);
  }
  const sign = (s: string, x: number, y: number, color: string) => {
    c.font = '700 1.15px system-ui,sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = 0.28;
    c.strokeStyle = '#0b0d13';
    c.strokeText(s, x + 0.5, y + 0.55);
    c.fillStyle = color;
    c.fillText(s, x + 0.5, y + 0.55);
  };
  const dot = (x: number, y: number, r: number, color: string) => {
    c.beginPath();
    c.arc(x + 0.5, y + 0.5, r, 0, 7);
    c.lineWidth = 0.14;
    c.strokeStyle = '#0b0d13';
    c.stroke();
    c.fillStyle = color;
    c.fill();
  };
  for (const q of cells.values()) if (PLACES[q.t]) sign(PLACES[q.t][1], q.x, q.y, GLYPH);
  for (const [k, done] of dead) {
    const [x, y] = k.split(',').map(Number);
    sign('?', x, y, done ? '#6d7488' : '#d9b8ff');
  }
  for (const [x, y] of marksHere()) sign('$', x, y, '#ffd75e');
  for (const q of cells.values()) {
    if (q.f & 1) continue;
    if (q.k === 'o') dot(q.x, q.y, 0.2, '#f0c860');
    else if (q.k === 'p') dot(q.x, q.y, 0.38, '#58e08a');
    else if (q.k === 'm') dot(q.x, q.y, 0.38, G.peace.has(key(q.x, q.y)) ? '#e8d25a' : '#ff5a4a');
    else if (q.k === 'i') sign('?', q.x, q.y, '#ff8f7e');
    else if (q.k === 'w') dot(q.x, q.y, 0.38, '#' + WARN[q.i % 6].toString(16).padStart(6, '0'));
  }
  c.save();
  c.translate(G.hx + 0.5, G.hy + 0.5);
  c.beginPath();
  if (over()) c.arc(0, 0, 0.48, 0, 7);
  else {
    c.rotate(-G.yaw);
    for (const [x, y] of [
      [0, -0.95],
      [0.62, 0.65],
      [0, 0.32],
      [-0.62, 0.65],
    ])
      c.lineTo(x, y);
    c.closePath();
  }
  c.lineWidth = 0.3;
  c.strokeStyle = '#0b0d13';
  c.stroke();
  c.fillStyle = '#fff';
  c.fill();
  c.restore();
}
const spot = (e: MouseEvent) => {
  const r = cv.getBoundingClientRect();
  return { x: Math.floor(ox + ((e.clientX - r.left) / r.width) * cols), y: Math.floor(oy + ((e.clientY - r.top) / r.height) * rows) };
};
function name(q: Cell | undefined, x: number, y: number) {
  if (x === G.hx && y === G.hy) return ['you', hintAt(x, y)].filter(Boolean).join(', ');
  if (!q) return '';
  const shop = marksHere().find(m => m[0] === x && m[1] === y),
    what =
      q.k === 'm' || q.k === 'p'
        ? q.n + (q.k === 'p' ? ' (tame)' : G.peace.has(key(x, y)) ? ' (peaceful)' : '')
        : q.k === 'o'
          ? itemName(q)
          : q.k === 'b'
            ? q.n + ' corpse'
            : q.k === 'i'
              ? 'unseen monster'
              : q.k === 'w'
                ? `unseen, ${q.n}`
                : shop
                  ? shop[2]
                  : PLACES[q.t]
                    ? placeName(q.t)
                    : q.t === 15 || q.t === 16
                      ? 'closed door'
                      : q.t === 13 || q.t === 14
                        ? 'open door'
                        : q.t === 12
                          ? 'doorway'
                          : '';
  return [what, hintAt(x, y)].filter(Boolean).join(', ');
}
/** Co znaczy znak na polu poza tym, co tam leży. */
function hintAt(x: number, y: number) {
  const k = key(x, y),
    done = dead.get(k);
  if (ends.has(k)) return 'not explored yet';
  if (done === undefined) return '';
  return done ? 'dead end, already searched' : phone() ? 'dead end: tap Wait here about 15 times to search for a hidden passage' : 'dead end: search here for a hidden passage (type 15s)';
}
/** Opis pola przy wskaźniku albo palcu. */
function tell(e: MouseEvent) {
  const { x, y } = spot(e),
    n = name(cells.get(key(x, y)), x, y);
  n ? showTip(e.clientX, e.clientY, n) : hideTip();
}
let hold = 0,
  /** przytrzymanie palca pokazało opis, więc puszczenie nie każe iść */
  told = false;
let drag: { x: number; y: number; px: number; py: number; far: boolean } | null = null;
cv.onpointerdown = e => {
  if (e.button) return;
  // liczone od tego, co widać, a nie od przesunięcia, które mogło wyjść za brzeg
  drag = { x: e.clientX, y: e.clientY, px: ox - (G.hx + 0.5 - cols / 2), py: oy - (G.hy + 0.5 - rows / 2), far: false };
  cv.setPointerCapture(e.pointerId);
  hideTip();
  told = false;
  clearTimeout(hold);
  if (e.pointerType === 'touch')
    hold = setTimeout(() => {
      if (!drag || drag.far) return;
      told = true;
      tell(e);
    }, 450);
};
cv.onpointermove = e => {
  if (drag) {
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 8) drag.far = true;
    if (!drag.far) return;
    hideTip();
    px = drag.px - dx / cell;
    py = drag.py - dy / cell;
    return;
  }
  if (e.pointerType === 'touch') return;
  tell(e);
};
cv.onpointerup = e => {
  const d = drag;
  drag = null;
  clearTimeout(hold);
  if (told) {
    hold = setTimeout(hideTip, 1800);
    return;
  }
  if (!d || d.far) return;
  const { x, y } = spot(e);
  hideTip();
  // puste miejsce na mapie to nie cel
  if (cells.has(key(x, y))) travel(x, y);
};
cv.onpointercancel = () => (drag = null);
cv.onpointerleave = hideTip;
cv.oncontextmenu = e => e.preventDefault();
// kółko dalej przybliża grę
cv.onwheel = e => $('gl').dispatchEvent(new WheelEvent('wheel', { deltaY: e.deltaY, cancelable: true }));
