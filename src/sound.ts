// Dźwięk: jedna paczka MP3 (sounds/build.sh), odtwarzana przez Web Audio. Silnik i komunikaty mówią, co zagrać.
import { recall, remember } from './dom.js';
import type { Point } from './types.js';

/** [początek w paczce, długość, czas pętli w s] */
type Clip = [number, number, number];
export interface PlayOptions {
  /** pole na mapie; bez niego dźwięk jest na środku */
  x?: number;
  y?: number;
  /** głośność i tempo */
  v?: number;
  rate?: number;
  /** opóźnienie w sekundach */
  wait?: number;
  /** dźwięk interfejsu, słyszalny mimo głuchoty */
  ui?: 1;
}
type LoopName = 'cave' | 'fire' | 'water' | 'lava' | 'heart';
export type Ambience = Partial<Record<LoopName | 'rate', number>>;

let ctx: AudioContext | null = null,
  fxBus: GainNode,
  ambBus: GainNode,
  index: Record<string, Clip[]> | null = null,
  pack: ArrayBuffer,
  loading: Promise<void> | null = null,
  deaf = false,
  active = 0;
let me = { x: 0, y: 0, yaw: 0 };
export const log: string[] = []; // ostatnio zagrane (do testów)
export const prefs = { on: true, fx: 0.55, amb: 0.4 };
try {
  Object.assign(prefs, JSON.parse(recall('nh3d-sound') || '{}'));
} catch {}

const bufs = new Map<number, Promise<AudioBuffer | null>>(),
  loops = new Map<LoopName, Loop>(),
  last = new Map<string, number>(),
  lastPick = new Map<string, number>();
interface Loop {
  g: GainNode;
  src: AudioBufferSourceNode | null;
  v?: number;
}
const ready = () => ctx?.state === 'running' && index && prefs.on;

function load() {
  return (loading ??= Promise.all([fetch('sounds/index.json'), fetch('sounds/pack.bin')])
    .then(async ([i, p]) => {
      if (!i.ok || !p.ok) throw new Error('sounds');
      pack = await p.arrayBuffer();
      index = await i.json();
      setAmbience(want);
    })
    .catch(() => {
      loading = null;
    })); // bez dźwięków gra działa dalej; następna próba przy kolejnym geście
}
function buffer(ctx: AudioContext, [off, len]: Clip) {
  let b = bufs.get(off);
  if (!b) bufs.set(off, (b = ctx.decodeAudioData(pack.slice(off, off + len)).catch(() => null)));
  return b;
}
function levels() {
  if (!ctx) return;
  const t = ctx.currentTime;
  fxBus.gain.setTargetAtTime(prefs.on ? prefs.fx : 0, t, 0.03);
  ambBus.gain.setTargetAtTime(prefs.on ? prefs.amb : 0, t, 0.1);
}
export function save(p: Partial<typeof prefs>) {
  Object.assign(prefs, p);
  remember('nh3d-sound', JSON.stringify(prefs));
  levels();
  setAmbience(want);
  if (prefs.on) unlock();
}

