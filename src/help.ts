import { el } from './dom.js';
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
