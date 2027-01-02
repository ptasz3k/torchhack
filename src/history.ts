import { el } from './dom.js';
import { btn, open } from './modal.js';
import { tripOf, tripView, type Trip } from './journal.js';
import { hasNotes, notebookButton } from './notebook.js';

/* Poprzedni bohaterowie: z dziennika gier, który prowadzi sam NetHack (xlogfile). */
interface Game {
  who: string;
  kind: string;
  how: string;
  points: number;
  deepest: number;
  turns: number;
  end: Date | null;
}
const ROLE: Record<string, string> = Object.fromEntries(
  'Archeologist Barbarian Caveman Healer Knight Monk Priest Rogue Ranger Samurai Tourist Valkyrie Wizard'
    .split(' ')
    .map(r => [r.slice(0, 3), r]),
);
const RACE: Record<string, string> = { Hum: 'human', Elf: 'elven', Dwa: 'dwarvish', Gno: 'gnomish', Orc: 'orcish' };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function parse(text: string) {
  const out: Game[] = [];
  for (const line of text.split('\n')) {
    const o: Record<string, string> = {};
    for (const f of line.split('\t')) {
      const i = f.indexOf('=');
      if (i > 0) o[f.slice(0, i)] = f.slice(i + 1);
    }
    if (!o.name || !o.death) continue;
    const t = +o.endtime;
    out.push({
      who: o.name,
      kind: `${RACE[o.race] ?? ''} ${ROLE[o.role] ?? o.role ?? ''}`.trim(),
      how: cap(o.death) + (o.while ? `, while ${o.while}` : ''),
      points: +o.points || 0,
      deepest: +o.maxlvl || 0,
      turns: +o.turns || 0,
      end: t ? new Date(t * 1000) : null,
    });
  }
  return out;
}
export async function loadHistory() {
  try {
    const r = await fetch('/history');
    return r.ok ? parse(await r.text()) : [];
  } catch {
    return [];
  }
}
const num = (n: number) => n.toLocaleString('en-US');
export async function historyPanel(close: () => void) {
  const l = await loadHistory(),
    best = Math.max(0, ...l.map(g => g.points)),
    top = l.find(g => g.points === best && best > 0);
  const stats: [string, string][] = [
    ['Heroes', num(l.length)],
    ['Best score', num(best)],
    ['Deepest level', num(Math.max(0, ...l.map(g => g.deepest)))],
  ];
  const c = btn('Close (Esc)', close, 1);
  const box = el('div', { className: 'panel' },
    el('h3', { textContent: 'Past heroes' }),
    el(
      'div',
      { className: 'items hist' },
      ...(l.length
        ? [
            el(
              'dl',
              { className: 'stats' },
              ...stats.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))),
            ),
            ...l
              .slice(-200)
              .reverse()
              .map(g => {
                const t = tripOf(g.who, g.turns);
                return el(
                  'div',
                  { className: 'hero' + (g === top ? ' top' : '') },
                  el('b', { textContent: g.who }),
                  el('span', { textContent: g.kind + (g === top ? ' · best score' : '') }),
                  el('b', { className: 'pts', textContent: num(g.points) + (g.points === 1 ? ' point' : ' points') }),
                  el('p', { textContent: g.how }),
                  el('small', {
                    textContent: [
                      `deepest level ${g.deepest}`,
                      `${num(g.turns)} turns`,
                      g.end?.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  }),
                  ...(t ? [el('div', { className: 'btns' }, btn('Journal', () => tripPanel(g.who, t, () => historyPanel(close))))] : []),
                );
              }),
          ]
        : [el('p', { textContent: 'No finished games yet.' })]),
    ),
    el('div', { className: 'btns' }, c, ...(hasNotes() ? [notebookButton(close)] : [])),
  );
  open(false, box);
  box.onkeydown = e => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
  };
  c.focus();
}
function tripPanel(who: string, t: Trip, back: () => void) {
  const c = btn('Back (Esc)', back, 1),
    box = el('div', { className: 'panel' }, el('h3', { textContent: 'Journal of ' + who }), el('div', { className: 'items hist' }, ...tripView(t)), el('div', { className: 'btns' }, c));
  open(false, box);
  box.onkeydown = e => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    back();
  };
  c.focus();
}