// przeglądarki pozwalają włączyć dźwięk dopiero po kliknięciu, dotknięciu lub klawiszu
export function unlock() {
  if (!prefs.on || document.hidden) return;
  if (!ctx) {
    const AC = window.AudioContext;
    if (!AC) return;
    try {
      ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    const out = ctx.createDynamicsCompressor();
    out.threshold.value = -14;
    out.ratio.value = 6;
    const end = ctx.createGain();
    end.gain.value = 0.8;
    out.connect(end).connect(ctx.destination);
    fxBus = ctx.createGain();
    ambBus = ctx.createGain();
    fxBus.gain.value = prefs.fx;
    ambBus.gain.value = prefs.amb;
    fxBus.connect(out);
    ambBus.connect(out);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  if (!index) load();
}
for (const e of ['pointerup', 'touchend', 'click', 'keydown'])
  addEventListener(e, unlock, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend().catch(() => {});
  else if (prefs.on) ctx.resume().catch(() => {});
});

export function listen(x: number, y: number, yaw: number) {
  me = { x, y, yaw };
}
export function setDeaf(d: boolean) {
  if (d !== deaf) {
    deaf = d;
    setAmbience(want);
  }
}

function route(ctx: AudioContext, o: PlayOptions) {
  // kierunek i odległość; kamera patrzy zgodnie z yaw, więc prawa strona to (cos, -sin)
  const g = ctx.createGain();
  let v = o.v ?? 1,
    node: AudioNode = g;
  if (o.x !== undefined && o.y !== undefined) {
    const dx = o.x - me.x,
      dy = o.y - me.y,
      d = Math.hypot(dx, dy);
    v /= 1 + d / 6;
    if (d > 0.5 && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, (dx * Math.cos(me.yaw) - dy * Math.sin(me.yaw)) / Math.max(d, 3))) * 0.75;
      g.connect(p);
      node = p;
    }
  }
  g.gain.value = v;
  node.connect(fxBus);
  return g;
}
/** Gra losowe nagranie z grupy albo melodyjkę. */
export function play(name: string, o: PlayOptions = {}) {
  const ac = ctx;
  if (!ac || !index || !ready() || (deaf && !o.ui)) return false;
  if (SYNTH[name]) {
    log.push(name);
    if (log.length > 60) log.shift();
    SYNTH[name](o);
    return true;
  }
  const set = index[name];
  if (!set || active >= 14) return false;
  const now = performance.now() + (o.wait || 0) * 1000;
  if (Math.abs(now - (last.get(name) ?? -1e9)) < 45) return false;
  last.set(name, now);
  let i = (Math.random() * set.length) | 0;
  if (set.length > 1 && i === lastPick.get(name)) i = (i + 1) % set.length;
  lastPick.set(name, i);
  log.push(name);
  if (log.length > 60) log.shift();
  active++;
  const t = ac.currentTime + (o.wait || 0);
  buffer(ac, set[i]).then(b => {
    if (!b || ac.state !== 'running') {
      active--;
      return;
    }
    const s = ac.createBufferSource(),
      g = route(ac, o);
    s.buffer = b;
    s.playbackRate.value = (o.rate || 1) * (0.94 + Math.random() * 0.12);
    s.connect(g);
    s.onended = () => {
      active--;
      g.disconnect();
    };
    s.start(Math.max(t, ac.currentTime));
  });
  return true;
}

/* melodyjki i instrumenty robi oscylator */
function tone(f: number, at: number, len: number, v: number, type: OscillatorType, o: PlayOptions, to?: number) {
  if (!ctx) return;
  const s = ctx.createOscillator(),
    e = ctx.createGain(),
    g = route(ctx, o),
    t = ctx.currentTime + (o.wait || 0) + at;
  s.type = type;
  s.frequency.setValueAtTime(f, t);
  if (to) s.frequency.exponentialRampToValueAtTime(to, t + len);
  e.gain.setValueAtTime(0, t);
  e.gain.linearRampToValueAtTime(v, t + 0.012);
  e.gain.exponentialRampToValueAtTime(0.0008, t + len);
  s.connect(e).connect(g);
  s.onended = () => g.disconnect();
  s.start(t);
  s.stop(t + len + 0.02);
}
const run = (fs: number[], step: number, len: number, v: number, type: OscillatorType) => (o: PlayOptions) =>
  fs.forEach((f, i) => tone(f, i * step, len, v, type, o));
