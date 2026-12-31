import { $, el, lite, recall, remember } from './dom.js';
import type { CellKind, Glyph, StartOptions } from './types.js';
import { G, H, W } from './state.js';
import { clearMap, placeGlow, setCell } from './terrain.js';
import { sync } from './entities.js';
import { exportButton, importButton } from './transfer.js';
import { drawMini } from './minimap.js';
import { historyPanel, loadHistory } from './history.js';
import { closeModal } from './modal.js';
import { rcButton } from './rc.js';
import { introduce } from './intro.js';

// klasa: [nazwa, rasy, charaktery]; reguły z role.c
const ROLES: Record<string, [string, string, string]> = {
  Archeologist: ['Archeologist', 'hdg', 'ln'],
  Barbarian: ['Barbarian', 'ho', 'nc'],
  Caveman: ['Caveman', 'hdg', 'ln'],
  Healer: ['Healer', 'hg', 'n'],
  Knight: ['Knight', 'h', 'l'],
  Monk: ['Monk', 'h', 'lnc'],
  Priest: ['Priest', 'he', 'lnc'],
  Rogue: ['Rogue', 'ho', 'c'],
  Ranger: ['Ranger', 'hego', 'nc'],
  Samurai: ['Samurai', 'h', 'l'],
  Tourist: ['Tourist', 'h', 'n'],
  Valkyrie: ['Valkyrie', 'hd', 'ln'],
  Wizard: ['Wizard', 'hego', 'nc'],
};
const RACES: Record<string, [string, string, string]> = {
  h: ['human', 'Human', 'lnc'],
  e: ['elf', 'Elf', 'c'],
  d: ['dwarf', 'Dwarf', 'l'],
  g: ['gnome', 'Gnome', 'n'],
  o: ['orc', 'Orc', 'c'],
};
const AL: Record<string, [string, string]> = {
  l: ['lawful', 'Lawful'],
  n: ['neutral', 'Neutral'],
  c: ['chaotic', 'Chaotic'],
};
const GE = { female: 'Female', male: 'Male' };
const pickd = { role: 'Valkyrie', race: 'h', gender: 'female', align: 'n' };
const nameBox = $<HTMLInputElement>('f-name');
nameBox.value = recall('nh3d-name') || 'Hero';
type Choice = [string, string]; // [wartość, napis]
function chips(items: Choice[], k: keyof typeof pickd) {
  return items.map(([v, t]) => {
    const b = el('button', {
      type: 'button',
      className: 'ch',
      textContent: t,
      onclick: () => {
        pickd[k] = v;
        drawStart();
      },
    });
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(pickd[k] === v));
    return b;
  });
}
export function drawStart() {
  const [, rs, as] = ROLES[pickd.role];
  if (!rs.includes(pickd.race)) pickd.race = 'h';
  if (pickd.role === 'Valkyrie') pickd.gender = 'female';
  const al = [...as].filter(a => RACES[pickd.race][2].includes(a));
  if (!al.includes(pickd.align)) pickd.align = al[0];
  $('roles').replaceChildren(
    ...chips(
      Object.entries(ROLES).map(([k, v]): Choice => [k, v[0]]),
      'role',
    ),
  );
  const g = (t: string, a: Choice[], k: keyof typeof pickd) => {
    const d = el('div', { className: 'og' }, el('span', { textContent: t }), ...chips(a, k));
    d.setAttribute('role', 'radiogroup');
    d.setAttribute('aria-label', t);
    return d;
  };
  $('opts').replaceChildren(
    g(
      'Race',
      [...rs].map((r): Choice => [r, RACES[r][1]]),
      'race',
    ),
    g(
      'Gender',
      Object.entries(GE).filter(([k]) => pickd.role !== 'Valkyrie' || k === 'female'),
      'gender',
    ),
    g(
      'Alignment',
      al.map((a): Choice => [a, AL[a][1]]),
      'align',
    ),
  );
  if (!G.playing) showcase();
}
const begin = (o: StartOptions) => fetch('/start', { method: 'POST', body: JSON.stringify(o) });
$('sf').onsubmit = e => {
  e.preventDefault();
  const name = nameBox.value;
  remember('nh3d-name', name);
  introduce(false);
  begin({ name, role: pickd.role, race: RACES[pickd.race][0], gender: pickd.gender, align: AL[pickd.align][0] });
};
/* szybki start */
let taken: string[] = [];
const NAMES = 'Astrid Bram Cora Doran Edda Finn Greta Halvar Ingrid Joren Kara Leif Mira Nils Orla Perrin Runa Sten Tilda Ulf'.split(' ');
/** Imię z pola, a gdy taki bohater już gra, inne, żeby nie wczytać tamtej gry. */
function freeName() {
  const own = /^[A-Za-z]{1,20}$/.test(nameBox.value) ? nameBox.value : 'Hero';
  if (!taken.includes(own)) return own;
  const free = NAMES.filter(n => !taken.includes(n));
  if (free.length) return any(free);
  let n = own.slice(0, 15);
  while (taken.includes(n)) n = own.slice(0, 15) + Array.from({ length: 5 }, () => any([...'abcdefghijklmnopqrstuvwxyz'])).join('');
  return n;
}
const any = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)];
const EASY = { role: 'Valkyrie', race: 'human', gender: 'female', align: 'neutral' };
function randomHero() {
  const role = any(Object.keys(ROLES)),
    [, races, aligns] = ROLES[role],
    race = any([...races]),
    align = any([...aligns].filter(a => RACES[race][2].includes(a)));
  return { role, race: RACES[race][0], gender: role === 'Valkyrie' ? 'female' : any(Object.keys(GE)), align: AL[align][0] };
}
async function quick(o: Omit<StartOptions, 'name'>) {
  try {
    taken = await (await fetch('/saves')).json(); // mogło przybyć zapisów z innej karty
  } catch {}
  introduce(!o.tutorial);
  begin({ name: freeName(), brief: true, ...o });
}
$('q-play').onclick = () => quick(EASY);
$('q-rand').onclick = () => quick(randomHero());
$('q-tut').onclick = () => quick({ ...EASY, tutorial: true });
$('q-hist').onclick = () => {
  historyPanel(() => {
    closeModal();
    $('q-hist').focus();
  });
};
/* tworzenie bohatera ma własny ekran, żeby oba mieściły się bez przewijania */
function showMake(on: boolean) {
  $('make').hidden = !on;
  $('home').hidden = on;
  $('start').scrollTop = 0;
}
$('q-make').onclick = () => {
  showMake(true);
  if (!lite) nameBox.select(); // na telefonie od razu wyskoczyłaby klawiatura
};
const back = () => {
  showMake(false);
  $('q-make').focus();
};
$('q-back').onclick = back;
$('rc').append(...rcButton(closeModal));
$('make').onkeydown = e => {
  if (e.key === 'Escape') back();
};
export async function loadSaves() {
  showMake(false);
  loadHistory().then(l => {
    $('q-hist').hidden = !l.length;
  });
  try {
    const s: string[] = await (await fetch('/saves')).json();
    taken = s;
    $('saves').replaceChildren(
      ...s.map(n =>
        el(
          'div',
          { className: 'save' },
          el('button', { type: 'button', textContent: 'Continue: ' + n, onclick: () => {
            introduce(false);
            begin({ name: n });
          } }),
          ...exportButton(n),
        ),
      ),
    );
    const file = importButton(loadSaves);
    $('load').replaceChildren(...(file.length ? [' · ', ...file] : []));
  } catch {}
}
export function showcase() {
  // mała scenka w tle ekranu startowego
  clearMap();
  G.theme = 'main';
  const g = (x: number, y: number, k: CellKind, i: number, o: Partial<Glyph> = {}) =>
    setCell({ x, y, k, i, ch: 0, c: 7, f: 0, n: '', u: 19, ...o });
  for (let x = 30; x <= 46; x++)
    for (let y = 5; y <= 14; y++) g(x, y, 'c', y === 5 || y === 14 || x === 30 || x === 46 ? 2 : 19);
  g(36, 5, 'c', 16);
  g(44, 7, 'c', 37);
  g(33, 7, 'c', 26);
  g(39, 6, 'c', 33);
  for (let y = 11; y < 14; y++) for (let x = 43; x < 46; x++) g(x, y, 'c', 40);
  g(37, 10, 'm', 342, { f: 1, ch: 64, n: pickd.role.toLowerCase() });
  g(36, 11, 'p', 16, { ch: 100, c: 15, n: 'little dog' });
  g(41, 8, 'm', 150, { ch: 68, c: 1, n: 'red dragon' });
  g(41, 11, 'm', 70, { ch: 111, c: 4, n: 'orc' });
  g(39, 12, 'o', 12, { n: 'gold piece' });
  g(35, 8, 'o', 6, { n: 'chest' });
  g(38, 8, 'o', 8, { c: 5 });
  G.vis = '1'.repeat(W * H);
  G.terrDirty = true;
  G.hx = 37;
  G.hy = 10;
  G.lvl = -1;
  G.cur = null;
  G.snapCam = true;
  sync();
  placeGlow();
  drawMini();
  $('hud').hidden = true;
}
