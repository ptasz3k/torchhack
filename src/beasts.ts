import { prefs } from './prefs.js';
import type { MonsterKind } from './types.js';

/* Krótki opis gatunku potwora: poziom, szybkość i czym jest groźny. Numery ataków z monattk.h. */
let kinds: MonsterKind[] = [];
export const gotKinds = (l: MonsterKind[]) => {
  kinds = l;
};
const DOES: Record<number, string> = {
  2: 'burns',
  3: 'freezes',
  4: 'puts you to sleep',
  5: 'disintegrates',
  6: 'shocks',
  7: 'is poisonous',
  8: 'burns with acid',
  11: 'blinds',
  12: 'stuns',
  13: 'slows you down',
  14: 'paralyzes',
  15: 'drains levels',
  16: 'drains magic power',
  17: 'hurts your legs',
  18: 'turns you to stone',
  19: 'sticks to you',
  20: 'steals gold',
  21: 'steals things',
  22: 'steals things',
  23: 'teleports you',
  24: 'rusts armor',
  25: 'confuses',
  26: 'swallows and digests you',
  28: 'can drown you',
  29: 'can make you a werecreature',
  30: 'is poisonous',
  31: 'is poisonous',
  32: 'eats your brain',
  33: 'makes you sick',
  34: 'rots leather armor',
  35: 'seduces',
  36: 'makes you hallucinate',
  37: 'can kill at once',
  38: 'makes you sick',
  39: 'makes you starve',
  40: 'turns you into slime',
  41: 'weakens your armor',
  42: 'corrodes armor',
  43: 'changes your shape',
  240: 'casts spells',
  241: 'casts spells',
  242: 'breathes various things',
  252: 'steals the Amulet',
  253: 'curses things',
};
const PASSIVE = [0, 14];
export const kindOf = (i: number): MonsterKind | undefined => kinds[i];
export const beast = (i: number) => (prefs.beasts && kinds[i] ? describe(kinds[i]) : '');
export function describe(k: MonsterKind) {
  const [level, speed, ac, stone, at] = k,
    does = new Set<string>(),
    back = new Set<string>();
  let hit = 0,
    far = false;
  for (let j = 0; j < at.length; j += 4) {
    const [a, d, n, s] = at.slice(j, j + 4);
    if (PASSIVE.includes(a)) {
      if (d) back.add(DOES[d] ?? 'hurts');
      continue;
    }
    if (DOES[d]) does.add(DOES[d]);
    if ([10, 12, 15, 255].includes(a)) far = true;
    hit += (n || 1) * s;
  }
  const pace = !speed ? 'It does not move.' : speed < 12 ? `Slower than most heroes (speed ${speed}, yours is usually 12).` : speed === 12 ? 'As fast as most heroes (speed 12).' : `Faster than most heroes (speed ${speed}, yours is usually 12).`;
  return [
    `Usually level ${level}, armor class ${ac}.`,
    pace,
    hit ? `Hits for up to ${hit} in a turn.` : '',
    does.size ? `It ${[...does].join(', ')}.` : '',
    far ? 'It can attack from a distance.' : '',
    stone ? 'Never touch it with bare hands.' : '',
    back.size ? `If you hit it up close, it ${[...back].join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}
