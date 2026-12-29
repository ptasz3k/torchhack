// Dźwięk: jedna paczka MP3 (sounds/build.sh), odtwarzana przez Web Audio. Silnik i komunikaty mówią, co zagrać.
let ctx = null, fxBus, ambBus, index = null, pack = null, loading = null, wanted = false, deaf = false, active = 0;
let me = { x: 0, y: 0, yaw: 0 };
export const log = []; // ostatnio zagrane (do testów)
export const prefs = { on: true, fx: .55, amb: .4 };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('nh3d-sound') || '{}')); } catch {}

const bufs = new Map(), loops = new Map(), last = new Map(), lastPick = new Map();
const ready = () => ctx?.state === 'running' && index && prefs.on;

function load() {
  return loading ??= Promise.all([fetch('sounds/index.json'), fetch('sounds/pack.bin')]).then(async ([i, p]) => {
    if (!i.ok || !p.ok) throw new Error('sounds'); pack = await p.arrayBuffer(); index = await i.json(); setAmbience(want);
  }).catch(() => { loading = null; }); // bez dźwięków gra działa dalej; następna próba przy kolejnym geście
}
function buffer([off, len]) {
  if (!bufs.has(off)) bufs.set(off, ctx.decodeAudioData(pack.slice(off, off + len)).catch(() => null));
  return bufs.get(off);
}
function levels() {
  if (!ctx) return; const t = ctx.currentTime;
  fxBus.gain.setTargetAtTime(prefs.on ? prefs.fx : 0, t, .03); ambBus.gain.setTargetAtTime(prefs.on ? prefs.amb : 0, t, .1);
}
export function save(p) { Object.assign(prefs, p); try { localStorage.setItem('nh3d-sound', JSON.stringify(prefs)); } catch {} levels(); setAmbience(want); if (prefs.on) unlock(); }

// przeglądarki pozwalają włączyć dźwięk dopiero po kliknięciu, dotknięciu lub klawiszu
export function unlock() {
  if (!prefs.on || document.hidden) return;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch { return; }
    const out = ctx.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 6; const end = ctx.createGain(); end.gain.value = .8; out.connect(end).connect(ctx.destination);
    fxBus = ctx.createGain(); ambBus = ctx.createGain(); fxBus.gain.value = prefs.fx; ambBus.gain.value = prefs.amb; fxBus.connect(out); ambBus.connect(out);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  if (!index) load();
}
for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, unlock, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend().catch(() => {}); else if (prefs.on) ctx.resume().catch(() => {}); });

export function listen(x, y, yaw) { me = { x, y, yaw }; }
export function setDeaf(d) { if (d !== deaf) { deaf = d; setAmbience(want); } }

function route(o) { // kierunek i odległość; kamera patrzy zgodnie z yaw, więc prawa strona to (cos, -sin)
  const g = ctx.createGain(); let v = o.v ?? 1, node = g;
  if (o.x !== undefined) {
    const dx = o.x - me.x, dy = o.y - me.y, d = Math.hypot(dx, dy); v /= 1 + d / 6;
    if (d > .5 && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, (dx * Math.cos(me.yaw) - dy * Math.sin(me.yaw)) / Math.max(d, 3))) * .75; g.connect(p); node = p; }
  }
  g.gain.value = v; node.connect(fxBus); return g;
}
/** Gra losowe nagranie z grupy. o: x, y (pole na mapie), v (głośność), rate, wait (s), ui (słyszalne mimo głuchoty) */
export function play(name, o = {}) {
  if (!ready() || (deaf && !o.ui)) return false;
  if (SYNTH[name]) { log.push(name); if (log.length > 60) log.shift(); SYNTH[name](o); return true; }
  const set = index[name]; if (!set || active >= 14) return false;
  const now = performance.now() + (o.wait || 0) * 1000; if (Math.abs(now - (last.get(name) ?? -1e9)) < 45) return false; last.set(name, now);
  let i = Math.random() * set.length | 0; if (set.length > 1 && i === lastPick.get(name)) i = (i + 1) % set.length; lastPick.set(name, i);
  log.push(name); if (log.length > 60) log.shift(); active++;
  const t = ctx.currentTime + (o.wait || 0);
  buffer(set[i]).then(b => {
    if (!b || ctx.state !== 'running') { active--; return; }
    const s = ctx.createBufferSource(), g = route(o); s.buffer = b; s.playbackRate.value = (o.rate || 1) * (.94 + Math.random() * .12); s.connect(g);
    s.onended = () => { active--; g.disconnect(); }; s.start(Math.max(t, ctx.currentTime));
  });
  return true;
}

