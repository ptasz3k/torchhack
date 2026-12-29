import * as S from './sound.js';
import * as THREE from 'three';
import { EffectComposer } from './vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/addons/postprocessing/OutputPass.js';
import { PAL, mat, hero as heroModel, monster, statue, corpse, item, unknown, feature } from './models.js';
import * as A from './assets.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const W = 80, H = 21, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
/* telefon: osobny układ (klasa m) i lżejsza grafika (lite) */
const small = matchMedia('(pointer: coarse), (max-width: 700px), (max-height: 480px)'), lite = matchMedia('(pointer: coarse)').matches;
const phone = () => document.documentElement.classList.contains('m'), setSmall = () => document.documentElement.classList.toggle('m', small.matches); setSmall(); small.addEventListener('change', setSmall);
new ResizeObserver(() => document.documentElement.style.setProperty('--st', $('stat').offsetHeight + 'px')).observe($('stat'));

/* ================= scena ================= */
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); // wygładza composer, więc samo płótno nie musi
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0d13); scene.fog = new THREE.Fog(0x0b0d13, 18, 46);
let active = 0, tick = 0;
const camera = new THREE.PerspectiveCamera(42, 1, .04, 120);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: lite || devicePixelRatio > 1.25 ? 2 : 4 }));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .28, .5, 1.6);
composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); bloom.enabled = !lite; composer.addPass(new OutputPass());
const hemi = new THREE.HemisphereLight(0xb8c8f0, 0x30281f, 1.15), sun = new THREE.DirectionalLight(0xcfd9ff, .75);
sun.position.set(-6, 14, 5); scene.add(hemi, sun);
const torch = new THREE.PointLight(0xffb066, 9, 13, 1.3);
torch.castShadow = true; torch.shadow.mapSize.set(lite ? 256 : 512, lite ? 256 : 512); renderer.shadowMap.autoUpdate = false; torch.shadow.bias = -.004; torch.shadow.normalBias = .03; scene.add(torch);
const glowers = Array.from({ length: lite ? 3 : 5 }, () => { const l = new THREE.PointLight(0xffffff, 0, 6, 1.8); scene.add(l); return l; });
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

/* tekstury rysowane w kodzie */
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function tex(draw, srgb) {
  const c = document.createElement('canvas'); c.width = c.height = 256; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const noise = (g, n, a) => { for (let i = 0; i < n; i++) { const v = rnd() * 255 | 0; g.fillStyle = `rgba(${v},${v},${v},${a})`; const s = 1 + rnd() * 5; g.fillRect(rnd() * 256, rnd() * 256, s, s); } };
const blocks = (rows, cols, shift) => g => {
  g.fillStyle = '#2c2c2c'; g.fillRect(0, 0, 256, 256); const h = 256 / rows, w = 256 / cols;
  for (let r = 0; r < rows; r++) for (let c = -1; c <= cols; c++) { const v = 165 + rnd() * 70 | 0; g.fillStyle = `rgb(${v},${v},${v - 4})`; g.beginPath(); g.roundRect(c * w + (r % 2 ? shift * w : 0) + 3, r * h + 3, w - 6, h - 6, 7); g.fill(); }
  noise(g, 1800, .09);
};
const rough = g => { g.fillStyle = '#aaa'; g.fillRect(0, 0, 256, 256); noise(g, 2600, .16); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${rnd() > .5 ? '255,255,255' : '0,0,0'},.09)`; g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 10 + rnd() * 30, 6 + rnd() * 20, rnd() * 3, 0, 7); g.fill(); } };
const waves = g => { g.fillStyle = '#777'; g.fillRect(0, 0, 256, 256); g.lineWidth = 5; for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(255,255,255,${.1 + rnd() * .35})`; const x = rnd() * 256, y = rnd() * 256; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 20, y - 18, x + 40, y + 18, x + 66, y); g.stroke(); } };
const T = { wall: tex(blocks(4, 2, .5), 1), floor: tex(blocks(2, 2, 0), 1), rough: tex(rough, 1), liquid: tex(waves, 1) };
const std = (map, o = {}) => new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 2, roughness: .88, ...o });
const boxG = new THREE.BoxGeometry(1, 1, 1);
function batch(m, cast = false, g = boxG) { const i = new THREE.InstancedMesh(g, m, W * H); i.count = 0; i.frustumCulled = false; i.castShadow = cast; i.receiveShadow = true; i.setColorAt(0, new THREE.Color()); scene.add(i); return i; }
const rockG = (() => { // nieregularna bryła skały
  const g = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = Math.sin(x * 13 + y * 7) * Math.cos(z * 11 + y * 5) * .055; p.setXYZ(i, x * (1 + q), y + (y > .4 ? q * .5 : 0), z * (1 - q)); } g.computeVertexNormals(); return g; })();
