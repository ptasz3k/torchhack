import * as A from './assets.js';
import * as S from './sound.js';
import * as THREE from 'three';
import { mat, PAL } from './models.js';
import { jolt, near } from './camera.js';
import { calm } from './dom.js';
import type { Entity, Glyph } from './types.js';
import { heroEnt, ringG } from './entities.js';
import { G, ents, fx, heard } from './state.js';
import { wound } from './gore.js';
import { scorch, type StainKind } from './stains.js';
import { flash, world } from './scene.js';
import { boxG } from './textures.js';

const WORDS =
  'hit|miss|kill|destroy|smite|bash|slash|stab|strike|kick|cleave|whack|punch|claw|bite|slay|butt|sting|touch|swing|thrust|lunge|bludgeon|beat|scratch|jab|pummel|pound|maul|gore|lash|whip|attack|pierce|batter';
const RE_YOU = new RegExp(`^You (?:just |barely |almost |viciously |wildly |easily |mercilessly )?(?:${WORDS})\\b`);
const RE_CAST = /^You (?:cast|zap|chant|break)|^The (?:bugs|missiles?|bolt|spell)/;
const RE_SHOOT = /^You (?:shoot|fire|throw|hurl|toss)/;
const RE_THEY = new RegExp(`^(?:The |An? )?(.+?) (?:just |barely |wildly )?(${WORDS})(?:s|es)\\b(.*)`);
const face = (a?: Entity, b?: Entity | null) => {
  if (a && b && a !== b) a.rot = near(Math.atan2(b.x - a.x, b.y - a.y), a.g.rotation.y);
};
function strike(e: Entity | undefined, clip = 'attack') {
  if (!e || calm) return;
  if (!A.play(e.g.children[0], clip, clip in LONG ? LONG[clip] : 0.5) && !A.play(e.g.children[0], 'attack', 0.5)) e.lunge = performance.now();
}
/** Ciosy z zamachem potrzebują więcej czasu, żeby było je widać. */
const LONG: Record<string, number> = { thrust: 0.65, thrust2: 0.65, smash2: 0.7, punch: 0.6 };
const armed = (e: Entity | undefined, m: string) => A.moveFor(e?.g.children[0], /\bkick/i.test(m));
/** Cios odpycha trafionego; obuch mocniej. */
function shove(e: Entity, by?: Entity) {
  if (calm || !by || by === e) return;
  const d = Math.hypot(e.x - by.x, e.y - by.y) || 1,
    k = /^smash/.test(armed(by, '')) ? 0.3 : 0.18;
  e.push = { t0: performance.now(), x: ((e.x - by.x) / d) * k, z: ((e.y - by.y) / d) * k };
}
function wince(e: Entity, by?: Entity) {
  if (!e || calm) return;
  shove(e, by);
  if (!A.play(e.g.children[0], 'hit', 0.4)) e.shake = performance.now();
  spark(e.x, e.y);
}
export function fight() {
  const h = heroEnt(),
    mons = [...ents.values()]
      .filter(e => 'mp'.includes(e.s[0]))
      .sort((a, b) => Math.hypot(a.x - G.hx, a.y - G.hy) - Math.hypot(b.x - G.hx, b.y - G.hy)),
    who = (t: string, not?: Entity) => {
      t = t.toLowerCase();
      return mons.find(e => e !== not && t.includes(e.n.toLowerCase()));
    };
  heard.splice(0).forEach((m, i) =>
    setTimeout(() => {
      if (RE_SHOOT.test(m)) return strike(h, 'shoot');
      if (RE_CAST.test(m)) {
        S.play('magic', { v: 0.6 });
        return strike(h, 'cast');
      }
      if (RE_YOU.test(m)) {
        const t = who(m);
        face(h, t);
        strike(h, armed(h, m));
        const no = /miss/.test(m);
        if (t && !no) {
          wince(t, h);
          wound(h, t);
        }
        S.play(no ? 'miss' : 'hit', { v: 0.8, ...at(t) });
        if (/kill|destroy|slay/.test(m)) S.play('die', { v: 0.7, wait: 0.12, ...at(t) });
        return;
      }
      const q = RE_THEY.exec(m);
      if (!q || /^You/.test(m)) return;
      const a = who(q[1]) || (/^[A-Z][a-z]+$/.test(q[1]) ? mons.find(e => e.s[0] === 'p') : null);
      if (!a) return;
      const t = who(q[3], a) || (/^[ !.]|you/i.test(q[3]) || !q[3] ? h : null);
      S.play(/^miss/.test(q[2]) ? 'miss' : t === h ? 'hurt' : 'hit', { v: t === h ? 0.9 : 0.6, ...at(a) });
      face(a, t);
      strike(a, armed(a, q[2]));
      if (t && t !== h && q[2] !== 'miss') wince(t, a);
      else if (t && q[2] !== 'miss') shove(t, a); // własny cios bohatera trwa dalej
      if (t && q[2] !== 'miss') wound(a, t);
    }, i * 110),
  );
}
const at = (e?: Entity) => (e ? { x: e.x, y: e.y } : {});
function spark(x: number, y: number) {
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(sparkG, mat(0xffe0a0, { glow: 3 }));
    m.position.set(x, 0.55, y);
    world.add(m);
    fx.push({
      g: m,
      t0: performance.now(),
      d: 260,
      v: [Math.cos(i * 1.26 + x) * 1.6, 1.2 + (i % 2), Math.sin(i * 1.26 + x) * 1.6],
    });
  }
}
export function alertRing(x: number, y: number) {
  if (calm) return;
  const m = new THREE.Mesh(
    ringG,
    new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.04, y);
  world.add(m);
  fx.push({ g: m, t0: performance.now(), d: 900, ring: 1 });
}
const sparkG = new THREE.OctahedronGeometry(0.045);
const addMats = new Map<number, THREE.MeshBasicMaterial>();
const addMat = (c: number) => {
  let m = addMats.get(c);
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      color: c,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    m.color.multiplyScalar(1.8);
    addMats.set(c, m);
  }
  return m;
};
/** Co zostawia promień (nazwa z silnika) albo wybuch (jego kolor). */
const LEAVES: Record<string, Exclude<StainKind, 'blood'>> = { fire: 'fire', frost: 'frost', lightning: 'bolt', acid: 'acid', 9: 'fire', 15: 'frost' };
const ALONG: Record<number, number> = { 74: Math.PI / 2, 75: 0, 76: -Math.PI / 4, 77: Math.PI / 4 };
export function burst(o: Glyph) {
  const left = o.i >= 96 ? LEAVES[o.c] : o.i <= 77 ? LEAVES[o.n] : undefined;
  if (left) scorch(left, o.x, o.y, ALONG[o.i] ?? null);
  // promienie, wybuchy, tarcze: jasny rdzeń, poświata i błysk światła
  if (o.i >= 96) S.play('boom', { v: 0.8, x: o.x, y: o.y });
  else if (o.i >= 74 && o.i <= 77) S.play('magic', { v: 0.6, x: o.x, y: o.y });
  const boom = o.i >= 96,
    c = PAL[o.c & 15],
    g = new THREE.Group(),
    core = new THREE.Mesh(boom ? sphG : boxG, mat(boom ? c : 0xffffff, { glow: 3, opacity: boom ? 0.55 : 0.95 })),
    halo = new THREE.Mesh(sphG, addMat(c));
  if (boom) {
    core.scale.setScalar(0.7);
    halo.scale.setScalar(1.25);
  } else {
    const diag = o.i === 76 || o.i === 77;
    core.scale.set(0.07, 0.07, diag ? 1.45 : 1.05);
    halo.scale.set(0.42, 0.42, diag ? 1.3 : 0.95);
    g.rotation.y = o.i === 75 ? Math.PI / 2 : o.i === 76 ? Math.PI / 4 : o.i === 77 ? -Math.PI / 4 : 0;
    if (o.i > 77) {
      core.scale.setScalar(0.25);
      halo.scale.setScalar(0.6);
    }
  }
  g.add(core, halo);
  g.position.set(o.x, 0.5, o.y);
  world.add(g);
  fx.push({ g, t0: performance.now(), d: boom ? 520 : 300, grow: boom ? 1.2 : 0 });
  flash.color.setHex(c);
  flash.position.set(o.x, 0.9, o.y);
  flash.intensity = 7;
  if (boom && Math.hypot(o.x - G.hx, o.y - G.hy) < 7) jolt(0.7);
}
const sphG = new THREE.SphereGeometry(0.6, 14, 10);