/* melodyjki i instrumenty robi oscylator */
function tone(f, at, len, v, type, o, to) {
  const s = ctx.createOscillator(), e = ctx.createGain(), g = route(o), t = ctx.currentTime + (o.wait || 0) + at;
  s.type = type; s.frequency.setValueAtTime(f, t); if (to) s.frequency.exponentialRampToValueAtTime(to, t + len);
  e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v, t + .012); e.gain.exponentialRampToValueAtTime(.0008, t + len);
  s.connect(e).connect(g); s.onended = () => g.disconnect(); s.start(t); s.stop(t + len + .02);
}
const run = (fs, step, len, v, type) => o => fs.forEach((f, i) => tone(f, i * step, len, v, type, o));
const SYNTH = {
  levelup: run([392, 523, 659, 784, 1047], .09, .7, .22, 'triangle'), leveldown: run([523, 440, 349, 262], .13, .7, .22, 'triangle'),
  achieve: run([523, 784, 1047, 1319], .12, 1, .2, 'triangle'), chime: run([1319, 1760, 2093], .1, 1.1, .1, 'sine'),
  whistle: o => tone(2300, 0, .45, .12, 'sine', o, 2700), hum: o => tone(90, 0, 1.2, .3, 'triangle', o, 84),
  drum: o => tone(130, 0, .5, .8, 'sine', o, 42), horn: o => { tone(196, 0, .9, .1, 'sawtooth', o); tone(294, 0, .9, .07, 'sawtooth', o); },
};
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const INSTR = { 47: ['triangle', .9, 1], 57: ['sawtooth', .3, .4], 58: ['sawtooth', .5, .4], 61: ['sawtooth', .5, .4], 70: ['sawtooth', .5, .4], 73: ['sine', .35, .8], 74: ['sine', .35, .8], 76: ['sine', .35, .8], 79: ['sine', .3, .8], 113: ['sine', 1.2, .5] };
export function notes(instr, s, vol = 50) {
  if (!ready() || deaf) return; log.push('notes');
  if (instr === 116 || instr === 117 || instr === 118) return void [...s].slice(0, 8).forEach((_, i) => SYNTH.drum({ wait: i * .22, v: .8 }));
  const [type, len, v] = INSTR[instr] || INSTR[74], base = instr === 73 || instr === 79 || instr === 113 ? 1046.5 : 523.25;
  [...s.toUpperCase()].filter(c => c in NOTE).slice(0, 12).forEach((c, i) => tone(base * 2 ** (NOTE[c] / 12), i * .24, len, v * .3 * (.5 + vol / 100), type, {}));
}

/* pętle tła: { cave: 0..1, fire, water, lava, heart, rate } */
let want = {};
export function setAmbience(w) {
  want = w; if (!ctx || !index) return;
  for (const n of ['cave', 'fire', 'water', 'lava', 'heart']) {
    const v = prefs.on && !(deaf && n !== 'heart') ? w[n] || 0 : 0; let l = loops.get(n);
    if (!l) { if (!v) continue; loops.set(n, l = { g: ctx.createGain(), src: null }); l.g.gain.value = 0; l.g.connect(n === 'heart' ? fxBus : ambBus); start(n, l); }
    l.v = v; l.g.gain.setTargetAtTime(v, ctx.currentTime, n === 'heart' ? .3 : .7);
    if (l.src && n === 'cave') l.src.playbackRate.setTargetAtTime(w.rate || 1, ctx.currentTime, 2);
  }
}
async function start(n, l) {
  const [off, len, dur] = index['~' + n][0], b = await buffer([off, len]); if (!b) return;
  const s = l.src = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = .15; s.loopEnd = .15 + dur; // zapas 0,3 s za pętlą kryje opóźnienie kodeka
  if (n === 'cave') s.playbackRate.value = want.rate || 1; if (n === 'lava') s.playbackRate.value = .6;
  s.connect(l.g); s.start(0, .15);
}
export const state = () => ({ ctx: ctx?.state, loaded: !!index, deaf, active, loops: Object.fromEntries([...loops].map(([k, l]) => [k, +(l.v || 0).toFixed(2)])) });