const B = {
  wall: batch(std(T.wall), true), rock: batch(std(T.rough), true, rockG), floor: batch(std(T.floor)), path: batch(std(T.rough)),
  water: batch(std(T.liquid, { roughness: .12, metalness: .25, emissive: 0x0c2c60, emissiveIntensity: .7 })),
  lava: batch(std(T.liquid, { emissive: 0xff4a08, emissiveMap: T.liquid, emissiveIntensity: 2.4 })),
  ice: batch(std(T.rough, { roughness: .08, metalness: .15 })),
  ceil: batch(std(T.rough)),
};
// miękkie zaciemnienie przy ścianach i żarzące się szczeliny Gehennomu
const soft = tex(g => { const q = g.createRadialGradient(128, 128, 40, 128, 128, 128); q.addColorStop(0, 'rgba(0,0,0,.62)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); });
const veins = tex(g => { g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#fff'; for (let i = 0; i < 4; i++) { let x = 40 + rnd() * 170, y = 20 + rnd() * 40; g.lineWidth = 2 + rnd() * 3; g.beginPath(); g.moveTo(x, y); while (y < 230) { x += (rnd() - .5) * 60; y += 14 + rnd() * 24; g.lineTo(x, y); } g.stroke(); } });
const flatG = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
B.ao = batch(new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false }), false, flatG); B.ao.receiveShadow = false; B.ao.renderOrder = 1;
B.ember = batch(new THREE.MeshBasicMaterial({ color: 0xff5a18, map: veins, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), false, flatG); B.ember.renderOrder = 2;
B.flame = batch(new THREE.MeshBasicMaterial({ color: 0xffb040 }), false, new THREE.SphereGeometry(.5, 8, 6)); B.flame.material.color.multiplyScalar(2.6);
const KIT = { wall: 'wall', crack: 'wall_cracked', corner: 'wall_corner', tee: 'wall_tsplit', cross: 'wall_crossing', torch: 'torch_mounted', f0: 'floor_tile_small', f1: 'floor_tile_small_broken_a', f2: 'floor_tile_small_broken_b', f3: 'floor_tile_small_weeds_a', f4: 'floor_tile_small_weeds_b', f5: 'floor_tile_small_decorated', d0: 'floor_dirt_small_a', d1: 'floor_dirt_small_b', d2: 'floor_dirt_small_c', d3: 'floor_dirt_small_d', w0: 'floor_wood_small', w1: 'floor_wood_small_dark' };
let kitOK = false;
A.ready.then(() => { // zamiana części zestawu na instancje w skali pól
  for (const [k, n] of Object.entries(KIT)) {
    let m = null; A.kitPart(n)?.traverse(o => { if (o.isMesh && !m) m = o; }); if (!m) return;
    const g = m.geometry.clone(); for (const a of Object.keys(g.attributes)) if (a !== 'uv' && a !== 'normal' && a !== 'position') g.deleteAttribute(a); // kwantyzacja: rozpakuj przed skalowaniem
    for (const a of ['position', 'normal']) { const q = g.attributes[a], f = new Float32Array(q.count * 3); for (let i = 0; i < q.count; i++) { f[i * 3] = q.getX(i); f[i * 3 + 1] = q.getY(i); f[i * 3 + 2] = q.getZ(i); } g.setAttribute(a, new THREE.BufferAttribute(f, 3)); }
    const z = 'fdw'.includes(k[0]) && k.length === 2 ? .5 : k === 'torch' ? .42 : .25; g.applyMatrix4(m.matrixWorld).scale(z, z, z);
    const mt = m.material.clone(); mt.roughness = .85; mt.metalness = 0; B[k] = batch(mt, k.length > 2, g);
  }
  kitOK = true; terrDirty = true; for (const [k, f] of feats) { if (f.g) world.remove(f.g); feats.delete(k); } for (const [k, e] of ents) if (e.s[0] === 'o') { e.s = '?'; dirty.add(k); } sync();
});
const THEMES = {
  main: { wall: 0xb8bccc, floor: 0xb4ada4, bg: 0x0b0d13, tiles: 'f' }, mines: { wall: 0x96734f, floor: 0xb09070, bg: 0x100c08, rock: 1, tiles: 'd' }, sokoban: { wall: 0x7ea2dc, floor: 0xc0a890, bg: 0x090d16, tiles: 'w' },
  hell: { wall: 0xb0503c, floor: 0x8a4a3c, bg: 0x160706, tiles: 'd', ember: 1 }, knox: { wall: 0xe0b860, floor: 0xd0b070, bg: 0x120e06, tiles: 'f' }, quest: { wall: 0x8cc09c, floor: 0xa0b49a, bg: 0x08100c, tiles: 'f', moss: 1 },
  astral: { wall: 0xe4e0ff, floor: 0xc8c8ec, bg: 0x12121f, tiles: 'f' }, rogue: { wall: 0x9cb878, floor: 0x90a078, bg: 0x090c07, tiles: 'f' },
};

/* ================= stan świata ================= */
const cells = new Map(), ents = new Map(), feats = new Map(), dirty = new Set();
let vis = '', theme = 'main', terrDirty = false, hx = 40, hy = 10, cur = null, lvl = -1, snapCam = true;
const world = new THREE.Group(), fx = []; scene.add(world);
const key = (x, y) => x + ',' + y, seen = (x, y) => vis[y * W + x] === '1';
const isWall = t => t >= 1 && t <= 11, isEff = t => (t >= 74 && t <= 86) || t >= 96;

function setCell(o) {
  const k = key(o.x, o.y), c = cells.get(k) || { t: -1 }, old = c.t;
  Object.assign(c, { x: o.x, y: o.y, k: o.k, i: o.i, ch: o.ch, c: o.c, f: o.f, n: o.n, eff: null });
  if (o.k === 'c') { if (isEff(o.i)) { c.eff = o; } else { c.t = o.i; c.tn = o.n; } }
  else if (o.k === 'n' || o.k === 'z') c.t = -1;
  else if (o.u > 0) { if (c.t !== o.u) c.tn = ''; c.t = o.u; }
  else if (c.t < 0) c.t = 20;
  if (old !== c.t) terrDirty = true;
  cells.set(k, c); dirty.add(k);
}
function clearMap() { cells.clear(); for (const k of ents.keys()) dirty.add(k); terrDirty = true; vis = ''; }

const O = new THREE.Object3D(), C = new THREE.Color(), torches = [];
const PIECE = { 1: ['wall', 1], 2: ['wall', 0], 3: ['corner', 1], 4: ['corner', 0], 5: ['corner', 2], 6: ['corner', 3], 7: ['cross', 0], 8: ['tee', 2], 9: ['tee', 0], 10: ['tee', 3], 11: ['tee', 1] }; // kafelek zestawu i ćwierćobroty
const tAt = (x, y) => cells.get(key(x, y))?.t ?? -1;
function cutaway(x, y) { // ściana między kamerą a bohaterem
  if (view === 'fpp' || view === 'top' || !playing) return false; const dx = x - hx, dy = y - hy, sx = Math.sin(yawT), sz = Math.cos(yawT), a = dx * sx + dy * sz, l = Math.abs(dx * sz - dy * sx);
  return a > .4 && a < (view === 'tpp' ? 4.5 : 2.3) && l < (view === 'tpp' ? 1.3 : 2.2);
}
function doorSide(c) { // 0 = przejście w ścianie poziomej, 1 = w pionowej, -1 = nie wiadomo
  if (c.t === 14 || c.t === 16) return 0; if (c.t === 13 || c.t === 15) return 1;
  const w = (x, y) => { const t = tAt(x, y); return isWall(t) || (t >= 12 && t <= 16); }, h = w(c.x - 1, c.y) + w(c.x + 1, c.y), v = w(c.x, c.y - 1) + w(c.x, c.y + 1); return h || v ? (h >= v ? 0 : 1) : -1;
}
function buildTerrain() {
  terrDirty = false; const th = THEMES[theme] || THEMES.main;
  scene.background.setHex(th.bg); scene.fog.color.setHex(th.bg); torches.length = 0;
  const n = {}; for (const b in B) n[b] = 0;
  const put = (b, x, y, z, sx, sy, sz, col, f, rot = 0) => { if (n[b] >= W * H) return; O.position.set(x, y, z); O.scale.set(sx, sy, sz); O.rotation.y = rot; O.updateMatrix(); B[b].setMatrixAt(n[b], O.matrix); B[b].setColorAt(n[b]++, C.setHex(col).multiplyScalar(f)); };
  // w FPP ściany są wyższe i jest sufit; w FPP i TPP korytarze biegną w skale
  const fpp = view === 'fpp', top = fpp ? CEIL : 1, open = theme === 'astral'; rocks.clear();
  const floor = (x, y, f, t) => {
    const h = (x * 7919 + y * 104729) % 97, q = (h % 4);
    if (!kitOK) return put('floor', x, -.05, y, 1, .1, 1, th.floor, f);
    const k = th.tiles === 'd' || t === 'd' ? 'd' + q : th.tiles === 'w' ? 'w0' : th.moss && h < 34 ? 'f' + (3 + h % 2) : h < 5 ? 'f1' : h < 10 ? 'f2' : h < 14 ? 'f' + (3 + h % 2) : theme === 'knox' && h < 40 ? 'f5' : 'f0';
    put(k, x, k === 'f5' ? -.14 : -.05, y, 1, 1, 1, t === 'd' && th.tiles !== 'd' ? 0xa08a70 : th.floor, f, q * Math.PI / 2);
  };
  if (!over()) for (const c of cells.values()) if (c.t >= 22 && c.t <= 24) for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) {
    const x = c.x + dx, y = c.y + dy, k = key(x, y); if (x < 0 || x >= W || y < 0 || y >= H || rocks.has(k) || cells.get(k)?.t > 0) continue;
    rocks.add(k); put('rock', x, top / 2 - .05, y, 1.08, (cutaway(x, y) ? .35 : top) + .1 + ((x * 3 + y * 7) % 5) * .004, 1.08, 0x7a6e60, fpp ? .95 : .6);
  }
  for (const c of cells.values()) {
    const { x, y, t } = c; if (t <= 0) continue;
    const j = .94 + ((x * 73 + y * 151) % 13) / 100, f = (seen(x, y) ? 1.12 : .42) * j;
    if (isWall(t)) {
      const low = cutaway(x, y);
      if (th.rock || !kitOK) { const h = (fpp ? CEIL : .85 + ((x * 31 + y * 57) % 9) / 24) * (low ? .35 : 1); put('rock', x, h / 2 - .05, y, 1.04, h + .1, 1.04, th.wall, f, ((x * 5 + y * 3) % 4) * Math.PI / 2); }
      else {
        const [p, q] = PIECE[t], h = (x * 31 + y * 17) % 11, pc = p === 'wall' && h === 3 ? 'crack' : p; put(pc, x, 0, y, 1, low ? .3 : top, 1, th.wall, f, q * Math.PI / 2); floor(x, y, f * .8);
        const s = tAt(x, y + 1); if (t === 2 && !low && s >= 19 && s <= 21 && (x * 3 + y * 5) % 7 === 0) { put('torch', x, .56, y + .12, 1, 1, 1, 0xffffff, f); put('flame', x, .78, y + .32, .11, .17, .11, 0xffffff, 1); torches.push({ x, y: y + .45, t: -1 }); }
      }
      put('ao', x, .012, y, 1.9, 1, 1.9, 0xffffff, 1);
    }
    else if (t === 38 || t === 48) put('water', x, -.16, y, 1, .1, 1, 0x4f9cf0, f);
    else if (t === 40) put('lava', x, -.14, y, 1, .1, 1, 0xff8a40, f);
    else if (t === 41) put('lava', x, .45, y, 1, 1, 1, 0xff8a40, f);
    else if (t === 39) put('ice', x, -.05, y, 1, .1, 1, 0xa8e0f4, f);
    else if (t === 22 || t === 23 || t === 24) kitOK ? floor(x, y, (t === 23 ? 1.35 : 1.05) * f, 'd') : put('path', x, -.05, y, .96, .1, .96, 0x8d8272, (t === 23 ? 1.35 : 1) * f);
    else if (t === 46) put('ice', x, -.4, y, .98, .04, .98, 0x5a7fae, f);
    else { floor(x, y, (t === 20 ? .72 : 1) * f); if (th.ember && (x * 13 + y * 29) % 8 === 0) put('ember', x, .02, y, 1, 1, 1, 0xffffff, seen(x, y) ? .75 : .3, x + y); }
    if (fpp && !isWall(t) && t !== 41 && !open) put('ceil', x, CEIL + .05, y, 1, .1, 1, th.wall, .5 * f);
  }
  for (const b in B) { B[b].count = n[b]; B[b].instanceMatrix.needsUpdate = true; B[b].instanceColor.needsUpdate = true; }
  // elementy lochu
  const fkey = c => c.t + theme + (c.t >= 12 && c.t <= 16 ? doorSide(c) : '');
  for (const [k, f] of feats) { const c = cells.get(k); if (!c || f.k !== fkey(c)) { if (f.g) world.remove(f.g); feats.delete(k); } }
  for (const [k, c] of cells) if (c.t > 11) {
    let e = feats.get(k); if (!e) { const g = makeFeature(c); if (g) { g.position.set(c.x, 0, c.y); world.add(g); } feats.set(k, e = { t: c.t, k: fkey(c), g, x: c.x, y: c.y }); }
    if (e.g && c.t <= 16) { e.g.scale.y = cutaway(c.x, c.y) ? .3 : top; e.g.traverse(o => { if (o.isMesh) o.material = shade(o.userData.base ??= o.material, THEMES[theme].wall, seen(c.x, c.y)); }); }
  }
  drawMini();
}
const shades = new Map(); // przyciemnienie drzwi poza polem widzenia, wspólne materiały
function shade(m, col, lit) { const k = m.uuid + col + lit; if (!shades.has(k)) { const q = m.clone(); q.color.multiply(C.setHex(col)).multiplyScalar(lit ? 1.1 : .42); shades.set(k, q); } return shades.get(k); }
function makeFeature(c) {
  const t = c.t, src = kitOK && A.kitPart(t <= 16 ? 'wall_doorway' : 'stairs');
  if (t <= 16 && src) {
    const side = doorSide(c); if (side < 0 || (THEMES[theme].rock && t === 12)) return null;
    const g = new THREE.Group(), s = src.clone(); s.scale.setScalar(.25); g.add(s); let door = null; s.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (/door$/.test(o.name) && o.name !== 'wall_doorway') door = o; } });
    if (door) { if (t === 12) door.visible = false; else if (t < 15) { door.geometry.computeBoundingBox(); const w = (door.geometry.boundingBox.max.x - door.geometry.boundingBox.min.x) * door.scale.x / 2; door.position.x -= w; door.position.z += w; door.rotation.y = Math.PI / 2; } }
    if (side) s.rotation.y = Math.PI / 2; return g;
  }
  if ((t === 25 || t === 29) && src) { const g = new THREE.Group(), s = src.clone(); s.scale.setScalar(.18); s.position.z = -.36; s.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); g.add(s, new THREE.Mesh(coneG, mat(t === 29 ? 0xffd860 : 0x7fe0ff, { glow: 1.6 }))); return g; }
  return feature(t, theme);
}
const coneG = new THREE.ConeGeometry(.08, .22, 10).translate(0, 1.25, 0);

