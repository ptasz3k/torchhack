// Rośliny lochu: kępki trawy, paprocie, pnącza i świecące grzyby. Każda to jedna bryła powielana po mapie.
import * as THREE from 'three';

let seed = 5;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
type P = [number, number, number];
class Shape {
  p: number[] = [];
  c: number[] = [];
  tri(a: P, b: P, d: P, ca: THREE.Color, cb: THREE.Color, cd: THREE.Color) {
    this.p.push(...a, ...b, ...d);
    for (const q of [ca, cb, cd]) this.c.push(q.r, q.g, q.b);
  }
  quad(a: P, b: P, c: P, d: P, lo: THREE.Color, hi: THREE.Color) {
    this.tri(a, b, c, lo, lo, hi);
    this.tri(a, c, d, lo, hi, hi);
  }
  /** up = światło jak na podłodze, bez ciemnych tyłów liści */
  done(up = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (up) g.setAttribute('normal', new THREE.Float32BufferAttribute(this.p.map((_, i) => [0, 1, 0][i % 3]), 3));
    else g.computeVertexNormals();
    return g;
  }
}
const col = (h: number) => new THREE.Color(h);

/** Wygięty liść od (x, z) w stronę t; zwęża się ku końcowi. */
function blade(s: Shape, x: number, z: number, t: number, len: number, high: number, w: number, lo: THREE.Color, hi: THREE.Color) {
  const n = 4,
    sx = -Math.sin(t) * w,
    sz = Math.cos(t) * w;
  const at = (i: number): [P, P, THREE.Color] => {
    const q = i / n,
      r = len * q,
      y = high * (1 - (1 - q) ** 2) - high * 0.25 * q ** 3,
      k = (1 - q) ** 0.7,
      px = x + Math.cos(t) * r,
      pz = z + Math.sin(t) * r;
    return [[px + sx * k, y, pz + sz * k], [px - sx * k, y, pz - sz * k], lo.clone().lerp(hi, q)];
  };
  for (let i = 0; i < n; i++) {
    const [a, b, c] = at(i),
      [d, e, f] = at(i + 1);
    s.quad(a, b, e, d, c, f);
  }
}
export function tuftG() {
  const s = new Shape();
  for (let i = 0; i < 11; i++) {
    const t = rnd() * 6.3,
      r = rnd() * 0.05;
    blade(s, Math.cos(t) * r, Math.sin(t) * r, t, 0.05 + rnd() * 0.1, 0.1 + rnd() * 0.13, 0.011, col(0x1c3312), col(0x6c9a3c));
  }
  return s.done();
}
export function fernG() {
  const s = new Shape();
  for (let i = 0; i < 7; i++) {
    const t = (i / 7) * 6.28 + rnd() * 0.5,
      len = 0.17 + rnd() * 0.08,
      high = 0.14 + rnd() * 0.07;
    blade(s, 0, 0, t, len, high, 0.005, col(0x22381a), col(0x4c7a34));
    for (let k = 1; k < 7; k++) {
      // listki po obu stronach łodygi, ku końcowi coraz krótsze
      const q = k / 7,
        y = high * (1 - (1 - q) ** 2) - high * 0.25 * q ** 3,
        x = Math.cos(t) * len * q,
        z = Math.sin(t) * len * q,
        w = 0.062 * (1 - q * 0.75);
      for (const e of [-1, 1]) {
        const u = t + e * 1.15;
        s.tri(
          [x, y, z],
          [x + Math.cos(u) * w, y - 0.012, z + Math.sin(u) * w],
          [x + Math.cos(t) * 0.028, y + 0.004, z + Math.sin(t) * 0.028],
          col(0x2a4a20),
          col(0x6aa048),
          col(0x3f6c2c),
        );
      }
    }
  }
  return s.done();
}
/** Pnącze zwisające ze ściany; z = 0 to jej powierzchnia, y = 1 górna krawędź. */
export function vineG() {
  const s = new Shape();
  for (let i = 0; i < 5; i++) {
    let x = -0.3 + i * 0.15 + (rnd() - 0.5) * 0.08;
    const end = 0.25 + rnd() * 0.5;
    for (let y = 1; y > end; y -= 0.055) {
      const nx = x + (rnd() - 0.5) * 0.035;
      s.quad([x - 0.005, y, 0.012], [x + 0.005, y, 0.012], [nx + 0.005, y - 0.055, 0.012], [nx - 0.005, y - 0.055, 0.012], col(0x2c2a16), col(0x33401c));
      const e = rnd() < 0.5 ? -1 : 1,
        w = 0.03 + rnd() * 0.022;
      s.tri([x, y, 0.014], [x + e * w, y + 0.008, 0.045], [x + e * w * 0.7, y - w * 1.15, 0.03], col(0x2a4a1e), col(0x5f9440), col(0x416f2c));
      s.tri([x, y, 0.014], [x + e * w * 0.7, y - w * 1.15, 0.03], [x + e * w * 0.05, y - w, 0.02], col(0x2a4a1e), col(0x416f2c), col(0x34581f));
      x = nx;
    }
  }
  return s.done(false);
}
export function shroomG() {
  const s = new Shape();
  for (const [x, z, h, r] of [
    [0, 0, 0.13, 0.05],
    [0.075, 0.03, 0.08, 0.035],
    [-0.05, 0.055, 0.06, 0.028],
  ]) {
    const n = 8,
      p = (i: number, q: number, y: number): P => [x + Math.cos((i / n) * 6.2832) * q, y, z + Math.sin((i / n) * 6.2832) * q];
    for (let i = 0; i < n; i++) {
      s.quad(p(i + 1, 0.01, 0), p(i, 0.01, 0), p(i, 0.008, h), p(i + 1, 0.008, h), col(0x30343a), col(0x586068));
      s.quad(p(i + 1, r, h), p(i, r, h), p(i, r * 0.6, h + r * 0.55), p(i + 1, r * 0.6, h + r * 0.55), col(0xbff4ff), col(0x58b8d8));
      s.tri(p(i + 1, r * 0.6, h + r * 0.55), p(i, r * 0.6, h + r * 0.55), [x, h + r * 0.75, z], col(0x58b8d8), col(0x58b8d8), col(0x3c98c0));
    }
  }
  return s.done(false);
}
