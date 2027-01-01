import { G, cells, isWall, key, seen, tAt } from './state.js';
import { Q, over } from './camera.js';
import { $ } from './dom.js';

/* kompas i opis pola pod nogami */
const SIDES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const UNDER: Record<number, string> = {
  25: 'stairs up',
  26: 'stairs down',
  27: 'ladder up',
  28: 'ladder down',
  29: 'branch stairs up',
  30: 'branch stairs down',
  31: 'branch ladder up',
  32: 'branch ladder down',
  33: 'altar',
  34: 'grave',
  35: 'throne',
  36: 'sink',
  37: 'fountain',
};
let compassOld = '';
let yawOld = '';
let drawnYaw = '';
export function drawCompass() {
  const i = ((-Math.round(G.yawT / Q) % 8) + 8) % 8,
    u = over() ? '' : UNDER[tAt(G.hx, G.hy)] || '',
    r = G.yaw.toFixed(2),
    s = `Facing: ${SIDES[i]}${u ? ' · standing on: ' + u : ''}`;
  if (r !== yawOld) $('hud').parentElement!.style.setProperty('--yaw', (yawOld = r) + 'rad'); // strzałki w spisie okolicy
  if (G.playing && !over() && r !== drawnYaw) drawHero();
  if (s !== compassOld) $('compass').textContent = compassOld = s;
}
/* minimapa */
const screen = $<HTMLCanvasElement>('mini').getContext('2d')!;
// sama mapa osobno, żeby kierunek patrzenia dało się odświeżać w każdej klatce obrotu
const mc = new OffscreenCanvas(320, 84).getContext('2d')!;
export const terrainColor = (t: number, lit: boolean) =>
  isWall(t)
    ? '#7d8494'
    : t >= 13 && t <= 16
      ? '#b07a42'
      : t >= 25 && t <= 32
        ? '#7fe0ff'
        : t === 38 || t === 48
          ? '#3568b8'
          : t === 40
            ? '#e0602a'
            : t >= 33 && t <= 37
              ? '#e8b75a'
              : lit
                ? '#4a4c58'
                : '#2b2d38';
/** Rośnie z każdą zmianą mapy. */
export let drawn = 0;
export function drawMini() {
  drawn++;
  mc.clearRect(0, 0, 320, 84);
  for (const c of cells.values()) {
    if (c.t <= 0 && c.k !== 'z') continue;
    mc.fillStyle = terrainColor(c.t, seen(c.x, c.y));
    mc.fillRect(c.x * 4, c.y * 4, 4, 4);
    if (c.k === 'm' && !(c.f & 1)) {
      mc.fillStyle = G.peace.has(key(c.x, c.y)) ? '#e8d25a' : '#ff5a4a';
      mc.fillRect(c.x * 4, c.y * 4, 4, 4);
    } else if (c.k === 'p') {
      mc.fillStyle = '#58e08a';
      mc.fillRect(c.x * 4, c.y * 4, 4, 4);
    } else if (c.k === 'o') {
      mc.fillStyle = '#d8b860';
      mc.fillRect(c.x * 4 + 1, c.y * 4 + 1, 2, 2);
    }
  }
  drawHero();
}
function drawHero() {
  drawnYaw = G.yaw.toFixed(2);
  screen.clearRect(0, 0, 320, 84);
  screen.drawImage(mc.canvas, 0, 0);
  screen.fillStyle = '#fff';
  screen.fillRect(G.hx * 4 - 1, G.hy * 4 - 1, 6, 6);
  if (over()) return;
  screen.strokeStyle = '#ffe9a8';
  screen.lineWidth = 2;
  screen.beginPath();
  screen.moveTo(G.hx * 4 + 2, G.hy * 4 + 2);
  screen.lineTo(G.hx * 4 + 2 - Math.sin(G.yaw) * 13, G.hy * 4 + 2 - Math.cos(G.yaw) * 13);
  screen.stroke();
}
