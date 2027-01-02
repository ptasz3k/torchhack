import * as S from './sound.js';
import * as THREE from 'three';
import { $, calm, el, phone } from './dom.js';
import { G } from './state.js';
import { camera } from './scene.js';
import { jolt } from './camera.js';
import { push } from './protocol.js';
import { prayerLine } from './help.js';
import { prefs } from './prefs.js';
import { help, modalKey } from './dialogs.js';
import { icon } from './icons.js';
import { picked } from './info.js';
import { hideTip, itemTip } from './tip.js';
import type { InvItem, Status, Vitals } from './types.js';

let fresh: HTMLElement[] = [];
/** Ton komunikatu: zły, ostrzeżenie, dobry, zdobycz. Pierwszy pasujący wygrywa. */
/** Śmierć za kilka tur, jeśli nic się nie zrobi; zostaje na wierzchu, dopóki trwa. */
const FATAL = /^You are slowing down|^Your limbs (are stiffening|have turned)|^You are turning (into|a little)|^You feel (deathly|very) sick|^You have become (slime|a statue)|^(You find it hard to|You can no longer) breathe|^Your (neck is|blood is) |^You're turning|strangl|^You are (dying|suffocating)/i,
  DOOM = /^(Stone|Slime|Strngl|FoodPois|TermIll)/;
