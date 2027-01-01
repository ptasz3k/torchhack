import { el, recall, remember } from './dom.js';
import { G } from './state.js';
import { prefs } from './prefs.js';
import type { CorpseInfo, InvItem } from './types.js';

/* Ułatwienia, których nie ma w oryginale; każde można wyłączyć w ustawieniach. */

let corpses: CorpseInfo[] = [];
export const gotCorpses = (v: CorpseInfo[]) => {
  corpses = v;
};
const WORD = ['Safe to eat', 'Risky', 'Do not eat'];
const verdict = ([, , risk, why]: CorpseInfo) => el('p', { className: 'note eat r' + risk }, el('b', { textContent: WORD[risk] + '. ' }), why);
/** Ocena trupa, o którego pyta gra: "There is a newt corpse here; eat it?". Przy kilku takich samych liczy się najgorszy. */
export function corpseNote(q: string) {
  if (!prefs.corpses || !/; eat (it|one)\?/.test(q)) return [];
  const l = corpses.filter(c => c[0] === '.' && q.includes(c[1] + ' corpse')).sort((a, b) => b[2] - a[2]);
  return l.length ? [verdict(l[0])] : [];
}
export const packCorpse = (i: InvItem) => (prefs.corpses && / corpse/.test(i.n) ? corpses.find(c => c[0] === i.l) : undefined);
export const corpseText = (i: InvItem) => {
  const c = packCorpse(i);
  return c ? `${WORD[c[2]]}. ${c[3]}` : '';
};

/* Modlitwa: gra nie mówi, kiedy znów wolno, więc liczymy tury od ostatniej. */
const PRAY = 'nh3d-pray';
/** last = tura ostatniej modlitwy, 0 = jeszcze żadnej, -1 = nie wiadomo (gra z innej przeglądarki) */
let pray = { born: 0, last: -1 };
export function trackPrayer() {
  if (!G.born || pray.born === G.born) return;
  pray = { born: G.born, last: G.turn <= 1 ? 0 : -1 };
  try {
    const o = JSON.parse(recall(PRAY) || '{}');
    if (o.born === G.born && Number.isInteger(o.last)) pray.last = o.last;
  } catch {}
  remember(PRAY, JSON.stringify(pray));
}
export function prayed(s: string) {
  if (!/^You begin praying to /.test(s) || !G.born) return;
  pray = { born: G.born, last: G.turn };
  remember(PRAY, JSON.stringify(pray));
}
const ago = () => G.turn - Math.max(0, pray.last);
/** 0 = wolno, 1 = tylko w biedzie, 2 = za wcześnie; progi z can_pray() w silniku przy zwykłym szczęściu */
const prayRisk = () => (pray.last > 0 ? (ago() >= 1000 ? 0 : ago() >= 500 ? 1 : 2) : ago() > 300 ? 0 : ago() > 100 ? 1 : 2);
export function prayerLine() {
  if (!prefs.prayer || !pray.born || G.tut) return '';
  if (pray.last < 0) return 'Prayer: last one unknown';
  const since = pray.last ? `, last ${ago()} turns ago` : '';
  return ['Prayer: probably safe', 'Prayer: only in trouble', 'Prayer: too early'][prayRisk()] + since;
}
export function prayerNote(q: string) {
  if (!prefs.prayer || !/^Are you sure you want to pray/.test(q) || G.tut) return [];
  const trouble = G.low || /^(Weak|Faint)/.test(G.hunger) || G.cond.some(c => /^(Stone|Slime|Strngl|FoodPois|TermIll)/.test(c));
  let risk = prayRisk(),
    why: string;
  if (pray.last < 0) {
    risk = 1;
    why = 'It is not known when you last prayed in this game.';
  } else {
    why = pray.last ? `Your last prayer was ${ago()} turns ago. About 1000 turns between prayers is safe.` : 'You have not prayed yet. The first prayer is safe from about turn 300.';
    if (risk === 1) {
      why += trouble ? ' You are in serious trouble, so it may still work.' : ' Before that it can work only in serious trouble: health below 1/7 or 6, or weak from hunger.';
      if (!trouble) risk = 2;
    }
  }
  return [
    el('p', { className: 'note eat r' + risk }, el('b', { textContent: ['Probably safe. ', 'Risky. ', 'Too early. '][risk] }), why + ' It also fails if you have angered your god, for example by killing a pet.'),
  ];
}