/* ================= co gra przy czym ================= */
// efekt silnika -> [grupa, głośność, tempo]
const E = {};
const as = (g, v, r, names) => { for (const n of names.split(' ')) E[n] = [g, v, r]; };
as('door_open', .9, 1, 'door_open door_unlock_and_open'); as('door_break', 1, 1, 'crash_door door_crash_open kick_door_it_crashes_open kick_door_it_shatters');
as('boom', 1, 1, 'blast explosion kaboom kaboom_boom_boom kaboom_door_explodes kaablamm_of_mine zap_then_explosion'); as('thunder', .9, 1, 'thunderclap distant_thunder deafening_roar_atmospheric bolt_of_lightning'); as('thunder', .7, .7, 'rumbling rumbling_of_earth');
as('crash', .9, 1, 'crash crash_something_broke crash_throne_destroyed crash_through_floor crashed_ceiling crashing_sound loud_crash smashing_and_crushing item_tumble_downwards lid_slams_open_falls_shut'); as('glass', .9, 1, 'glass_crashing glass_shattering potion_crash_and_break');
as('rock', .9, 1, 'crashing_boulder crashing_rock crumbling_sound stone_breaking stone_crumbling boulder_drop kadoom_boulder_falls_in kerplunk_boulder_gone monster_behind_boulder crushing_sound'); as('splash', .9, 1, 'splash loud_splash gushing_sound'); as('splash', .4, 1, 'faint_splashing faint_sloshing');
as('bubbles', .7, 1, 'bubble_rising furious_bubbling gurgle drain_noises slurping_sound mon_chugging_potion ring_in_drain'); as('squelch', .8, 1, 'squelch egg_splatting splat_egg splat_from_engulf egg_cracking'); as('thud', .9, 1, 'thud thump iron_ball_hits_you bang_weapon_side hollow_sound sceptor_pounding someone_bowling'); as('drum', .5, 1, 'heart_beat');
as('click', .8, 1, 'klick soft_click tumbler_click gear_turn typing_noise'); as('click', 1, .8, 'loud_click'); as('plop', 1, 1, 'loud_pop boing'); as('clank', .8, 1, 'clank klunk clash clanging_sound clanking_pipe klunk_pipe boomerang_klonk sword_blade_rings bars_clink bars_clonk bars_flapp bars_whang bars_whap'); as('chain', .9, 1, 'chain_shatters chains_rattling_gears_turning gears_turning_chains_rattling iron_ball_dragging_you bone_rattle');
as('creak', .9, 1, 'board_squeak board_squeaks_loudly'); as('squeak', .7, 1.5, 'squeak'); as('chirp', .7, 1.2, 'chirp squeal squawk avian_screak sewer_song'); as('crack', .9, 1, 'cracking_sound sharp_crack crunching_sound'); as('rip', .8, 1, 'ripping_sound rustling_paper destroy_web scratching someone_searching');
as('flame', .8, 1, 'crackling soft_crackling crackling_of_hellfire sizzling air_crackles'); as('whoosh', .8, 1, 'swoosh rushing_wind_noise'); as('magic', .7, 1, 'zap wall_of_force'); as('hum', .6, 1, 'low_hum'); as('bug', .7, .8, 'bees buzz low_buzzing angry_drone');
as('hiss', .7, 1, 'hiss cockatrice_hiss angry_snakes snakes_hissing snake_rattle'); as('dog', .8, 1, 'canine_bark'); as('dog', .6, 1.5, 'canine_yelp canine_yip canine_whine'); as('howl', .8, 1, 'canine_howl canine_yowl'); as('growl', .8, 1, 'canine_growl growl snarl');
as('mew', .8, 1, 'feline_mew feline_meow'); as('yowl', .8, 1.1, 'feline_yowl feline_yelp feline_yip'); as('purr', .8, 1, 'feline_purr'); as('horse', .8, 1, 'equine_neigh equine_whinny equine_whicker'); as('cow', .8, 1, 'bovine_moo bovine_bellow'); as('elephant', .7, 1, 'elephant_trumpet');
as('roar', .9, 1, 'roar croc_bellow'); as('grunt', .8, 1, 'orc_grunt grunt'); as('groan', .7, .85, 'groan groans_and_moans dry_throat_rattle jabberwock_burble masticating_sound'); as('scream', .7, 1, 'scream shriek screech'); as('scream', .5, .7, 'wail wailing_of_the_banshee sad_wailing'); as('laugh', .7, 1, 'laughter maniacal_laughter sinister_laughter');
as('yell', .6, 1, 'someone_yells angry_voice'); as('groan', .4, 1.1, 'mutter_imprecations mutter_incantation someone_summoning'); as('cough', .8, 1, 'cough'); as('whistle', .8, 1, 'shrill_whistle'); as('horn', .8, 1, 'horn_being_played bugle_playing_reveille'); as('chime', .8, 1, 'faint_chime divine_music chant'); as('bell', .8, 1, 'alarm'); as('step', .5, .8, 'guards_footsteps');