/** Burczenie w brzuchu: niski, falujący ton pocięty na nierówne bąble, bez nagrania. */
let belly: AudioBuffer | null = null;
function rumble(ac: AudioContext) {
  const rate = 22050,
    n = Math.round(rate * 1.5),
    b = ac.createBuffer(1, n, rate),
    d = b.getChannelData(0);
  let ph = 0,
    hiss = 0,
    env = 0,
    goal = 0,
    peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate,
      f = 105 + 45 * Math.sin(t * 4.1) + 22 * Math.sin(t * 13.7 + 1);
    if (i % 1100 === 0) goal = 0.25 + Math.random() * 0.75;
    env += (goal - env) * 0.004;
    ph += (2 * Math.PI * f) / rate;
    hiss += (Math.random() * 2 - 1 - hiss) * 0.09;
    d[i] = (Math.tanh(2.2 * Math.sin(ph) + 1.1 * Math.sin(2 * ph + 0.6)) * 0.7 + hiss * 1.3) * env * Math.sin((Math.PI * i) / n) ** 0.6;
    peak = Math.max(peak, Math.abs(d[i]));
  }
  for (let i = 0; i < n; i++) d[i] /= peak || 1;
  return b;
}
function growl(at: number, v: number, rate: number, o: PlayOptions) {
  if (!ctx) return;
  const s = ctx.createBufferSource(),
    low = ctx.createBiquadFilter(),
    g = route(ctx, { ...o, v });
  s.buffer = belly ??= rumble(ctx);
  s.playbackRate.value = rate;
  low.type = 'lowpass';
  low.frequency.value = 650;
  s.connect(low).connect(g);
  s.onended = () => g.disconnect();
  s.start(ctx.currentTime + at);
}
const SYNTH: Record<string, (o: PlayOptions) => void> = {
  hungry: o => growl(0, 0.55, 1.1, o),
  starving: o => {
    growl(0, 0.9, 0.95, o);
    growl(1.3, 0.75, 0.8, o);
  },
  levelup: run([392, 523, 659, 784, 1047], 0.09, 0.7, 0.22, 'triangle'),
  leveldown: run([523, 440, 349, 262], 0.13, 0.7, 0.22, 'triangle'),
  achieve: run([523, 784, 1047, 1319], 0.12, 1, 0.2, 'triangle'),
  chime: run([1319, 1760, 2093], 0.1, 1.1, 0.1, 'sine'),
  whistle: o => tone(2300, 0, 0.45, 0.12, 'sine', o, 2700),
  hum: o => tone(90, 0, 1.2, 0.3, 'triangle', o, 84),
  drum: o => tone(130, 0, 0.5, 0.8, 'sine', o, 42),
  horn: o => {
    tone(196, 0, 0.9, 0.1, 'sawtooth', o);
    tone(294, 0, 0.9, 0.07, 'sawtooth', o);
  },
};
const NOTE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const INSTR: Record<number, [OscillatorType, number, number]> = {
  47: ['triangle', 0.9, 1],
  57: ['sawtooth', 0.3, 0.4],
  58: ['sawtooth', 0.5, 0.4],
  61: ['sawtooth', 0.5, 0.4],
  70: ['sawtooth', 0.5, 0.4],
  73: ['sine', 0.35, 0.8],
  74: ['sine', 0.35, 0.8],
  76: ['sine', 0.35, 0.8],
  79: ['sine', 0.3, 0.8],
  113: ['sine', 1.2, 0.5],
};
export function notes(instr: number, s: string, vol = 50) {
  if (!ready() || deaf) return;
  log.push('notes');
  if (instr === 116 || instr === 117 || instr === 118) {
    for (let i = 0; i < Math.min(8, s.length); i++) SYNTH.drum({ wait: i * 0.22, v: 0.8 });
    return;
  }
  const [type, len, v] = INSTR[instr] || INSTR[74],
    base = instr === 73 || instr === 79 || instr === 113 ? 1046.5 : 523.25;
  [...s.toUpperCase()]
    .filter(c => c in NOTE)
    .slice(0, 12)
    .forEach((c, i) => tone(base * 2 ** (NOTE[c] / 12), i * 0.24, len, v * 0.3 * (0.5 + vol / 100), type, {}));
}

