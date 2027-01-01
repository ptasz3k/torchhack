import { recall } from './dom.js';
import type {
  Cell,
  Effect,
  Entity,
  ExtCommand,
  Feature,
  InvItem,
  Options,
  Point,
  Request,
  Transition,
  ViewMode,
} from './types.js';

export const VIEWS: ViewMode[] = ['iso', 'top', 'tpp', 'fpp'];
export const isView = (v: string | null | undefined): v is ViewMode => VIEWS.includes(v as ViewMode);
const saved = recall('nh3d-view');

interface State {
  /** trwa gra (a nie ekran startowy) */
  playing: boolean;
  /** pytanie, na które czeka silnik */
  req: Request | null;
  inv: InvItem[];
  ext: ExtCommand[];
  opt: Options | null;
  /** tura według paska stanu */
  turn: number;
  /** punkty życia z poprzedniego stanu; null = jeszcze nieznane */
  hpOld: number | null;
  /** mało życia */
  low: boolean;
  /** głód i stany z paska: "Hungry", "Conf" */
  hunger: string;
  cond: string[];

  /** pole bohatera, numer poziomu i kursor silnika */
  hx: number;
  hy: number;
  lvl: number;
  depth: number;
  /** stały numer tej gry */
  born: number;
  /** trwa samouczek */
  tut: boolean;
  /** pola spokojnych potworów */
  peace: Set<string>;
  cur: Point | null;
  /** widoczne pola, po znaku '0' lub '1' na pole */
  vis: string;
  theme: string;
  /** wygląd bohatera zależny od ekwipunku */
  heroKey: string;

  /** teren do przebudowania; wczytany zestaw części lochu */
  terrDirty: boolean;
  kitOK: boolean;

  /** widok wybrany i faktyczny (wybieranie pola chwilowo wraca do izometrii) */
  mode: ViewMode;
  view: ViewMode;
  /** obrót kamery: bieżący i docelowy */
  yaw: number;
  yawT: number;
  /** kamera obraca się za bohaterem */
  autoTurn: boolean;
  snapCam: boolean;
  trans: Transition | null;
  /** nazwy nad potworami */
  labels: boolean;

  /** czas ostatniego działania gracza */
  active: number;
  helpOpen: boolean;
  /** gra się skończyła, widać ekran końcowy */
  over: boolean;
  /** polecenie do podania przy najbliższym pytaniu o komendę rozszerzoną */
  extNext: string;
  /** kliknięcie w pole bez potwora: idź tam bez pytania */
  tapGo: boolean;
}
/** Zmienny stan gry wspólny dla modułów. */
export const G: State = {
  playing: false,
  req: null,
  inv: [],
  ext: [],
  opt: null,
  turn: 0,
  hpOld: null,
  low: false,
  hunger: '',
  cond: [],
  hx: 40,
  hy: 10,
  lvl: -1,
  depth: 0,
  born: 0,
  tut: false,
  peace: new Set(),
  cur: null,
  vis: '',
  theme: 'main',
  heroKey: '',
  terrDirty: false,
  kitOK: false,
  mode: isView(saved) ? saved : 'iso',
  view: 'iso',
  yaw: 0,
  yawT: 0,
  autoTurn: true,
  snapCam: true,
  trans: null,
  labels: recall('nh3d-labels') !== '0',
  active: 0,
  helpOpen: false,
  over: false,
  extNext: '',
  tapGo: false,
};

/** Silnik czeka na dalsze cyfry albo literę po liczbie, np. po "d", "2". */
export const counting = () => G.req?.kind === 'key' && !G.req.cmd && G.req.pos === 0;
/** Silnik czeka na wskazanie pola. */
export const picking = () => G.req?.kind === 'key' && !G.req.cmd && !counting();
export const W = 80;
export const H = 21;
/** Mapa: klucz to "x,y". */
export const key = (x: number, y: number) => x + ',' + y;
export const cells = new Map<string, Cell>();
export const ents = new Map<string, Entity>();
export const feats = new Map<string, Feature>();
/** Pola zmienione od ostatniego sync(). */
export const dirty = new Set<string>();
/** Skały dostawione przy korytarzach (TPP i FPP) oraz pochodnie na ścianach. */
export const rocks = new Set<string>();
export const torches: (Point & { t: number })[] = [];
/** Trwające animacje. */
export const fx: Effect[] = [];
/** Komunikaty od ostatniego sync(): silnik nie mówi, kto kogo bije, więc czytamy to z nich. */
export const heard: string[] = [];
/** Klawisze i kliknięcia czekające na pytanie silnika. */
export const queue: (number | string)[] = [];

/* rzeczownik dla klas, których nazwy z silnika go nie mają: "effervescent", "identify" */
const NOUN: Record<number, string> = { 4: 'ring', 5: 'amulet', 8: 'potion', 9: 'scroll', 10: 'spellbook', 11: 'wand', 13: 'stone' };
/** Nazwa przedmiotu na mapie zrozumiała bez obrazka. */
export const itemName = (c: { i: number; n: string }) => {
  const w = NOUN[c.i];
  return w && !c.n.toLowerCase().includes(w) ? `${c.n} (${w})` : c.n;
};
export const seen = (x: number, y: number) => G.vis[y * W + x] === '1';
export const tAt = (x: number, y: number) => cells.get(key(x, y))?.t ?? -1;
export const isWall = (t: number) => t >= 1 && t <= 11;
export const isEff = (t: number) => (t >= 74 && t <= 86) || t >= 96;
