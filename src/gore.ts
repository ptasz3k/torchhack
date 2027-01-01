// Kto krwawi i jakim kolorem. Klasa potwora (litera) mówi prawie wszystko, resztę nazwa.
import { PAL } from './models.js';
import * as A from './assets.js';
import { bleed, type Spray } from './stains.js';
import type { Entity } from './types.js';

const RED = 0x8c0a0a;
/** Duchy, żywioły, golemy, wiry, światła, mumie, licze, ksorny i anioły nie mają czym krwawić. */
const DRY = /^[ 'vyEXWLMAx]$/;
function colorOf(e: Entity): number | null {
  const c = String.fromCharCode(e.ch),
    n = e.n.toLowerCase();
  if (/skeleton|gargoyle|shade|ghost|lurker|trapper/.test(n)) return null;
  if (/flesh golem|stalker/.test(n)) return RED;
  if (DRY.test(c)) return null;
  if (c === 'Z') return 0x3c2614;
  if (/[as]/.test(c)) return 0x66801c; // owady i pająki
  if (/[bjPFem]/.test(c)) {
    // śluz w kolorze potwora, przygaszony
    const p = PAL[e.c & 15];
    return (((p >> 16) * 0.55) << 16) | ((((p >> 8) & 255) * 0.55) << 8) | ((p & 255) * 0.55);
  }
  return c === '&' || c === 'V' ? 0x4c0608 : RED;
}
const STYLE: Record<string, Spray> = { slash: 'slash', slash2: 'slash', thrust: 'thrust', thrust2: 'thrust', smash: 'smash', smash2: 'smash' };
/** Cios postaci a w postać e; kill = śmiertelny. */
export function wound(a: Entity | undefined, e: Entity, kill = false) {
  const c = colorOf(e);
  if (c === null) return;
  const how = (a && STYLE[A.moveFor(a.g.children[0])]) || 'bite';
  bleed(e.x, e.y, a ? e.x - a.x : 0, a ? e.y - a.y : 0, a ? how : 'smash', c, kill ? 2.2 : 1);
}