/* pętle tła: { cave: 0..1, fire, water, lava, heart, rate } */
let want: Ambience = {};
export function setAmbience(w: Ambience) {
  want = w;
  if (!ctx || !index) return;
  for (const n of ['cave', 'fire', 'water', 'lava', 'heart'] as const) {
    const v = prefs.on && !(deaf && n !== 'heart') ? w[n] || 0 : 0;
    let l = loops.get(n);
    if (!l) {
      if (!v) continue;
      loops.set(n, (l = { g: ctx.createGain(), src: null }));
      l.g.gain.value = 0;
      l.g.connect(n === 'heart' ? fxBus : ambBus);
      start(ctx, index['~' + n][0], n, l);
    }
    l.v = v;
    l.g.gain.setTargetAtTime(v, ctx.currentTime, n === 'heart' ? 0.3 : 0.7);
    if (l.src && n === 'cave') l.src.playbackRate.setTargetAtTime(w.rate || 1, ctx.currentTime, 2);
  }
}
async function start(ctx: AudioContext, clip: Clip, n: LoopName, l: Loop) {
  const b = await buffer(ctx, clip);
  if (!b) return;
  const s = (l.src = ctx.createBufferSource());
  s.buffer = b;
  s.loop = true;
  s.loopStart = 0.15;
  s.loopEnd = 0.15 + clip[2]; // zapas 0,3 s za pętlą kryje opóźnienie kodeka
  if (n === 'cave') s.playbackRate.value = want.rate || 1;
  if (n === 'lava') s.playbackRate.value = 0.6;
  s.connect(l.g);
  s.start(0, 0.15);
}
export const state = () => ({
  ctx: ctx?.state,
  loaded: !!index,
  deaf,
  active,
  loops: Object.fromEntries([...loops].map(([k, l]) => [k, +(l.v || 0).toFixed(2)])),
});

/* ================= co gra przy czym ================= */
// efekt silnika -> [grupa, głośność, tempo]
const E: Record<string, [string, number, number]> = {};
const as = (g: string, v: number, r: number, names: string) => {
  for (const n of names.split(' ')) E[n] = [g, v, r];
};
as('door_open', 0.9, 1, 'door_open door_unlock_and_open');
as('door_break', 1, 1, 'crash_door door_crash_open kick_door_it_crashes_open kick_door_it_shatters');
as('boom', 1, 1, 'blast explosion kaboom kaboom_boom_boom kaboom_door_explodes kaablamm_of_mine zap_then_explosion');
as('thunder', 0.9, 1, 'thunderclap distant_thunder deafening_roar_atmospheric bolt_of_lightning');
as('thunder', 0.7, 0.7, 'rumbling rumbling_of_earth');
as(
  'crash',
  0.9,
  1,
  'crash crash_something_broke crash_throne_destroyed crash_through_floor crashed_ceiling crashing_sound loud_crash smashing_and_crushing item_tumble_downwards lid_slams_open_falls_shut',
);
as('glass', 0.9, 1, 'glass_crashing glass_shattering potion_crash_and_break');
as(
  'rock',
  0.9,
  1,
  'crashing_boulder crashing_rock crumbling_sound stone_breaking stone_crumbling boulder_drop kadoom_boulder_falls_in kerplunk_boulder_gone monster_behind_boulder crushing_sound',
);
as('splash', 0.9, 1, 'splash loud_splash gushing_sound');
as('splash', 0.4, 1, 'faint_splashing faint_sloshing');
as(
  'bubbles',
  0.7,
  1,
  'bubble_rising furious_bubbling gurgle drain_noises slurping_sound mon_chugging_potion ring_in_drain',
);
as('squelch', 0.8, 1, 'squelch egg_splatting splat_egg splat_from_engulf egg_cracking');
as('thud', 0.9, 1, 'thud thump iron_ball_hits_you bang_weapon_side hollow_sound sceptor_pounding someone_bowling');
as('drum', 0.5, 1, 'heart_beat');
as('click', 0.8, 1, 'klick soft_click tumbler_click gear_turn typing_noise');
as('click', 1, 0.8, 'loud_click');
as('plop', 1, 1, 'loud_pop boing');
as(
  'clank',
  0.8,
  1,
  'clank klunk clash clanging_sound clanking_pipe klunk_pipe boomerang_klonk sword_blade_rings bars_clink bars_clonk bars_flapp bars_whang bars_whap',
);
as(
  'chain',
  0.9,
  1,
  'chain_shatters chains_rattling_gears_turning gears_turning_chains_rattling iron_ball_dragging_you bone_rattle',
);
as('creak', 0.9, 1, 'board_squeak board_squeaks_loudly');
as('squeak', 0.7, 1.5, 'squeak');
as('chirp', 0.7, 1.2, 'chirp squeal squawk avian_screak sewer_song');
as('crack', 0.9, 1, 'cracking_sound sharp_crack crunching_sound');
as('rip', 0.8, 1, 'ripping_sound rustling_paper destroy_web scratching someone_searching');
as('flame', 0.8, 1, 'crackling soft_crackling crackling_of_hellfire sizzling air_crackles');
as('whoosh', 0.8, 1, 'swoosh rushing_wind_noise');
as('magic', 0.7, 1, 'zap wall_of_force');
as('hum', 0.6, 1, 'low_hum');
as('bug', 0.7, 0.8, 'bees buzz low_buzzing angry_drone');
as('hiss', 0.7, 1, 'hiss cockatrice_hiss angry_snakes snakes_hissing snake_rattle');
as('dog', 0.8, 1, 'canine_bark');
as('dog', 0.6, 1.5, 'canine_yelp canine_yip canine_whine');
as('howl', 0.8, 1, 'canine_howl canine_yowl');
as('growl', 0.8, 1, 'canine_growl growl snarl');
as('mew', 0.8, 1, 'feline_mew feline_meow');
as('yowl', 0.8, 1.1, 'feline_yowl feline_yelp feline_yip');
as('purr', 0.8, 1, 'feline_purr');
as('horse', 0.8, 1, 'equine_neigh equine_whinny equine_whicker');
as('cow', 0.8, 1, 'bovine_moo bovine_bellow');
as('elephant', 0.7, 1, 'elephant_trumpet');
as('roar', 0.9, 1, 'roar croc_bellow');
as('grunt', 0.8, 1, 'orc_grunt grunt');
as('groan', 0.7, 0.85, 'groan groans_and_moans dry_throat_rattle jabberwock_burble masticating_sound');
as('scream', 0.7, 1, 'scream shriek screech');
as('scream', 0.5, 0.7, 'wail wailing_of_the_banshee sad_wailing');
as('laugh', 0.7, 1, 'laughter maniacal_laughter sinister_laughter');
as('yell', 0.6, 1, 'someone_yells angry_voice');
as('groan', 0.4, 1.1, 'mutter_imprecations mutter_incantation someone_summoning');
as('cough', 0.8, 1, 'cough');
as('whistle', 0.8, 1, 'shrill_whistle');
as('horn', 0.8, 1, 'horn_being_played bugle_playing_reveille');
as('chime', 0.8, 1, 'faint_chime divine_music chant');
as('bell', 0.8, 1, 'alarm');
as('step', 0.5, 0.8, 'guards_footsteps');