/* obrys: powiększona, odwrócona bryła o stałej grubości na ekranie */
const outMats = new Map();
function outMat(col) {
  if (outMats.has(col)) return outMats.get(col); const m = new THREE.MeshBasicMaterial({ color: col, side: THREE.BackSide });
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
#ifndef USE_SKINNING
  vec3 transformedNormal = normalMatrix * normal;
#endif
  vec4 oc = projectionMatrix * vec4(normalize(transformedNormal), 0.); gl_Position.xy += normalize(oc.xy + 1e-5) * min(gl_Position.w, 14.) * .0042 * vec2(projectionMatrix[0][0] / projectionMatrix[1][1], 1.);`); };
  outMats.set(col, m); return m;
}
function outline(g, col) {
  const l = []; g.traverseVisible(o => { if (o.isMesh && ![o.material].flat().some(m => m.transparent || m.emissiveIntensity > 1.5)) l.push(o); });
  for (const o of l) { const q = o.isSkinnedMesh ? new THREE.SkinnedMesh(o.geometry, outMat(col)) : new THREE.Mesh(o.geometry, outMat(col)); if (o.isSkinnedMesh) q.bind(o.skeleton, o.bindMatrix); q.position.copy(o.position); q.quaternion.copy(o.quaternion); q.scale.copy(o.scale); q.frustumCulled = false; q.userData.shell = 1; o.parent.add(q); }
}
const stone = mat(0x8d9299, { roughness: .95 });
function model3d(c, w) { // model z paczki; zanim się wczyta, stoi zastępczy
  const spec = c.f & 1 && String.fromCharCode(c.ch) === '@' && A.heroSpec(c.n, c.f & 1 && playing ? inv : null) || (c.ch === 64 && A.heroSpec(c.n)) || A.monsterSpec(c.ch, c.c, c.n); if (!spec) return null;
  const g = A.creature(spec); if (!g) { w.userData.wait = spec.m; return null; }
  const rig = g.userData.rig;
  if (c.k === 's') { g.traverse(o => { if (o.isMesh) o.material = stone; }); delete g.userData.rig; }
  if (c.k === 'b') { const d = rig.act.death; if (d) { rig.mixer.stopAllAction(); d.play(); d.time = d.getClip().duration - .02; rig.mixer.update(0); g.scale.setScalar(.85); } else { g.rotation.z = Math.PI / 2; g.position.set(.3, .14, 0); g.scale.setScalar(.72); } delete g.userData.rig; const h = new THREE.Group(); h.add(g); return h; }
  return g;
}
function build(c) {
  const w = new THREE.Group(); let g = 'mpsb'.includes(c.k) ? model3d(c, w) : c.k === 'o' ? A.itemModel(c.i, c.n, c.c) : null;
  if (g);
  else if (c.k === 'm' || c.k === 'p') g = (String.fromCharCode(c.ch) === '@' && heroModel(c.n)) || monster(c.ch, c.c, c.n);
  else if (c.k === 's') g = statue(c.ch, c.n);
  else if (c.k === 'b') g = corpse(c.ch, c.c, c.n);
  else if (c.k === 'o') g = item(c.i, c.ch, c.c, c.n);
  else if (c.k === 'i' || c.k === 'w') g = unknown(c.k, c.i);
  else if (c.k === 'z') { g = new THREE.Group(); const m = new THREE.Mesh(boxG, mat(0xa04858, { roughness: .3 })); m.position.y = .5; m.scale.set(1.05, 1.2, 1.05); g.add(m); }
  else return null;
  w.add(g); if (c.k === 'm' || c.k === 'p') outline(g, c.f & 1 ? 0xffd070 : c.k === 'p' ? 0x2f9a58 : 0x5a1010);
  const ring = (col, r, op) => { const m = new THREE.Mesh(ringG, mat(col, { glow: 1.1, opacity: op })); m.rotation.x = -Math.PI / 2; m.position.y = .02; m.scale.setScalar(r); w.add(m); };
  if (c.f & 1) ring(0xffc860, 1, .8); else if (c.k === 'p') ring(0x58e08a, .9, .6);
  if (c.k === 'o' && (c.f & 0x80)) { const e = item(6, 0, 3, 'sack'); e.scale.setScalar(.55); e.position.set(.3, 0, -.25); w.add(e); }
  return w;
}
const ringG = new THREE.RingGeometry(.4, .46, 32);
let heroKey = '';
const sig = c => c && c.f & 1 && 'mp'.includes(c.k) ? 'H' + c.n + c.c + heroKey : c && 'mposbiwz'.includes(c.k) ? c.k + c.i + '|' + c.n + '|' + c.c + (c.f & 0x80 ? '+' : '') : '';
A.onLoad(n => { for (const [k, e] of ents) if (e.g.userData.wait === n) { const c = cells.get(k), g = build(c); g.position.copy(e.g.position); g.rotation.copy(e.g.rotation); world.remove(e.g); world.add(e.g = g); } });
function sync(step) {
  if (terrDirty) buildTerrain();
  const gone = [], added = [];
  for (const k of dirty) {
    const c = cells.get(k), e = ents.get(k), s = sig(c);
    if (c?.eff) burst(c.eff);
    if (c?.eff && e) continue;
    if ((e?.s || '') === s) continue;
    if (e) { ents.delete(k); gone.push(e); } if (s) added.push([k, c, s]);
  }
  dirty.clear();
  for (const [k, c, s] of added) {
    let bi = -1, bd = 9;
    gone.forEach((e, i) => { if (e.s !== s && !(s[0] === 'H' && e.s[0] === 'H')) return; if (!'Hmp'.includes(s[0]) && !(step && s[0] === 'o')) return; const d = Math.hypot(e.x - c.x, e.y - c.y); if (d < bd && (d < 3 || s[0] === 'H')) { bd = d; bi = i; } });
    let e;
    if (bi >= 0) {
      e = gone.splice(bi, 1)[0];
      if (e.s !== s) { world.remove(e.g); const p = e.g.position.clone(); e.g = build(c); e.g.position.copy(p); world.add(e.g); }
      if (bd > 3) e.g.position.set(c.x, 0, c.y); else e.rot = Math.atan2(c.x - e.x, c.y - e.y);
      if (s[0] === 'H' && bd <= 3 && autoTurn && !over()) yawT = near(Math.atan2(e.x - c.x, e.y - c.y), yawT);
      Object.assign(e, { s, x: c.x, y: c.y, n: c.n, k: c.k }); if (s[0] === 'o') { e.air = performance.now() + 160; e.rot = Math.atan2(e.x - e.g.position.x, e.y - e.g.position.z); }
    } else {
      e = { s, x: c.x, y: c.y, n: c.n, k: c.k, g: build(c), rot: s[0] === 'm' ? Math.atan2(hx - c.x, hy - c.y) : 'pH'.includes(s[0]) ? .3 : ((c.x * 7 + c.y * 13) % 12) / 2, born: calm ? 0 : performance.now() };
      e.g.position.set(c.x, 0, c.y); e.g.rotation.y = e.rot; world.add(e.g);
      if (step && s[0] === 'o') { e.born = 0; e.air = performance.now() + 160; }
      if (s[0] === 'm' && playing && seen(c.x, c.y)) alertRing(c.x, c.y);
    }
    ents.set(k, e);
  }
  const killed = heard.filter(m => /kill|destroy|dies|slay|slain|dissolve|shatter/.test(m));
  for (const e of gone) {
    if (!'mp'.includes(e.s[0])) { world.remove(e.g); continue; }
    if (calm) { world.remove(e.g); continue; }
    if (killed.some(m => m.includes(e.n)) || (killed.length && gone.length === 1)) { const m = e.g.children[0], d = A.play(m, 'death', .8); strip(e.g); fx.push({ g: e.g, m, t0: performance.now(), d: d ? 1500 : 600, fall: d ? 1 : 2 }); }
    else fx.push({ g: e.g, t0: performance.now(), d: 220, die: 1 });
  }
  S.listen(hx, hy, yawT); S.flush(t => t && nearest(t));
  if (heard.length) fight();
}
function nearest(t) { t = t.toLowerCase(); let r, d = 1e9; for (const e of ents.values()) if ('mp'.includes(e.s[0]) && e.n && t.includes(e.n.toLowerCase())) { const q = Math.hypot(e.x - hx, e.y - hy); if (q < d) { d = q; r = e; } } return r; }
/* walka: silnik nie mówi, kto kogo bije, więc czytamy to z komunikatów */
const heard = [], strip = g => { for (const o of [...g.children].slice(1)) g.remove(o); };
const WORDS = 'hit|miss|kill|destroy|smite|bash|slash|stab|strike|kick|cleave|whack|punch|claw|bite|slay|butt|sting|touch|swing|thrust|lunge|bludgeon|beat|scratch|jab|pummel|pound|maul|gore|lash|whip|attack|pierce|batter';
const RE_YOU = new RegExp(`^You (?:just |barely |almost |viciously |wildly |easily |mercilessly )?(?:${WORDS})\\b`), RE_CAST = /^You (?:cast|zap|chant|break)|^The (?:bugs|missiles?|bolt|spell)/, RE_SHOOT = /^You (?:shoot|fire|throw|hurl|toss)/, RE_THEY = new RegExp(`^(?:The |An? )?(.+?) (?:just |barely |wildly )?(${WORDS})(?:s|es)\\b(.*)`);
const heroEnt = () => { for (const e of ents.values()) if (e.s[0] === 'H') return e; };
const face = (a, b) => { if (a && b && a !== b) a.rot = near(Math.atan2(b.x - a.x, b.y - a.y), a.g.rotation.y); };
function strike(e, clip = 'attack') { if (!e || calm) return; if (!A.play(e.g.children[0], clip, .5) && !A.play(e.g.children[0], 'attack', .5)) e.lunge = performance.now(); }
function wince(e) { if (!e || calm) return; if (!A.play(e.g.children[0], 'hit', .4)) e.shake = performance.now(); spark(e.x, e.y); }
function fight() {
  const h = heroEnt(), mons = [...ents.values()].filter(e => 'mp'.includes(e.s[0])).sort((a, b) => Math.hypot(a.x - hx, a.y - hy) - Math.hypot(b.x - hx, b.y - hy)), who = (t, not) => { t = t.toLowerCase(); return mons.find(e => e !== not && t.includes(e.n.toLowerCase())); };
  heard.splice(0).forEach((m, i) => setTimeout(() => {
    if (RE_SHOOT.test(m)) return strike(h, 'shoot'); if (RE_CAST.test(m)) { S.play('magic', { v: .6 }); return strike(h, 'cast'); }
    if (RE_YOU.test(m)) { const t = who(m); face(h, t); strike(h); const no = /miss/.test(m); if (t && !no) wince(t); S.play(no ? 'miss' : 'hit', { v: .8, ...at(t) }); if (/kill|destroy|slay/.test(m)) S.play('die', { v: .7, wait: .12, ...at(t) }); return; }
    const q = RE_THEY.exec(m); if (!q || /^You/.test(m)) return; const a = who(q[1]) || (/^[A-Z][a-z]+$/.test(q[1]) ? mons.find(e => e.s[0] === 'p') : null); if (!a) return;
    const t = who(q[3], a) || (/^[ !.]|you/i.test(q[3]) || !q[3] ? h : null); S.play(/^miss/.test(q[2]) ? 'miss' : t === h ? 'hurt' : 'hit', { v: t === h ? .9 : .6, ...at(a) }); face(a, t); strike(a); if (t && t !== h && q[2] !== 'miss') wince(t);
  }, i * 110));
}
const at = e => e ? { x: e.x, y: e.y } : {};
function spark(x, y) { for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(sparkG, mat(0xffe0a0, { glow: 3 })); m.position.set(x, .55, y); world.add(m); fx.push({ g: m, t0: performance.now(), d: 260, v: [Math.cos(i * 1.26 + x) * 1.6, 1.2 + (i % 2), Math.sin(i * 1.26 + x) * 1.6] }); } }
function alertRing(x, y) { if (calm) return; const m = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, .04, y); world.add(m); fx.push({ g: m, t0: performance.now(), d: 900, ring: 1 }); }
const sparkG = new THREE.OctahedronGeometry(.045), addMats = new Map();
const addMat = c => { if (!addMats.has(c)) { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false }); m.color.multiplyScalar(1.8); addMats.set(c, m); } return addMats.get(c); };
const flash = new THREE.PointLight(0xffffff, 0, 9, 1.6); scene.add(flash);
function burst(o) { // promienie, wybuchy, tarcze: jasny rdzeń, poświata i błysk światła
  if (o.i >= 96) S.play('boom', { v: .8, x: o.x, y: o.y }); else if (o.i >= 74 && o.i <= 77) S.play('magic', { v: .6, x: o.x, y: o.y });
  const boom = o.i >= 96, c = PAL[o.c & 15], g = new THREE.Group(), core = new THREE.Mesh(boom ? sphG : boxG, mat(boom ? c : 0xffffff, { glow: 3, opacity: boom ? .55 : .95 })), halo = new THREE.Mesh(sphG, addMat(c));
  if (boom) { core.scale.setScalar(.7); halo.scale.setScalar(1.25); } else { const diag = o.i === 76 || o.i === 77; core.scale.set(.07, .07, diag ? 1.45 : 1.05); halo.scale.set(.42, .42, diag ? 1.3 : .95); g.rotation.y = { 75: Math.PI / 2, 76: Math.PI / 4, 77: -Math.PI / 4 }[o.i] ?? 0; if (o.i > 77) { core.scale.setScalar(.25); halo.scale.setScalar(.6); } }
  g.add(core, halo); g.position.set(o.x, .5, o.y); world.add(g); fx.push({ g, t0: performance.now(), d: boom ? 520 : 300, grow: boom ? 1.2 : 0 });
  flash.color.setHex(c); flash.position.set(o.x, .9, o.y); flash.intensity = 7;
}
const sphG = new THREE.SphereGeometry(.6, 14, 10);

/* znacznik kursora */
const mark = new THREE.Mesh(new THREE.RingGeometry(.42, .5, 4, 1, Math.PI / 4), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: .75, depthWrite: false }));
mark.rotation.x = -Math.PI / 2; mark.position.y = .03; mark.visible = false; scene.add(mark);
const pick = mark.clone(); pick.material = mark.material.clone(); pick.material.color.setHex(0xff7a4a); scene.add(pick);

/* ================= kamera i pętla ================= */
const CEIL = 1.4, EYE = .8, Q = Math.PI / 4, HOMES = { iso: { pitch: .82, zoom: 11.5 }, top: { pitch: 1.55, zoom: 17 }, tpp: { pitch: .5, zoom: 3.6 }, fpp: { pitch: -.16, zoom: 72 } };
const LIM = { iso: [.35, 1.5, 5, 34], top: [1.55, 1.55, 6, 75], tpp: [.12, 1.3, 2, 8], fpp: [-1.2, 1.1, 45, 95] }; // zakres pochylenia i zbliżenia (w FPP: kąt widzenia)
const cams = structuredClone(HOMES), yaws = { iso: 0, walk: 0 }, rocks = new Set();
const over = () => view === 'iso' || view === 'top'; // kamera nad lochem, a nie przy bohaterze
let mode = 'iso', view = 'iso', yaw = 0, yawT = 0, autoTurn = true, trans = null, standY = 0;
try { const m = localStorage.getItem('nh3d-view'); if (HOMES[m]) mode = m; } catch {}
const near = (a, ref) => a + Math.round((ref - a) / (2 * Math.PI)) * 2 * Math.PI, slot = v => v === 'iso' || v === 'top' ? 'iso' : 'walk';
const tgt = new THREE.Vector3(40, 0, 10), look = new THREE.Vector3();
function setView(v) { // faktyczny widok; wybieranie pola na mapie chwilowo wraca do izometrii
  yaws[slot(view)] = yawT; view = v; yaw = yawT = yaws[slot(v)];
  trans = calm || !playing ? null : { t0: performance.now(), p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov };
  terrDirty = true; buildTerrain();
}
function setMode(m) {
  mode = m; try { localStorage.setItem('nh3d-view', m); } catch {}
  for (const b of $('views').querySelectorAll('button[data-v]')) b.setAttribute('aria-pressed', b.dataset.v === m);
  document.documentElement.classList.toggle('walk', m === 'tpp' || m === 'fpp');
}
function placeCamera(gx, gz, dt, now) {
  const c = cams[view], cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), sx = Math.sin(yaw), sz = Math.cos(yaw);
  if (snapCam) { tgt.set(gx, 0, gz); snapCam = false; } else { const q = 1 - Math.exp(-dt * (over() ? 5 : 14)); tgt.x += (gx - tgt.x) * q; tgt.z += (gz - tgt.z) * q; }
  standY += (Math.min(.2, STAND[cells.get(key(hx, hy))?.t] || 0) - standY) * Math.min(1, dt * 8);
  let fov = 42; const tall = Math.max(1, Math.min(1.9, .95 / camera.aspect)); // ekran w pionie: szerszy kadr
  if (view === 'fpp') { const y = EYE + standY; fov = Math.min(100, c.zoom * Math.min(1.25, tall)); camera.position.set(tgt.x, y, tgt.z); look.set(tgt.x - sx * cp, y + sp, tgt.z - sz * cp); }
  else {
    let d = c.zoom * (view === 'tpp' ? 1 : tall); const base = view === 'tpp' ? .75 + standY : .3; if (view === 'tpp') fov = 55 * Math.min(1.4, tall);
    if (view === 'tpp') for (let q = .5; q < d; q += .1) { const y = base + sp * q; if (y < 1.12 && solid(Math.round(tgt.x + sx * cp * q), Math.round(tgt.z + sz * cp * q))) { d = Math.max(.6, q - .25); break; } }
    camera.position.set(tgt.x + sx * cp * d, (view === 'tpp' ? base : 0) + sp * d, tgt.z + sz * cp * d); look.set(tgt.x, base, tgt.z);
    if (view === 'tpp') look.set(tgt.x - sx * .8, base, tgt.z - sz * .8);
  }
  camera.lookAt(look);
  if (trans) { let q = (now - trans.t0) / 550; if (q >= 1) trans = null; else { q = 1 - (1 - q) ** 3; camera.position.lerpVectors(trans.p, camera.position.clone(), q); camera.quaternion.slerpQuaternions(trans.q, camera.quaternion.clone(), q); fov = trans.fov + (fov - trans.fov) * q; } }
  if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
const solid = (x, y) => { const k = key(x, y), t = cells.get(k)?.t; return rocks.has(k) || isWall(t) || t === 15 || t === 16; };
const STAND = { 25: .5, 29: .5, 33: .5, 35: .32, 42: .11, 43: .11 }; // na czym się stoi
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  // cisza i bateria: pełna szybkość tylko w ruchu, potem 30 i 20 kl./s, a gdy okno nie jest aktywne, ok. 8
  const rest = now - active, idle = !document.hasFocus() || !playing || (rest > 2500 && !trans && !fx.length);
  if (now - last < (!document.hasFocus() ? 115 : !idle ? (lite ? 15 : 11) : lite || rest > 15000 ? 45 : 30)) return;
  if (++tick % (idle || lite ? 3 : 1) === 0) renderer.shadowMap.needsUpdate = true;
  const dt = Math.min(.1, (now - last) / 1000); last = now; const t = now / 1000, k = 1 - Math.exp(-dt * 13);
  let hp = null;
  for (const e of ents.values()) {
    const g = e.g, m0 = g.children[0], p = g.position, dx = e.x - p.x, dz = e.y - p.z, d = Math.hypot(dx, dz);
    if (d > .002) { p.x += dx * k; p.z += dz * k; p.y = calm || m0.userData.rig ? 0 : Math.abs(Math.sin(d * Math.PI)) * .1; } else p.set(e.x, STAND[cells.get(key(e.x, e.y))?.t] || 0, e.y);
    let r = (e.rot - g.rotation.y) % (2 * Math.PI); if (r > Math.PI) r -= 2 * Math.PI; if (r < -Math.PI) r += 2 * Math.PI; g.rotation.y += r * k;
    if (e.air > now) p.y = .5;
    const m = m0, u = m.userData; if (u.rig && (Math.hypot(e.x - tgt.x, e.y - tgt.z) < 24)) A.animate(m, calm && !u.rig.one ? 0 : dt, d > .06, now);
    if (e.lunge) { const q = (now - e.lunge) / 260; m.position.z = q < 1 ? Math.sin(q * Math.PI) * .32 : 0; if (q >= 1) e.lunge = 0; }
    if (e.shake) { const q = (now - e.shake) / 260; m.position.x = q < 1 ? Math.sin(q * 25) * .06 * (1 - q) : 0; if (q >= 1) e.shake = 0; }
    if (!calm) { if (u.bob) m.position.y = Math.sin(t * 2.4 + e.x) * .07; if (u.spin) m.rotation.y += dt * u.spin; }
    if (e.born) { const q = Math.min(1, (now - e.born) / 200); g.scale.setScalar(.3 + .7 * q); if (q === 1) e.born = 0; }
    if (e.s[0] === 'H') { hp = p; g.visible = view !== 'fpp' || !!trans; if (view === 'tpp') e.rot = yawT + Math.PI; }
  }
  if (!calm) for (const f of feats.values()) if (f.g?.userData.spin) f.g.rotation.y += dt * f.g.userData.spin;
  for (let i = fx.length; i--;) { const f = fx[i], q = (now - f.t0) / f.d; if (q >= 1) { world.remove(f.g); fx.splice(i, 1); } else if (f.die) f.g.scale.setScalar(1 - q); else if (f.fall) { if (f.fall === 1) { A.animate(f.m, dt, false, now); f.g.position.y = q > .65 ? -(q - .65) : 0; } else { f.m.rotation.z = Math.min(1, q * 2) * Math.PI / 2; f.g.position.y = -Math.max(0, q - .6); } }
    else if (f.v) { f.g.position.x += f.v[0] * dt; f.g.position.y += (f.v[1] - q * 5) * dt; f.g.position.z += f.v[2] * dt; } else if (f.ring) { f.g.scale.setScalar(1 + (1 - (1 - q) ** 2) * 1.3); f.g.material.opacity = 1 - q; } else f.g.scale.multiplyScalar(1 + dt * (f.grow ? f.grow : -2.2)); }
  flash.intensity *= Math.exp(-dt * 9);
  const lookFar = cur && req?.kind === 'key' && !req.cmd && !queue.length;
  const want = !playing ? 'iso' : lookFar ? (mode === 'top' ? 'top' : 'iso') : req || view === mode ? mode : view; if (want !== view) setView(want);
  const gx = lookFar ? cur.x : hp ? hp.x : hx, gz = lookFar ? cur.y : hp ? hp.z : hy, fpp = view === 'fpp';
  if (!playing) yaw = yawT = calm ? 0 : Math.sin(t * .1) * .5; else yaw += (yawT - yaw) * (calm ? 1 : 1 - Math.exp(-dt * 16));
  placeCamera(gx, gz, dt, now);
  const here = feats.get(key(hx, hy)); for (const f of feats.values()) if (f.g) f.g.visible = !(fpp && f === here && !(f.t >= 12 && f.t <= 16)); // nie zasłaniaj oczu tym, na czym stoisz
  scene.fog.near = fpp ? 5 : view === 'tpp' ? 9 : view === 'top' ? 90 : 18; scene.fog.far = fpp ? 24 : view === 'tpp' ? 30 : view === 'top' ? 140 : 46;
  const bx = hp ? hp.x : hx, bz = hp ? hp.z : hy;
  if (fpp) torch.position.set(bx + Math.cos(yaw) * .22, 1.12, bz - Math.sin(yaw) * .22); else torch.position.set(bx + .25, 2.5, bz + .45);
  torch.intensity = (fpp ? 3.4 : 9) * (calm ? 1 : 1 + Math.sin(t * 9) * .04 + Math.sin(t * 23) * .03);
  drawCompass();
  if (!calm) { T.liquid.offset.set(t * .03, Math.sin(t * .4) * .1); }
  mark.visible = !!lookFar; if (cur) { mark.position.x = cur.x; mark.position.z = cur.y; }
  B.flame.material.color.setRGB(2.6, 1.5 + (calm ? 0 : Math.sin(t * 17) * .15), .45); drawLabels(); if (idle) since = 0; else tune(now);
  composer.render(dt);
}

/* podpisy nad potworami (F3) */
let labels = true; try { labels = localStorage.getItem('nh3d-labels') !== '0'; } catch {}
const pool = Array.from({ length: 10 }, () => { const b = el('b', { hidden: true }); $('labels').append(b); return b; }), lv = new THREE.Vector3();
function drawLabels() {
  const top = view === 'top', l = labels && playing && !(top && cams.top.zoom > 30) && $('modal').className !== 'x' ? [...ents.values()].filter(e => e.s[0] === 'm' && e.g.visible && Math.hypot(e.x - hx, e.y - hy) < 13).sort((a, b) => Math.hypot(a.x - hx, a.y - hy) - Math.hypot(b.x - hx, b.y - hy)).slice(0, pool.length) : [];
  pool.forEach((b, i) => { const e = l[i]; if (!e) { b.hidden = true; return; } const p = e.g.position; e.top ??= 0; if (e.topOf !== e.g) { e.topOf = e.g; e.top = (e.g.children[0].userData.top || Math.min(1.5, Math.max(.4, new THREE.Box3().setFromObject(e.g.children[0]).max.y - p.y))) + .1; } (top ? lv.set(p.x - Math.sin(yaw) * .5, .3, p.z - Math.cos(yaw) * .5) : lv.set(p.x, p.y + e.top, p.z)).project(camera); b.hidden = lv.z > 1 || Math.abs(lv.x) > 1 || Math.abs(lv.y) > 1; if (b.hidden) return; if (b.textContent !== e.n) b.textContent = e.n; b.style.transform = `translate(${((lv.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - lv.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%,-100%)`; });
}
/* dopasowanie jakości do karty graficznej */
let slow = 0, level = 0, frames = 0, since = 0;
function tune(now) {
  frames++; if (!since || document.hidden) { since = now; frames = 0; return; } if (now - since < 2000) return; const fps = frames * 1000 / (now - since); since = now; frames = 0;
  slow = fps < 26 ? slow + 1 : 0; if (slow < 2 || level > 2) return; slow = 0; level++;
  if (level === 1) { renderer.setPixelRatio(1); resize(); } else if (level === 2) { torch.shadow.mapSize.set(256, 256); torch.shadow.map?.dispose(); torch.shadow.map = null; bloom.enabled = false; } else torch.castShadow = false;
}

const GLOW = { 40: 0xff6a20, 41: 0xff6a20, 37: 0x60b8ff, 33: 0xffc870, 25: 0x7fe0ff, 26: 0xffa050, 29: 0x7fe0ff, 30: 0xffa050, 63: 0xb060ff, 65: 0xff70e0 };
function placeGlow() {
  const l = []; for (const c of cells.values()) if (GLOW[c.t]) l.push([Math.hypot(c.x - hx, c.y - hy), c]);
  for (const c of torches) l.push([Math.hypot(c.x - hx, c.y - hy) + 1, c]);
  l.sort((a, b) => a[0] - b[0]); const used = [];
  for (const [, c] of l) { if (used.length === glowers.length) break; if (c.x === hx && c.y === hy) continue; if (!used.some(u => Math.hypot(u.x - c.x, u.y - c.y) < 2.5)) used.push(c); }
  glowers.forEach((g, i) => { const c = used[i]; g.intensity = c ? 2.6 : 0; if (c) { g.color.setHex(GLOW[c.t] || 0xffa050); g.position.set(c.x, c.t < 0 ? .85 : 1.1, c.y); } });
}

/* kompas i opis pola pod nogami */
const SIDES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const UNDER = { 25: 'stairs up', 26: 'stairs down', 27: 'ladder up', 28: 'ladder down', 29: 'branch stairs up', 30: 'branch stairs down', 31: 'branch ladder up', 32: 'branch ladder down', 33: 'altar', 34: 'grave', 35: 'throne', 36: 'sink', 37: 'fountain' };
let compassOld = '';
function drawCompass() {
  const i = ((-Math.round(yawT / Q)) % 8 + 8) % 8, u = over() ? '' : UNDER[cells.get(key(hx, hy))?.t] || '', s = `Facing: ${SIDES[i]}${u ? ' · standing on: ' + u : ''}`;
  if (s !== compassOld) $('compass').textContent = compassOld = s;
}

/* minimapa */
const mc = $('mini').getContext('2d');
function drawMini() {
  mc.clearRect(0, 0, 320, 84);
  for (const c of cells.values()) {
    if (c.t <= 0 && c.k !== 'z') continue; const t = c.t;
    mc.fillStyle = isWall(t) ? '#7d8494' : t >= 13 && t <= 16 ? '#b07a42' : (t >= 25 && t <= 32) ? '#7fe0ff' : t === 38 || t === 48 ? '#3568b8' : t === 40 ? '#e0602a' : t >= 33 && t <= 37 ? '#e8b75a' : seen(c.x, c.y) ? '#4a4c58' : '#2b2d38';
    mc.fillRect(c.x * 4, c.y * 4, 4, 4);
    if (c.k === 'm' && !(c.f & 1)) { mc.fillStyle = '#ff5a4a'; mc.fillRect(c.x * 4, c.y * 4, 4, 4); } else if (c.k === 'p') { mc.fillStyle = '#58e08a'; mc.fillRect(c.x * 4, c.y * 4, 4, 4); } else if (c.k === 'o') { mc.fillStyle = '#d8b860'; mc.fillRect(c.x * 4 + 1, c.y * 4 + 1, 2, 2); }
  }
  mc.fillStyle = '#fff'; mc.fillRect(hx * 4 - 1, hy * 4 - 1, 6, 6);
  if (!over()) { mc.strokeStyle = '#ffe9a8'; mc.lineWidth = 2; mc.beginPath(); mc.moveTo(hx * 4 + 2, hy * 4 + 2); mc.lineTo(hx * 4 + 2 - Math.sin(yawT) * 13, hy * 4 + 2 - Math.cos(yawT) * 13); mc.stroke(); }
}

/* ================= protokół ================= */
let req = null, playing = false, ext = [], inv = [], hpOld = null; const queue = [];
function reply(p) { if (!req) return; if (req.kind === 'yn') S.answer(req.q, p); const id = req.id; req = null; closeModal(); fetch('/reply', { method: 'POST', body: id + ' ' + p }); }
function push(...a) { queue.push(...a); pump(); }
function pump() {
  if (!req || !queue.length) return;
  if (req.kind === 'key') { const q = queue.shift(); reply(typeof q === 'number' ? 'k' + q : q); }
  else if ((req.kind === 'yn' || (req.kind === 'menu' && req.how)) && typeof queue[0] === 'number') modalKey(String.fromCharCode(queue.shift()));
  else if (req.kind === 'menu' && req.how === 0); // jednorazowa podpowiedź silnika: reszta akcji poczeka, aż się ją zamknie
  else queue.length = 0;
}
const es = new EventSource('/events');
es.onmessage = ev => {
  const o = JSON.parse(ev.data);
  switch (o.t) {
    case 'hello': resetAll(); setPlaying(o.running); break;
    case 'init': ext = o.ext; if (!playing) { resetAll(); setPlaying(true); } break;
    case 'g': setCell(o); break;
    case 'clear': clearMap(); break;
    case 'vis': vis = o.v; terrDirty = true; break;
    case 'hero': walk(o); if (hx !== o.x || hy !== o.y) terrDirty = true; if (o.lvl !== lvl) { lvl = o.lvl; snapCam = true; } hx = o.x; hy = o.y; if (theme !== o.theme) { theme = o.theme; terrDirty = true; } break;
    case 'cur': cur = o; break;
    case 'st': status(o); break;
    case 'inv': { inv = o.i; drawInv(); const e = heroEnt(), hk = e ? A.heroSpec(e.n, inv)?.key || '' : ''; if (hk !== heroKey) { heroKey = hk; dirty.add(key(hx, hy)); } break; }
    case 'msg': case 'raw': msg(o.s, o.a & 16); if (o.t === 'msg') { heard.push(o.s); S.message(o.s); } if (heard.length > 12) heard.shift(); break;
    case 'snd': S.engine(o.s, o.v); break;
    case 'notes': S.notes(o.i, o.s, o.v); break;
    case 'ach': if (o.a) { if (!o.v) S.play('achieve', { v: .8, ui: 1 }); } else if (o.w === 4) S.play('levelup', { ui: 1 }); else if (o.w === 5) S.play('leveldown', { ui: 1 }); break;
    case 'bell': S.play('bell', { v: .5, ui: 1 }); break;
    case 'prevmsg': $('log').classList.toggle('open'); $('log').scrollTop = 1e6; break;
    case 'delay': sync(true); break;
    case 'req': active = performance.now(); sync(); placeGlow(); drawMini(); context(); ambience(); req = o; openReq(); pump(); break;
    case 'end': req = null; queue.length = 0; sync(); endScreen(o.why); break;
  }
};
es.onerror = () => { if (es.readyState !== 1 && playing) msg('Connection to the server lost, retrying…', 1); };
function resetAll() { lvl = -1; clearMap(); sync(); $('log').textContent = ''; inv = []; drawInv(); req = null; hpOld = null; queue.length = 0; closeModal(); snapCam = true; }
let stepAt = 0;
function walk(o) { // kroki: silnik ich nie zgłasza
  if (hpOld === null || lvl < 0) return; const now = performance.now();
  if (o.lvl !== lvl) { for (let i = 0; i < 4; i++) S.play('step', { v: .4, wait: i * .16 }); stepAt = now + 500; return; }
  const d = Math.hypot(o.x - hx, o.y - hy); if (!d || now - stepAt < 120) return; stepAt = now; S.play('step', { v: .22 }); if (d > 2.9) S.play('step', { v: .18, wait: .17 });
}
let low = false;
function ambience() { // co słychać w pobliżu bohatera
  if (!playing) return S.setAmbience({}); S.listen(hx, hy, yawT);
  let f = 99, w = 99, l = 99; const d = c => Math.hypot(c.x - hx, c.y - hy);
  for (const c of torches) f = Math.min(f, d(c)); for (const c of cells.values()) { if (c.t === 40) l = Math.min(l, d(c)); else if (c.t === 37 || c.t === 38 || c.t === 48) w = Math.min(w, d(c)); }
  const v = (d, m) => d > 9 ? 0 : m / (1 + d * d / 9), hell = theme === 'hell';
  S.setAmbience({ cave: .55, rate: hell ? .7 : theme === 'astral' ? 1.25 : theme === 'mines' ? .88 : 1, fire: v(f, .8), water: v(w, .7), lava: v(l, .8), heart: low ? .7 : 0 });
}
function setPlaying(p) { playing = p; if (!p) S.setAmbience({}); $('hud').hidden = !p; $('start').hidden = p; if (p) { yaw = yawT = yaws.iso = yaws.walk = 0; $('gl').focus(); } else { showcase(); loadSaves(); } }

/* ================= HUD ================= */
let fresh = [];
function msg(s, urgent) { if (!s?.trim()) return; const p = el('p', { textContent: s, className: 'new' + (urgent ? ' urgent' : '') }); const l = $('log'); l.append(p); fresh.push(p); while (l.children.length > 200) l.firstChild.remove(); l.scrollTop = 1e6; }
function status({ v, cond }) {
  const hp = +v[18], mx = +v[19], pw = +v[11], pm = +v[12], pct = mx ? Math.max(0, hp / mx) : 0;
  $('s-title').textContent = v[0].trim(); $('s-level').textContent = v[20].trim();
  $('s-hp').textContent = `Health ${hp} / ${mx}`; $('b-hp').style.width = pct * 100 + '%'; $('b-hp').parentNode.classList.toggle('mid', pct > .33 && pct < .67);
  $('s-pw').textContent = `Power ${pw} / ${pm}`; $('b-pw').style.width = (pm ? pw / pm * 100 : 0) + '%';
  $('s-attr').replaceChildren(...['St', 'Dx', 'Co', 'In', 'Wi', 'Ch'].map((n, i) => el('span', {}, el('small', { textContent: n }), v[i + 1])));
  const more = [['AC', v[14]], ['Lvl', v[13] + (v[21] ? '/' + v[21].replace(/^\//, '') : '')], ['Gold', v[10].replace(/^.*:/, '')], ['Turn', v[16]], ['', v[7]]].filter(a => a[1]);
  $('s-more').replaceChildren(...more.map(([a, b]) => el('span', {}, a ? a + ' ' : '', el('b', { textContent: b }))));
  $('s-cond').replaceChildren(...[v[17], v[9], ...cond].filter(s => s?.trim()).map(s => el('span', { textContent: s.trim() })));
  low = hp > 0 && mx > 0 && (hp < 6 || hp < mx / 7); S.setDeaf(cond.some(c => /^Deaf/.test(c)));
  if (hpOld !== null && hp !== hpOld && v[19]) {
    const d = hp - hpOld;
    if (d < 0 && !calm) $('hurt').animate([{ opacity: Math.min(.9, .25 - d / mx * 2) }, { opacity: 0 }], 500);
    if (Math.abs(d) > 1 || d < 0) float((d > 0 ? '+' : '') + d, d < 0 ? '#ff6a5c' : '#6be38a');
  }
  hpOld = v[19] ? hp : null;
}
function float(s, col) { const p = view === 'fpp' ? { x: 0, y: -.1 } : new THREE.Vector3(hx, 1.4, hy).project(camera), b = el('b', { textContent: s }); b.style.cssText = `left:${(p.x + 1) / 2 * innerWidth - 10}px;top:${(1 - p.y) / 2 * innerHeight - 20}px;color:${col}`; $('floats').append(b); setTimeout(() => b.remove(), 1100); }
function drawInv() { $('inv-l').replaceChildren(...inv.map(i => el('button', { className: 'it' + (i.w ? ' w' : ''), title: 'Show available actions', onclick: () => { if (req?.kind === 'key') push(105, i.l.charCodeAt(0)); else if (req) modalKey(i.l); } }, el('kbd', { textContent: i.l }), i.n))); }
$('inv-t').onclick = () => { const m = $('inv').classList.toggle('min'); $('inv-t').textContent = m ? '+' : '–'; };
const ACTS = [['s', 'Wait'], [',', 'Pick up'], ['o', 'Open'], ['e', 'Eat'], ['q', 'Quaff'], ['r', 'Read'], ['w', 'Wield'], ['W', 'Wear'], ['f', 'Fire'], ['Z', 'Cast'], ['>', 'Down'], ['<', 'Up'], ['_', 'Travel'], ['#', 'Commands'], ['S', 'Save'], ['F1', 'Help']];
$('acts').append(...ACTS.map(([k, n]) => el('button', { onclick: e => { e.currentTarget.blur(); k === 'F1' ? help() : req?.kind === 'key' && push(k.charCodeAt(0)); } }, el('kbd', { textContent: k }), n)));

/* ================= okna dialogowe ================= */
let menu = null, helpOpen = false;
function closeModal() { $('modal').hidden = true; $('modal').className = ''; $('box').replaceChildren(); menu = null; helpOpen = false; }
function open(low, ...kids) { $('modal').hidden = false; $('modal').className = low ? 'low' : ''; $('box').replaceChildren(...kids); }
const btn = (t, f, pri) => el('button', { textContent: phone() ? t.replace(/ \((Esc|Enter)\)$/, '') : t, onclick: f, className: pri ? 'pri' : '', type: 'button' });
function openReq() {
  if (req.kind === 'key') { closeModal(); if (req.cmd && !queue.length) tapGo = false; return; }
  if (req.kind === 'more') return open(1, el('div', { className: 'btns' }, btn('Continue (Enter)', () => reply('t'), 1)));
  if (req.kind === 'text') return open(0, el('pre', { textContent: req.lines.join('\n') }), el('div', { className: 'btns' }, btn('Continue (Enter)', () => reply('t'), 1)));
  if (req.kind === 'line') {
    const i = el('input', { autocomplete: 'off', maxLength: 200 });
    i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') reply('t' + i.value.replace(/[^\x20-\x7e]/g, '')); else if (e.key === 'Escape') reply('x'); };
    open(1, el('h3', { textContent: req.q }), i, el('div', { className: 'btns' }, btn('Confirm', () => reply('t' + i.value.replace(/[^\x20-\x7e]/g, '')), 1), btn('Cancel', () => reply('x')))); i.focus(); return;
  }
  if (req.kind === 'ext') return openExt();
  if (req.kind === 'menu') {
    const opts = req.items.filter(i => i.sel); // jedyna możliwość po kliknięciu pola: po prostu idź
    if (req.how === 1 && opts.length === 1 && opts[0].s === 'Travel here') return reply(`m${req.items.indexOf(opts[0])}:-1`);
    const go = tapGo && opts.find(i => i.s === 'Travel here'); tapGo = false; if (go) return reply(`m${req.items.indexOf(go)}:-1`); // stuknięcie pustego pola = idź
    return openMenu();
  }
  if (req.kind === 'yn') return openYn();
}
function openYn() {
  const h = el('h3', { textContent: req.q }), names = { y: 'Yes', n: 'No', q: 'Quit', a: 'All', '#': 'Count…' };
  const send = c => c === '#' ? askCount() : reply(String(c.charCodeAt(0)));
  if (/direction/i.test(req.q)) {
    const pad = el('div', { className: 'pad' }, ...[...'ykuh.lbjn'].map((c, i) => btn('↖↑↗←•→↙↓↘'[i], () => reply(String(c.charCodeAt(0))))));
    return open(1, h, pad, el('div', { className: 'btns' }, btn('Up <', () => send('<')), btn('Down >', () => send('>')), btn('Cancel', () => reply('27'))));
  }
  if (req.r) {
    const r = req.r.split('\x1b')[0];
    return open(1, h, el('div', { className: 'btns' }, ...[...r].map(c => btn(names[c] ? `${names[c]} (${c})` : c, () => send(c), c === req.d))));
  }
  const m = /\[([^\]]*)\]/.exec(req.q), lets = new Set(); // "What do you want to eat? [ad-f or ?*]"
  if (m) { const s = m[1].split(' or ')[0]; for (let i = 0; i < s.length; i++) if (s[i + 1] === '-' && s[i + 2]) { for (let c = s.charCodeAt(i); c <= s.charCodeAt(i + 2); c++) lets.add(String.fromCharCode(c)); i += 2; } else lets.add(s[i]); }
  const its = inv.filter(i => lets.has(i.l)).map(i => el('button', { className: 'it', onclick: () => send(i.l) }, el('kbd', { textContent: i.l }), i.n));
  const b = el('div', { className: 'btns' });
  if (lets.has('-')) b.append(btn('Nothing / hands (-)', () => send('-')));
  if (m && m[1].includes('*')) b.append(btn('Show all (*)', () => send('*')));
  b.append(btn('Cancel (Esc)', () => reply('27')));
  open(1, h, ...(its.length ? [el('div', { className: 'items' }, ...its)] : []), b);
}
function askCount() { const n = prompt('How many?'); if (n && /^\d+$/.test(n)) reply('35 ' + n); }
function openMenu() {
  const auto = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'], used = new Set(req.items.map(i => i.ch)); const free = auto.filter(c => !used.has(c));
  menu = { how: req.how, sel: new Map(), rows: [], cur: -1, count: '' };
  const list = el('div', { className: 'items' });
  req.items.forEach((it, idx) => {
    if (!it.sel || req.how === 0) { list.append(el(it.a ? 'h4' : 'p', { textContent: it.s || ' ' })); return; }
    const ch = it.ch || free.shift() || '', r = { idx, ch, g: it.g, s: it.s };
    r.e = el('button', { className: 'it', type: 'button', onclick: () => choose(r) }, el('kbd', { textContent: ch }), it.s);
    if (it.on) menu.sel.set(idx, -1); menu.rows.push(r); list.append(r.e);
  });
  open(0, ...(req.prompt ? [el('h3', { textContent: req.prompt })] : []), list, el('div', { className: 'btns' }, ...(req.how === 1 ? [] : [btn(req.how ? 'Confirm (Enter)' : 'Continue (Enter)', confirm, 1)]), ...(req.how === 2 ? [btn('Select all (,)', () => modalKey(','))] : []), ...(req.how ? [btn('Cancel (Esc)', () => reply('x'))] : [])));
  paint();
}
function paint() { for (const r of menu.rows) { r.e.classList.toggle('on', menu.sel.has(r.idx)); r.e.classList.toggle('cur', menu.rows[menu.cur] === r); } }
function choose(r) {
  const n = menu.count ? +menu.count : -1; menu.count = '';
  if (menu.how === 1) { reply(`m${r.idx}:${n}`); return; }
  if (menu.sel.has(r.idx) && n < 0) menu.sel.delete(r.idx); else menu.sel.set(r.idx, n); paint();
}
const confirm = () => reply('m' + [...menu.sel].map(([i, n]) => i + ':' + n).join(' '));
function openExt() {
  if (extNext) { const n = extNext; extNext = ''; return reply('t' + n); }
  const i = el('input', { placeholder: 'e.g. pray, loot, chat', autocomplete: 'off' }), list = el('div', { className: 'items' }); let hit = [];
  const draw = () => { const q = i.value.toLowerCase(); hit = ext.filter(([n, d]) => n.length > 1 && (n.startsWith(q) || (q.length > 2 && d.toLowerCase().includes(q)))).sort((a, b) => b[0].startsWith(q) - a[0].startsWith(q)); list.replaceChildren(...hit.map(([n, d], k) => el('button', { className: 'it' + (k ? '' : ' cur'), type: 'button', onclick: () => reply('t' + n) }, el('kbd', { textContent: '#' + n }), d))); };
  i.oninput = draw; i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') reply(hit[0] ? 't' + (hit.find(h => h[0] === i.value.toLowerCase()) || hit[0])[0] : 'x'); else if (e.key === 'Escape') reply('x'); };
  open(0, el('h3', { textContent: 'Command' }), i, list, ...(phone() ? [el('div', { className: 'btns' }, btn('Cancel', () => reply('x')))] : [])); draw(); if (!phone()) i.focus();
}
const TOUCH_HELP = `Walk            the arrow pad; hold an arrow to run
Attack          walk into an enemy or tap it
Travel          tap a square, or tap the minimap twice
Look at square  touch and hold it
Turn the view   drag with one finger
Zoom            pinch with two fingers
Views           Iso, Top, TPP and FPP buttons
Items           tap an item to see what you can do with it
Character       tap the health bar for details
Everything else More

In TPP and FPP the left and right arrows turn you in place, which takes no time.`;
function help() {
  if (phone()) { open(0, el('h3', { textContent: 'Controls' }), el('pre', { textContent: TOUCH_HELP }), el('div', { className: 'btns' }, btn('Close', closeHelp, 1), el('a', { href: 'about.html', className: 'about', textContent: 'About & credits' }))); helpOpen = true; return; }
  open(0, el('h3', { textContent: 'Controls' }), el('pre', { textContent: `Move            arrow keys, number pad or h j k l y u b n
Run             Shift + direction
Attack          walk into an enemy
Travel          left-click a square or the minimap
Look at square  right-click
View            F2 cycles: isometric, top-down, third person (TPP), first person (FPP)
Labels          F3 shows or hides monster names
Rotate camera   drag with the mouse; Home resets the view
Zoom            mouse wheel
In TPP and FPP  ← → turn, ↑ forward, ↓ back, Shift+← → sidestep

i inventory     , pick up       d drop         e eat        q quaff
w wield weapon  W wear armor    T take off     P put on     a apply
f fire          t throw         z zap wand     Z cast       r read
o open          c close         s search       _ travel     ; what is it?
< > stairs      # commands      Ctrl+P log     S save       Ctrl+D kick

Arrow keys follow the camera. The letters hjkl always count from north.` }), el('div', { className: 'btns' }, btn('Close (Esc)', closeHelp, 1), el('a', { href: 'about.html', className: 'about', textContent: 'About & credits' }))); helpOpen = true;
}
function closeHelp() { closeModal(); if (req) openReq(); }
function modalKey(k) {
  if (!req) return; const kd = req.kind;
  if (kd === 'text' || kd === 'more') { if (['Enter', ' ', 'Escape'].includes(k)) reply('t'); return; }
  if (kd === 'yn') {
    if (k === 'Escape') return reply('27'); if (k === 'Enter' || k === ' ') { if (req.r && req.d) reply(String(req.d.charCodeAt(0))); return; }
    if (k.length !== 1) return; if (req.r && !req.r.includes(k)) return; return k === '#' && req.r ? askCount() : reply(String(k.charCodeAt(0)));
  }
  if (kd === 'menu') {
    if (k === 'Escape') return reply('x'); if (k === 'Enter' || k === ' ') { if (menu.how === 1 && menu.cur >= 0) return choose(menu.rows[menu.cur]); return confirm(); }
    if (k === 'ArrowDown' || k === 'ArrowUp') { const n = menu.rows.length; if (n) { menu.cur = (menu.cur + (k === 'ArrowDown' ? 1 : n - (menu.cur < 0 ? 0 : 1))) % n; paint(); menu.rows[menu.cur].e.scrollIntoView({ block: 'nearest' }); } return; }
    if (k.length !== 1) return;
    const r = menu.rows.find(r => r.ch === k); if (r) return choose(r);
    if (/\d/.test(k)) { menu.count += k; return; }
    const g = menu.rows.filter(r => r.g === k); if (g.length) { if (menu.how === 1) choose(g[0]); else g.forEach(choose); return; }
    if (menu.how === 2 && (k === ',' || k === '.')) { menu.rows.forEach(r => menu.sel.set(r.idx, -1)); paint(); } else if (menu.how === 2 && k === '-') { menu.sel.clear(); paint(); }
  }
}

/* ================= wejście ================= */
let extNext = '', tapGo = false; const awake = e => { active = performance.now(); if (e.target !== $('mini')) $('side').classList.remove('big'); }; for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, awake, { capture: true, passive: true }); addEventListener('pointermove', e => { if (e.buttons) active = performance.now(); }, { capture: true, passive: true });
const RING = 'kulnjbhy', DIR = { ArrowUp: 0, ArrowRight: 2, ArrowDown: 4, ArrowLeft: 6, Numpad8: 0, Numpad9: 1, Numpad6: 2, Numpad3: 3, Numpad2: 4, Numpad1: 5, Numpad4: 6, Numpad7: 7, PageUp: 1, PageDown: 3, End: 5 };
// yaw > 0 przesuwa kamerę na wschód, więc "góra ekranu" skręca na północny zachód
const dirKey = i => RING[(i - Math.round(yawT / Q) % 8 + 16) % 8];
let turnAt = 0;
const nextMode = () => setMode({ iso: 'top', top: 'tpp', tpp: 'fpp', fpp: 'iso' }[mode]);
for (const b of $('views').querySelectorAll('button[data-v]')) b.onclick = () => { setMode(b.dataset.v); b.blur(); };
setMode(mode);
addEventListener('keydown', e => {
  if (!playing || e.isComposing || e.metaKey) return;
  if (e.key === 'F1') { e.preventDefault(); helpOpen ? closeHelp() : help(); return; }
  if (e.key === 'F2') { e.preventDefault(); if (!e.repeat) nextMode(); return; }
  if (e.key === 'F3') { e.preventDefault(); labels = !labels; try { localStorage.setItem('nh3d-labels', labels ? '1' : '0'); } catch {} return; }
  if (helpOpen) { if (['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); closeHelp(); } return; }
  if (e.target.tagName === 'INPUT') return;
  if (e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ') && req?.kind !== 'key') return;
  if (['Shift', 'Control', 'Alt', 'AltGraph', 'Tab'].includes(e.key) || /^F\d/.test(e.key)) return;
  if (e.key === 'Home') { yawT = near(0, yaw); Object.assign(cams[view], HOMES[view]); return; }
  if (e.ctrlKey && 'rcv'.includes(e.key) && e.key !== 'v') return; // odświeżanie i kopiowanie zostają przeglądarce
  e.preventDefault();
  const d = DIR[e.code] ?? DIR[e.key]; let k = e.key;
  if (d !== undefined && req?.kind !== 'menu') {
    const side = /^Arrow(Left|Right)$/.test(e.code || e.key) && !over();
    if (side && !e.shiftKey && (!req || req.kind === 'key')) { // obrót w miejscu nie zużywa tury
      if (e.repeat && performance.now() - turnAt < 170) return;
      turnAt = performance.now(); yawT = (Math.round(yawT / Q) + (d === 6 ? 1 : -1)) * Q; terrDirty = true; sync(); drawMini(); return;
    }
    k = dirKey(d); if (e.shiftKey && !side) k = k.toUpperCase();
  }
  autoTurn = d === undefined;
  if (req && req.kind !== 'key') { modalKey(k); return; }
  let c = k === 'Escape' ? 27 : k === 'Enter' ? 13 : k === 'Backspace' ? 8 : k.length === 1 ? k.charCodeAt(0) : 0;
  if (!c || c > 126) return;
  if (e.ctrlKey) c &= 31; else if (e.altKey) c |= 128;
  read();
  if (queue.length < 2) push(c);
});
function read() { for (const p of fresh) p.classList.remove('new'); fresh = []; } // komunikaty sprzed tej akcji już przeczytane
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v2 = new THREE.Vector2(), v3 = new THREE.Vector3();
function cellAt(e) { // pierwsza ściana, postać lub podłoga na drodze promienia
  v2.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(v2, camera);
  const { origin: o, direction: d } = ray.ray, ok = (x, y) => x > 0 && x < W && y >= 0 && y < H ? { x, y } : null, wallH = view === 'fpp' ? CEIL : 1;
  if (d.y > -.02 && over()) return null;
  for (let q = o.y > wallH ? (o.y - wallH) / -d.y : 0; q >= 0 && q < 60; q += .05) {
    const px = o.x + d.x * q, py = o.y + d.y * q, pz = o.z + d.z * q, x = Math.round(px), y = Math.round(pz);
    if (py <= 0) return ok(x, y); if (py > wallH) { if (d.y >= 0) return null; continue; }
    if (solid(x, y)) return ok(x, y);
    if ((x !== hx || y !== hy) && py < .85 && Math.hypot(px - x, pz - y) < .3 && ents.has(key(x, y))) return ok(x, y);
  }
  return null;
}
/* podgląd trasy po znanych polach (przybliżenie tego, co zrobi komenda podróży) */
const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(.09, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: .8, depthWrite: false, depthTest: false }), 200); dots.count = 0; dots.frustumCulled = false; dots.renderOrder = 3; scene.add(dots);
let pathKey = '';
const pass = (x, y) => { const c = cells.get(key(x, y)); return c && c.k !== 'm' && c.t >= 12 && ![15, 16, 17, 18, 38, 40, 41, 44, 45, 48].includes(c.t) && !(c.k === 'o' && /boulder/.test(c.n)); }, isDoor = (x, y) => { const t = tAt(x, y); return t === 13 || t === 14; };
function showPath(c) {
  const k = c && req?.kind === 'key' && req.cmd ? [c.x, c.y, hx, hy].join() : ''; if (k === pathKey) return; pathKey = k; dots.count = 0; if (!k || !pass(c.x, c.y)) return;
  const from = new Map([[key(hx, hy), null]]), q = [[hx, hy]];
  for (let i = 0; i < q.length && !from.has(key(c.x, c.y)); i++) { const [x, y] = q[i]; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const nx = x + dx, ny = y + dy, nk = key(nx, ny); if (from.has(nk) || !pass(nx, ny) || (dx && dy && (isDoor(x, y) || isDoor(nx, ny)))) continue; from.set(nk, [x, y]); q.push([nx, ny]); } }
  let p = from.get(key(c.x, c.y)); while (p && (p[0] !== hx || p[1] !== hy) && dots.count < 200) { O.position.set(p[0], .05, p[1]); O.scale.setScalar(1); O.rotation.y = 0; O.updateMatrix(); dots.setMatrixAt(dots.count++, O.matrix); p = from.get(key(...p)); } dots.instanceMatrix.needsUpdate = true;
}
let drag = null; const cv = $('gl'); cv.tabIndex = -1;
cv.addEventListener('contextmenu', e => e.preventDefault());
const fingers = new Map(); let pinch = null;
const spread = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x) }; };
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); const touch = e.pointerType === 'touch'; if (touch) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (fingers.size > 1) { clearTimeout(drag?.hold); drag = null; pinch = { ...spread(), zoom: cams[view].zoom, yaw: yawT }; return; }
  $('side').classList.remove('big'); $('log').classList.contains('open') && phone() && $('log').classList.remove('open');
  drag = { b: e.button, x: e.clientX, y: e.clientY, m: 0, touch, tol: touch ? 12 : 5 };
  if (touch && playing) { const d = drag; d.hold = setTimeout(() => { if (drag !== d || d.m > d.tol) return; drag = null; const c = cellAt(e); if (c && req?.kind === 'key') { navigator.vibrate?.(12); if (req.cmd) push(59, `c${c.x} ${c.y} 1`); else push(`c${c.x} ${c.y} 1`); } }, 480); } // przytrzymanie = co to jest?
});
cv.addEventListener('pointermove', e => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch) { if (fingers.size < 2) return; const s = spread(), L = LIM[view]; cams[view].zoom = Math.max(L[2], Math.min(L[3], pinch.zoom * pinch.d / Math.max(20, s.d))); if (over()) yaw = yawT = pinch.yaw + Math.atan2(Math.sin(s.a - pinch.a), Math.cos(s.a - pinch.a)); return; }
  if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.m += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (drag.m > drag.tol) { const c = cams[view], L = LIM[view]; yawT -= dx * .006; yaw = yawT; c.pitch = Math.max(L[0], Math.min(L[1], c.pitch + dy * (view === 'fpp' ? -.004 : .005))); } }
  if (e.pointerType === 'touch') { $('tip').hidden = true; pick.visible = false; return; }
  const c = playing && cellAt(e), q = c && cells.get(key(c.x, c.y)), n = q && (q.k === 'c' ? q.n : q.k === 'b' ? q.n + ' (corpse)' : q.k === 's' ? q.n + ' (statue)' : q.k === 'p' ? q.n + ' (tame)' : q.k === 'i' ? 'unseen monster' : q.n);
  showPath(c); pick.visible = !!q; if (c) { pick.position.x = c.x; pick.position.z = c.y; }
  $('tip').hidden = !n; if (n) { $('tip').textContent = n; $('tip').style.left = e.clientX + 16 + 'px'; $('tip').style.top = e.clientY + 14 + 'px'; }
});
cv.addEventListener('pointerleave', () => { showPath(null); pick.visible = false; $('tip').hidden = true; });
const lift = e => { fingers.delete(e.pointerId); clearTimeout(drag?.hold); if (pinch && !fingers.size) { pinch = null; terrDirty = true; sync(); } };
cv.addEventListener('pointercancel', e => { lift(e); drag = null; });
cv.addEventListener('pointerup', e => {
  const wasPinch = pinch; lift(e); if (wasPinch) return;
  const d = drag; drag = null; if (d && d.m > d.tol && playing) { terrDirty = true; sync(); } if (!d || !playing || req?.kind !== 'key') return; const c = cellAt(e); if (!c) return;
  autoTurn = true; if (d.touch) { read(); const q = cells.get(key(c.x, c.y)); tapGo = !!q && q.k === 'c' && req.cmd === 1; }
  if (d.b === 0 && d.m <= d.tol) push(`c${c.x} ${c.y} 1`); else if (d.b === 2 && d.m <= d.tol) { if (req.cmd) push(59, `c${c.x} ${c.y} 1`); else push(`c${c.x} ${c.y} 1`); }
});
cv.addEventListener('wheel', e => { e.preventDefault(); const c = cams[view], L = LIM[view]; c.zoom = Math.max(L[2], Math.min(L[3], c.zoom * (1 + Math.sign(e.deltaY) * .1))); }, { passive: false });
$('mini').onclick = e => { if (phone() && !$('side').classList.contains('big')) { $('side').classList.add('big'); return; } $('side').classList.remove('big'); const r = e.target.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * W), y = Math.floor((e.clientY - r.top) / r.height * H); autoTurn = true; if (req?.kind === 'key' && x > 0) push(`c${x} ${y} 1`); };

/* ================= dotyk ================= */
function step(d, run) { // d: 0 = góra ekranu, zgodnie z zegarem
  if ((d === 2 || d === 6) && !over() && (!req || req.kind === 'key')) { yawT = (Math.round(yawT / Q) + (d === 6 ? 1 : -1)) * Q; terrDirty = true; sync(); drawMini(); return; }
  let k = dirKey(d); if (run) k = k.toUpperCase(); autoTurn = false; read();
  if (req && req.kind !== 'key') modalKey(k); else if (queue.length < 2) push(k.charCodeAt(0));
}
const act = (...a) => { autoTurn = true; read(); if (queue.length < 2) push(...a); };
[7, 0, 1, 6, -1, 2, 5, 4, 3].forEach((d, i) => {
  if (d < 0) { $('dpad').append(el('button', { type: 'button', className: 'mid', textContent: 'Wait', onclick: () => act(115) })); return; }
  const b = el('button', { type: 'button', textContent: '↖↑↗←•→↙↓↘'[i] }); let t = 0; b.setAttribute('aria-label', ['Up', 'Up right', 'Right', 'Down right', 'Down', 'Down left', 'Left', 'Up left'][d]);
  const end = go => { if (!t) return; clearTimeout(t); t = 0; b.classList.remove('run'); if (go) step(d, false); };
  b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); t = setTimeout(() => { t = 0; b.classList.add('run'); step(d, true); setTimeout(() => b.classList.remove('run'), 250); }, 380); };
  b.onpointerup = () => end(true); b.onpointercancel = () => end(false); b.oncontextmenu = e => e.preventDefault(); b.onclick = e => { if (!e.detail) step(d, false); }; // klawiatura i czytniki ekranu
  $('dpad').append(b);
});
function soundPanel() {
  const row = (n, k, demo) => { const i = el('input', { type: 'range', min: 0, max: 100, value: Math.round(S.prefs[k] * 100) }); i.oninput = () => S.save({ [k]: i.value / 100 }); if (demo) i.onchange = () => S.play('coins', { ui: 1 }); return el('label', { className: 'vol' }, n, i); };
  const t = btn('', () => { S.save({ on: !S.prefs.on }); paintSound(); t.textContent = S.prefs.on ? 'Turn sound off' : 'Turn sound on'; }); t.textContent = S.prefs.on ? 'Turn sound off' : 'Turn sound on';
  const box = el('div', {}, el('h3', { textContent: 'Sound' }), row('Effects', 'fx', 1), row('Ambience', 'amb'), el('div', { className: 'btns' }, t, btn('Close', closeHelp, 1)));
  box.onkeydown = e => { if (e.key !== 'Escape') e.stopPropagation(); }; // strzałki ruszają suwakiem, nie bohaterem
  open(0, box); helpOpen = true;
}
function paintSound() { $('snd-b').setAttribute('aria-pressed', S.prefs.on); $('snd-b').title = S.prefs.on ? 'Sound' : 'Sound (off)'; }
$('snd-b').onclick = e => { e.currentTarget.blur(); soundPanel(); }; paintSound();
const SHEET = [['Eat', 101], ['Quaff', 113], ['Read', 114], ['Cast spell', 90], ['Zap wand', 122], ['Throw', 116], ['Wield', 119], ['Wear', 87], ['Take off', 84], ['Put on', 80], ['Remove', 82], ['Drop', 100], ['Open', 111], ['Close', 99], ['Kick', 4], ['Search', 115], ['Look here', 58], ['Travel', 95], ['Pray', 'pray'], ['Loot', 'loot'], ['Chat', 'chat'], ['Dip', 'dip'], ['Force lock', 'force'], ['Go up', 60], ['Go down', 62]];
function sheet() {
  const go = c => () => { closeHelp(); if (typeof c === 'string') { extNext = c; act(35); } else act(c); };
  open(0, el('h3', { textContent: 'Actions' }), el('div', { className: 'sheet' }, ...SHEET.map(([n, c]) => btn(n, go(c)))),
    el('div', { className: 'btns' }, btn('All commands', go(35)), btn('Messages', () => { closeHelp(); $('log').classList.add('open'); $('log').scrollTop = 1e6; }), btn('Names on/off', () => { labels = !labels; try { localStorage.setItem('nh3d-labels', labels ? '1' : '0'); } catch {} closeHelp(); }), btn('Sound', soundPanel), btn('Help', help), btn('Save & quit', go(83)), btn('Close', closeHelp, 1))); helpOpen = true;
}
const idleReq = f => () => { if (req?.kind === 'key') f(); };
const ctx = btn('Open', () => act(ctx.code)); ctx.code = 111;
$('tact').append(btn('Pick up', () => act(44)), btn('Items', () => act(105)), ctx, btn('Fire', () => act(102)), btn('Apply', () => act(97)), btn('More', idleReq(sheet)));
function context() { // przycisk zależny od miejsca: schody albo drzwi
  const t = tAt(hx, hy), up = [25, 27, 29, 31].includes(t), down = [26, 28, 30, 32].includes(t); ctx.code = up ? 60 : down ? 62 : 111; ctx.textContent = up ? 'Go up' : down ? 'Go down' : 'Open'; ctx.classList.toggle('hot', up || down);
}
$('stat').onclick = () => { if (phone()) $('stat').classList.toggle('open'); };
$('log').onclick = () => { if (phone()) $('log').classList.remove('open'); };
$('modal').onclick = e => { if (e.target === $('modal') && helpOpen) closeHelp(); };

/* ================= ekran startowy ================= */
// klasa: [nazwa, rasy, charaktery]; reguły z role.c
const ROLES = { Archeologist: ['Archeologist', 'hdg', 'ln'], Barbarian: ['Barbarian', 'ho', 'nc'], Caveman: ['Caveman', 'hdg', 'ln'], Healer: ['Healer', 'hg', 'n'], Knight: ['Knight', 'h', 'l'], Monk: ['Monk', 'h', 'lnc'], Priest: ['Priest', 'he', 'lnc'], Rogue: ['Rogue', 'ho', 'c'], Ranger: ['Ranger', 'hego', 'nc'], Samurai: ['Samurai', 'h', 'l'], Tourist: ['Tourist', 'h', 'n'], Valkyrie: ['Valkyrie', 'hd', 'ln'], Wizard: ['Wizard', 'hego', 'nc'] };
const RACES = { h: ['human', 'Human', 'lnc'], e: ['elf', 'Elf', 'c'], d: ['dwarf', 'Dwarf', 'l'], g: ['gnome', 'Gnome', 'n'], o: ['orc', 'Orc', 'c'] }, AL = { l: ['lawful', 'Lawful'], n: ['neutral', 'Neutral'], c: ['chaotic', 'Chaotic'] }, GE = { female: 'Female', male: 'Male' };
const pickd = { role: 'Valkyrie', race: 'h', gender: 'female', align: 'n' };
$('f-name').value = localStorage.getItem('nh3d-name') || 'Hero';
function chips(items, k, box) { return items.map(([v, t]) => { const b = el('button', { type: 'button', className: 'ch', textContent: t, onclick: () => { pickd[k] = v; drawStart(); } }); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', pickd[k] === v); return b; }); }
function drawStart() {
  const [, rs, as] = ROLES[pickd.role]; if (!rs.includes(pickd.race)) pickd.race = 'h'; if (pickd.role === 'Valkyrie') pickd.gender = 'female';
  const al = [...as].filter(a => RACES[pickd.race][2].includes(a)); if (!al.includes(pickd.align)) pickd.align = al[0];
  $('roles').replaceChildren(...chips(Object.entries(ROLES).map(([k, v]) => [k, v[0]]), 'role'));
  const g = (t, a, k) => { const d = el('div', { className: 'og' }, el('span', { textContent: t }), ...chips(a, k)); d.setAttribute('role', 'radiogroup'); d.setAttribute('aria-label', t); return d; };
  $('opts').replaceChildren(g('Race', [...rs].map(r => [r, RACES[r][1]]), 'race'), g('Gender', Object.entries(GE).filter(([k]) => pickd.role !== 'Valkyrie' || k === 'female'), 'gender'), g('Alignment', al.map(a => [a, AL[a][1]]), 'align'));
  if (!playing) showcase();
}
const begin = o => fetch('/start', { method: 'POST', body: JSON.stringify(o) });
$('sf').onsubmit = e => { e.preventDefault(); const name = $('f-name').value; try { localStorage.setItem('nh3d-name', name); } catch {} begin({ name, role: pickd.role, race: RACES[pickd.race][0], gender: pickd.gender, align: AL[pickd.align][0] }); };
async function loadSaves() { try { const s = await (await fetch('/saves')).json(); $('saves').replaceChildren(...s.map(n => el('button', { type: 'button', textContent: 'Continue: ' + n, onclick: () => begin({ name: n }) }))); } catch {} }
function showcase() { // mała scenka w tle ekranu startowego
  clearMap(); theme = 'main'; const g = (x, y, k, i, o = {}) => setCell({ x, y, k, i, ch: 0, c: 7, f: 0, n: '', u: 19, ...o });
  for (let x = 30; x <= 46; x++) for (let y = 5; y <= 14; y++) g(x, y, 'c', y === 5 || y === 14 || x === 30 || x === 46 ? 2 : 19);
  g(36, 5, 'c', 16); g(44, 7, 'c', 37); g(33, 7, 'c', 26); g(39, 6, 'c', 33); for (let y = 11; y < 14; y++) for (let x = 43; x < 46; x++) g(x, y, 'c', 40);
  g(37, 10, 'm', 342, { f: 1, ch: 64, n: pickd.role.toLowerCase() }); g(36, 11, 'p', 16, { ch: 100, c: 15, n: 'little dog' }); g(41, 8, 'm', 150, { ch: 68, c: 1, n: 'red dragon' }); g(41, 11, 'm', 70, { ch: 111, c: 4, n: 'orc' });
  g(39, 12, 'o', 12, { n: 'gold piece' }); g(35, 8, 'o', 6, { n: 'chest' }); g(38, 8, 'o', 8, { c: 5 });
  vis = '1'.repeat(W * H); terrDirty = true; hx = 37; hy = 10; lvl = -1; cur = null; snapCam = true; sync(); placeGlow(); drawMini(); $('hud').hidden = true;
}
function endScreen(why) { open(0, el('h3', { textContent: 'Session ended' }), el('p', { textContent: why ? 'The game engine stopped: ' + why : 'The game was saved or has ended.', style: 'margin:0' }), el('div', { className: 'btns' }, btn('Back to start screen', () => { closeModal(); resetAll(); setPlaying(false); }, 1))); }
drawStart(); requestAnimationFrame(frame);
window.__nh = { cam: () => ({ view, ...cams[view], pos: camera.position.toArray(), rot: camera.rotation.z }), dots, get path() { return [pathKey, dots.count, pass(hx, hy), dots.instanceMatrix.array.slice(12, 15).join()]; }, feed: o => es.onmessage({ data: JSON.stringify(o) }), get err() { return A.itemNames().length; }, get kit() { return kitOK; }, get view() { return view; }, get yaw() { return yawT; }, cells, ents, get req() { return req; }, renderer, dirKey };