// komunikat -> [grupa, głośność, tempo]; pierwsze dopasowanie wygrywa
const M = [
  [/^You die\b|^You (?:drown|starve|burn to a crisp)/, 'gong', 1, .7], [/^The door opens|^You open the/, 'door_open', .9], [/^The door closes|^You close the/, 'door_close', .9], [/door (?:crashes open|shatters|breaks)|^As you kick the door/, 'door_break', 1], [/^WHAMM/, 'thud', 1],
  [/(?:is|are) locked|^This door is locked|^You can't (?:open|lift)/, 'locked', .7], [/^You succeed in (?:un)?(?:lock|pick)|^You (?:un)?lock |^Click!|^Klick!/, 'unlock', .9],
  [/^\$ - |^You (?:have|find|see) \d+ gold|gold pieces?\.$/, 'coins', .6], [/^[a-zA-Z] - .*\((?:weapon in|wielded|bimanually)/, 'wield', .8], [/^[a-zA-Z] - .*(?:being worn|on (?:left|right) )/, 'wear', .7], [/^[a-zA-Z#] - /, 'pickup', .7],
  [/^You drop /, 'drop', .7], [/^You (?:finish|are done) (?:eating|taking off)|tastes |delicious|^You bite|^Blecch/, 'eat', .7], [/boulder/, 'rock', .6], [/[Ss]plash|falls? into the water|gushes forth|water flows|washes over/, 'splash', .8],
  [/trap ?door|^You fall|^You trip|^You stumble|falls on your head/, 'thud', .8], [/shoots out at you|^You (?:throw|toss|hurl|fire|shoot) |^A(?:n)? .* (?:flies|misses you)/, 'miss', .8], [/shimmering light|well-pleased|^You feel (?:much |a lot )?better|feel a hopeful|reconciliation|^You are surrounded by/, 'chime', .8],
  [/^You (?:hear|find) .*(?:crumpl|rip)/, 'rip', .7], [/^You (?:find|discover) /, 'click', .7], [/^The .* (?:howls|barks)/, 'howl', .7], [/burst into flame|erupts from|^You burn/, 'flame', .8],
];
const A = { drink: ['drink', .8], quaff: ['drink', .8], eat: ['eat', .7], read: ['page', .8], wear: ['wear', .8], put: ['wear', .6], take: ['wear', .7], remove: ['wear', .5], wield: ['wield', .9], zap: ['magic', .7], throw: ['miss', .8], fire: ['miss', .8], apply: ['click', .5] };

let batch = [], act = '';
export const engine = (name, vol) => { batch.push({ e: name, vol }); };
export const message = s => { batch.push({ s }); };
export function answer(q, p) { const m = /^What do you want to (\w+)/.exec(q || ''); if (m) act = /^(27|42|63|35)$/.test(p.trim()) ? '' : m[1]; }
/** Rozlicza zdarzenia od ostatniego przystanku; where(tekst) podaje potwora z komunikatu */
export function flush(where) {
  const b = batch, done = new Set(); batch = []; let n = 0;
  const go = (g, v, rate, at) => { if (done.has(g) || n > 7) return; done.add(g); play(g, { v, rate, wait: n++ * .07, ...(at ? { x: at.x, y: at.y } : {}) }); };
  if (act) { if (!b.some(i => /^(?:You (?:cannot|can't|don't have|are unable|have no)|That (?:is|was)|Never mind|You mime|You have nothing)/.test(i.s || ''))) { const a = A[act]; if (a) go(...a); } act = ''; }
  b.forEach((i, k) => {
    if (i.e) { const m = E[i.e]; if (m) go(m[0], m[1] * (.5 + Math.min(100, i.vol || 50) / 200), m[2], where?.([b[k + 1]?.s, b[k - 1]?.s].find(Boolean) || '')); }
    else { const m = M.find(r => r[0].test(i.s)); if (m) go(m[1], m[2], m[3]); }
  });
}