// komunikat -> [grupa, głośność, tempo]; pierwsze dopasowanie wygrywa
const M: [RegExp, string, number, number?][] = [
  [/^You die\b|^You (?:drown|starve|burn to a crisp)/, 'gong', 1, 0.7],
  [/^The door opens|^You open the/, 'door_open', 0.9],
  [/^The door closes|^You close the/, 'door_close', 0.9],
  [/door (?:crashes open|shatters|breaks)|^As you kick the door/, 'door_break', 1],
  [/^WHAMM/, 'thud', 1],
  [/(?:is|are) locked|^This door is locked|^You can't (?:open|lift)/, 'locked', 0.7],
  [/^You succeed in (?:un)?(?:lock|pick)|^You (?:un)?lock |^Click!|^Klick!/, 'unlock', 0.9],
  [/^\$ - |^You (?:have|find|see) \d+ gold|gold pieces?\.$/, 'coins', 0.6],
  [/^[a-zA-Z] - .*\((?:weapon in|wielded|bimanually)/, 'wield', 0.8],
  [/^[a-zA-Z] - .*(?:being worn|on (?:left|right) )/, 'wear', 0.7],
  [/^[a-zA-Z#] - /, 'pickup', 0.7],
  [/^You drop /, 'drop', 0.7],
  [/^You (?:finish|are done) (?:eating|taking off)|tastes |delicious|^You bite|^Blecch/, 'eat', 0.7],
  [/boulder/, 'rock', 0.6],
  [/[Ss]plash|falls? into the water|gushes forth|water flows|washes over/, 'splash', 0.8],
  [/trap ?door|^You fall|^You trip|^You stumble|falls on your head/, 'thud', 0.8],
  [/shoots out at you|^You (?:throw|toss|hurl|fire|shoot) |^A(?:n)? .* (?:flies|misses you)/, 'miss', 0.8],
  [
    /shimmering light|well-pleased|^You feel (?:much |a lot )?better|feel a hopeful|reconciliation|^You are surrounded by/,
    'chime',
    0.8,
  ],
  [/^You (?:hear|find) .*(?:crumpl|rip)/, 'rip', 0.7],
  [/^You (?:find|discover) /, 'click', 0.7],
  [/^The .* (?:howls|barks)/, 'howl', 0.7],
  [/burst into flame|erupts from|^You burn/, 'flame', 0.8],
];
const A: Record<string, [string, number]> = {
  drink: ['drink', 0.8],
  quaff: ['drink', 0.8],
  eat: ['eat', 0.7],
  read: ['page', 0.8],
  wear: ['wear', 0.8],
  put: ['wear', 0.6],
  take: ['wear', 0.7],
  remove: ['wear', 0.5],
  wield: ['wield', 0.9],
  zap: ['magic', 0.7],
  throw: ['miss', 0.8],
  fire: ['miss', 0.8],
  apply: ['click', 0.5],
};

let batch: { e?: string; vol?: number; s?: string }[] = [],
  act = '';
export const engine = (name: string, vol: number) => {
  batch.push({ e: name, vol });
};
export const message = (s: string) => {
  batch.push({ s });
};
export function answer(q: string, p: string) {
  const m = /^What do you want to (\w+)/.exec(q);
  if (m) act = /^(27|42|63|35)$/.test(p.trim()) ? '' : m[1];
}
/** Rozlicza zdarzenia od ostatniego przystanku; where(tekst) podaje potwora z komunikatu */
export function flush(where?: (text: string) => Point | undefined) {
  const b = batch,
    done = new Set<string>();
  batch = [];
  let n = 0;
  const go = (g: string, v: number, rate?: number, at?: Point) => {
    if (done.has(g) || n > 7) return;
    done.add(g);
    play(g, { v, rate, wait: n++ * 0.07, ...(at ? { x: at.x, y: at.y } : {}) });
  };
  if (act) {
    if (
      !b.some(i =>
        /^(?:You (?:cannot|can't|don't have|are unable|have no)|That (?:is|was)|Never mind|You mime|You have nothing)/.test(
          i.s || '',
        ),
      )
    ) {
      const a = A[act];
      if (a) go(...a);
    }
    act = '';
  }
  b.forEach((i, k) => {
    if (i.e) {
      const m = E[i.e];
      if (m)
        go(
          m[0],
          m[1] * (0.5 + Math.min(100, i.vol || 50) / 200),
          m[2],
          where?.([b[k + 1]?.s, b[k - 1]?.s].find(Boolean) || ''),
        );
    } else {
      const m = M.find(r => r[0].test(i.s ?? ''));
      if (m) go(m[1], m[2], m[3]);
    }
  });
}

/* głód słychać, gdy się pogarsza, a groźny przypomina o sobie co jakiś czas */
let hunger = -1,
  heardAt = 0;
export const resetHunger = () => {
  hunger = -1;
};
/** Wołane, gdy gra czeka na polecenie; pierwszy raz po wczytaniu gry tylko zapamiętuje stan. */
export function hungry(state: string, turn: number) {
  const now = /^Hungry/.test(state) ? 1 : /^Weak/.test(state) ? 2 : /^(Faint|Starv)/.test(state) ? 3 : 0,
    worse = hunger >= 0 && now > hunger,
    again = now > 1 && turn - heardAt >= (now > 2 ? 20 : 50);
  if (hunger < 0) heardAt = turn;
  else if (worse || again) {
    heardAt = turn;
    play(now > 1 ? 'starving' : 'hungry', { ui: 1 });
  }
  hunger = now;
}