const TONES: [string, RegExp][] = [
  ['bad', /^You (kill|destroy) (the )?poor |^You murderer|^You hear the shrieks|^You have a (sad|bad) feeling|^You feel guilty/i],
  ['bad', /^You (die|starve|drown|burn to|choke|turn to stone)|^(?!You\b).*\b(hits|bites|stings|kicks|butts|claws|touches|slaps|whips|gores|crushes|engulfs|swallows|strikes|punches|clubs|slashes|stabs|thrusts|swings|shoots)( you\b.*)?!|^(You are|You're) (hit|struck|bitten|burned|poisoned|jolted|splashed)|(hits|misses its grip on|digs into|burns|freezes|drains|scalds) you\b/i],
  ['warn', /\b(hungry|weak from hunger|faint|poison|stole|steals|trap ?door|explode|cursed|slowing down|limbs are|turning to|can't move|cannot move|paraly[sz]ed|blinded|can't see|confused|stunned|feverish|very sick|vomit|dizzy|door is locked|burdened|movements are|angry|shopkeeper|sense of loss|sad feeling)/i],
  ['good', /^You (kill|destroy|finish)|\b(is|are) (killed|destroyed)|^Welcome to experience level|^You feel (better|much better|strong|healthy|wise|agile|smart|charismatic|tough|hopeful|a feeling of)|resist|^You (learn|succeed)/i],
  ['loot', /^[A-Za-z$#] - |^You (see here|find|have a little trouble lifting)|^There (is|are) .* here/],
];
const tone = (s: string) => TONES.find(([, r]) => r.test(s))?.[0] ?? '';
export function msg(s: string, urgent = false) {
  if (!s?.trim()) return;
  const fatal = FATAL.test(s);
  urgent ||= fatal;
  const l = $('log'),
    old = l.lastElementChild as HTMLElement | null;
  if (old?.dataset.s === s) {
    // powtórka: licznik zamiast kolejnego wiersza
    const n = (Number(old.dataset.n) || 1) + 1;
    old.dataset.n = String(n);
    (old.querySelector('b') ?? old.appendChild(el('b'))).textContent = ' ×' + n;
    if (!fresh.includes(old)) fresh.push(old);
    old.classList.add('new');
    l.scrollTop = 1e6;
    return;
  }
  const p = el('p', { textContent: s, className: `new ${urgent ? 'urgent' : tone(s)}`.trim() });
  p.dataset.s = s;
  if (fatal) p.dataset.fatal = '1';
  l.append(p);
  fresh.push(p);
  while (l.children.length > 200) l.firstChild!.remove();
  l.scrollTop = 1e6;
}
let vit: Vitals | null = null,
  /** ostatni stan z silnika */
  stat: string[] = [];
/** Progi z newuhs() w silniku. */
const HUNGRY = 150,
  WEAK = 50,
  /** poniżej tego pasek ostrzega, że głód jest blisko */
  SOON = 300;
const foodTone = (n: number) => (n > 1000 ? 'sat' : n >= SOON ? 'ok' : n > HUNGRY ? 'soon' : n > WEAK ? 'hungry' : 'weak');
/** Ile zostało do następnego progu; w przybliżeniu, bo czary i niektóre pierścienie przyspieszają głód. */
const foodLeft = (n: number) => {
  const say = (what: string, t: number) => `${what} in about ${t} turn${t === 1 ? '' : 's'}`;
  return n > HUNGRY ? say('Hungry', n - HUNGRY) : n > WEAK ? say('Weak from hunger', n - WEAK) : 'Weak from hunger: eat now';
};
export function vitals(o: Vitals | null) {
  const up = !!o && !!vit && o.lvl > vit.lvl;
  vit = o;
  drawVitals();
  drawMore();
  const b = $('xp');
  b.hidden = !o;
  if (!o) return;
  $('b-xp').style.width = (o.next ? Math.max(0, Math.min(1, (o.exp - o.from) / (o.next - o.from))) : 1) * 100 + '%';
  b.title = o.next ? `Experience: ${o.next - o.exp} more points to level ${o.lvl + 1}` : 'The highest level';
  if (up && !calm) b.animate([{ boxShadow: '0 0 14px 4px #ffd76a', background: '#ffe9a8' }, { boxShadow: '0 0 0 0 #ffd76a' }], 1400);
}
function drawMore() {
  const v = stat;
  if (!v.length) return;
  const lvl = vit ? String(vit.lvl) : v[13],
    exp = vit ? vit.exp + (vit.next ? ' / ' + vit.next : '') : v[21].replace(/^\//, '');
  const more = [
    ['AC', v[14]],
    ['Lvl', lvl],
    // zmieniony w potwora: jego poziom obok poziomu bohatera
    ['HD', v[13] ? '' : v[15]],
    ['Exp', exp],
    ['Gold', v[10].replace(/^.*:/, '')],
    ['Turn', v[16]],
    ['', v[7]],
  ].filter(a => a[1]);
  $('s-more').replaceChildren(...more.map(([a, b]) => el('span', { className: a === 'Exp' ? 'ex' : a ? '' : 'al' }, a ? a + ' ' : '', el('b', { textContent: b }))));
}
/** Dodatki włączane w ustawieniach: najedzenie i bieżący wynik. */
export function drawVitals() {
  const b = $('food');
  b.hidden = !prefs.food || !vit;
  const s = $('s-score');
  s.hidden = !prefs.score || !vit;
  if (!vit) return;
  b.className = 'bar food ' + foodTone(vit.food);
  $('b-food').style.width = Math.max(0, Math.min(100, vit.food / 10)) + '%';
  $('s-food').textContent = `Food ${vit.food}`;
  b.title = foodLeft(vit.food);
  drawHunger();
  s.replaceChildren('Score ', el('b', { textContent: String(vit.score) }));
}
/** Sześć cech z paska stanu, w kolejności St Dx Co In Wi Ch. */
export const attributes = () => stat.slice(1, 7);
export function drawPrayer() {
  const t = prayerLine();
  $('s-pray').hidden = !t;
  $('s-pray').textContent = t;
}
const HUNGER: Record<string, string> = { Satiated: 'sat', Hungry: 'hungry', Weak: 'weak', Fainting: 'weak', Fainted: 'weak', Starved: 'weak' };
/** Etykieta głodu: słowo gry, a przy włączonym pasku jedzenia także zapowiedź. */
function drawHunger() {
  const e = $('s-cond').querySelector<HTMLElement>('.hun');
  if (!e) return;
  const s = stat[17]?.trim(),
    soon = !s && prefs.food && !!vit && foodTone(vit.food) === 'soon';
  e.textContent = s || (soon ? 'Hungry soon' : 'Not hungry');
  e.className = 'hun ' + (s ? (HUNGER[s] ?? '') : soon ? 'soon' : 'ok');
}
export function status({ v, cond }: Status) {
  const hp = +v[18],
    mx = +v[19],
    pw = +v[11],
    pm = +v[12],
    pct = mx ? Math.max(0, hp / mx) : 0;
  $('s-title').textContent = v[0].trim();
  $('s-level').textContent = v[20].trim();
  $('s-hp').textContent = `Health ${hp} / ${mx}`;
  $('b-hp').style.width = pct * 100 + '%';
  $('b-hp').parentElement!.classList.toggle('mid', pct > 0.33 && pct < 0.67);
  $('s-pw').textContent = `Power ${pw} / ${pm}`;
  $('b-pw').style.width = (pm ? (pw / pm) * 100 : 0) + '%';
  $('s-attr').replaceChildren(
    ...['St', 'Dx', 'Co', 'In', 'Wi', 'Ch'].map((n, i) => el('span', {}, el('small', { textContent: n }), v[i + 1])),
  );
  stat = v;
  drawMore();
  $('s-cond').replaceChildren(
    ...(v[19] ? [el('span', { className: 'hun' })] : []),
    ...[v[9], ...cond].filter(s => s?.trim()).map(s => el('span', { textContent: s.trim(), className: DOOM.test(s.trim()) ? 'doom' : '' })),
  );
  drawHunger();
  G.turn = +v[16] || 0;
  G.hunger = v[17].trim();
  G.cond = cond;
  G.low = hp > 0 && mx > 0 && (hp < 6 || hp < mx / 7);
  S.setDeaf(cond.some(c => /^Deaf/.test(c)));
  if (G.hpOld !== null && hp !== G.hpOld && v[19]) {
    const d = hp - G.hpOld;
    if (d < 0 && !calm) $('hurt').animate([{ opacity: Math.min(0.9, 0.25 - (d / mx) * 2) }, { opacity: 0 }], 500);
    if (d < 0) jolt(0.15 - (d / mx) * 2.5);
    if (Math.abs(d) > 1 || d < 0) float((d > 0 ? '+' : '') + d, d < 0 ? '#ff6a5c' : '#6be38a');
  }
  G.hpOld = v[19] ? hp : null;
}
function float(s: string, col: string) {
  const p = G.view === 'fpp' ? { x: 0, y: -0.1 } : new THREE.Vector3(G.hx, 1.4, G.hy).project(camera),
    b = el('b', { textContent: s });
  b.style.cssText = `left:${((p.x + 1) / 2) * innerWidth - 10}px;top:${((1 - p.y) / 2) * innerHeight - 20}px;color:${col}`;
  $('floats').append(b);
  setTimeout(() => b.remove(), 1100);
}
/* klasy przedmiotów w kolejności wyświetlania; numery z objclass.h */
const GROUPS: [string, number[]][] = [
  ['Weapons', [2]],
  ['Armor', [3]],
  ['Jewelry', [4, 5]],
  ['Tools', [6]],
  ['Food', [7]],
  ['Potions', [8]],
  ['Scrolls and books', [9, 10]],
  ['Wands', [11]],
  ['Gold and gems', [12, 13]],
];
const BUC: Record<number, [string, string]> = { 2: ['blessed', 'Blessed'], 3: ['cursed', 'Cursed'] };
/** Wiersz z rzeczą z ekwipunku, z obrazkiem. */
export function invRow(i: InvItem, onclick: () => void) {
  const e = el(
    'button',
    { className: 'it' + (i.w ? ' w' : ''), type: 'button', onclick },
    el('kbd', { textContent: i.l }),
    icon(i.c, i.m, i.k),
    // bez przedimka i bez słowa, które powtarza plakietka obok
    el('span', { textContent: i.n.replace(/^an? /, '').replace(BUC[i.b] ? /^(\d+ |the )?(blessed|cursed) / : /^$/, '$1') }),
  );
  const b = BUC[i.b];
  if (b) e.append(el('em', { className: b[0], textContent: b[1] }));
  return e;
}
const use = (i: InvItem) => () => {
  picked.l = G.req?.kind === 'key' ? i.l : '';
  if (G.req?.kind === 'key') push(105, i.l.charCodeAt(0));
  else if (G.req) modalKey(i.l);
};
export function drawInv() {
  const left = new Set(G.inv),
    out: HTMLElement[] = [];
  const part = (t: string, l: InvItem[]) => {
    if (!l.length) return;
    out.push(el('h4', { textContent: t }));
    for (const i of l) {
      left.delete(i);
      const e = invRow(i, use(i));
      itemTip(e, i);
      out.push(e);
    }
  };
  for (const [t, cs] of GROUPS)
    part(
      t,
      G.inv.filter(i => cs.includes(i.c)),
    );
  part('Other', [...left]);
  hideTip(); // wiersz pod kursorem właśnie zniknął
  $('inv-l').replaceChildren(...out);
}
$('inv-t').onclick = () => {
  const m = $('inv').classList.toggle('min');
  $('inv-t').textContent = m ? '+' : '–';
};
const ACTS = [
  ['s', 'Wait'],
  [',', 'Pick up'],
  ['o', 'Open'],
  ['e', 'Eat'],
  ['q', 'Quaff'],
  ['r', 'Read'],
  ['w', 'Wield'],
  ['W', 'Wear'],
  ['f', 'Fire'],
  ['Z', 'Cast'],
  ['>', 'Down'],
  ['<', 'Up'],
  ['_', 'Travel'],
  ['#', 'Commands'],
  ['S', 'Save'],
  ['F1', 'Help'],
];
$('acts').append(
  ...ACTS.map(([k, n]) =>
    el(
      'button',
      {
        onclick: e => {
          (e.currentTarget as HTMLElement).blur();
          k === 'F1' ? help() : G.req?.kind === 'key' && push(k.charCodeAt(0));
        },
      },
      el('kbd', { textContent: k }),
      n,
    ),
  ),
);
/** Komunikaty sprzed tej akcji są już przeczytane. */
export function read() {
  const doomed = G.cond.some(c => DOOM.test(c)),
    keep = (p: HTMLElement) => doomed && !!p.dataset.fatal;
  for (const p of fresh) if (!keep(p)) p.classList.remove('new');
  fresh = fresh.filter(keep);
  fitLog();
}
const more = el('button', {
  id: 'log-more',
  type: 'button',
  hidden: true,
  title: 'Show all messages',
  onclick: () => {
    more.blur();
    more.hidden = true;
    $('log').classList.add('open');
    $('log').scrollTop = 1e6;
  },
});
$('log').after(more);
/** Dużo nowych komunikatów: dziennik rośnie, a gdy to nie wystarcza, mówi, ile się nie zmieściło. */
export function fitLog() {
  const l = $('log');
  l.classList.toggle('many', fresh.length > 3);
  // tylko tyle miejsca, ile zajmują nowe; stare nad nimi zanikają jak zwykle
  l.style.setProperty('--new', fresh.reduce((h, p) => h + p.offsetHeight + 4, 10) + 'px');
  l.scrollTop = 1e6;
  const top = l.getBoundingClientRect(),
    lost = l.classList.contains('open') ? 0 : fresh.filter(p => p.getBoundingClientRect().top < top.top - 2).length;
  more.hidden = !lost;
  if (!lost) return;
  more.textContent = `+${lost} more`;
  // po dopasowaniu układu, bo nowe stany w pasku mogą jeszcze przesunąć dziennik
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const r = l.getBoundingClientRect();
      more.style.top = (phone() ? r.bottom + 4 : r.top - 30) + 'px';
      more.style.left = r.left + 'px';
    }),
  );
}
