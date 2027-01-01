import type * as THREE from 'three';

/* Wiadomości silnika: jeden wiersz JSON na zdarzenie. Druga strona jest w port/winweb3d.c. */

/**
 * Rodzaj pola: m potwór, p zwierzak, o przedmiot, s posąg, b zwłoki, c teren, n nic, z połknięcie,
 * i niewidzialny potwór, w ostrzeżenie.
 */
export type CellKind = 'm' | 'p' | 'o' | 's' | 'b' | 'c' | 'n' | 'z' | 'i' | 'w';

/** Zawartość pola mapy. */
export interface Glyph {
  x: number;
  y: number;
  k: CellKind;
  /** numer potwora, klasa przedmiotu albo symbol terenu */
  i: number;
  /** kod znaku (dla potworów: litera klasy) */
  ch: number;
  /** kolor 0–15 */
  c: number;
  /** znaczniki: 1 = bohater, 0x80 = stos przedmiotów */
  f: number;
  /** teren pod spodem; -1 = nieznany */
  u: number;
  n: string;
}

/** Rzecz w ekwipunku: litera, opis, czy założona. */
export interface InvItem {
  l: string;
  n: string;
  c: number;
  w: number;
  /** kolor */
  k: number;
  /** 0 = nie wiadomo, 1 = zwykła, 2 = poświęcona, 3 = przeklęta */
  b: number;
  /** rodzaj, jak go zna bohater */
  m: string;
}

export interface MenuItem {
  s: string;
  /** litera wyboru; pusta = interfejs nada własną */
  ch: string;
  /** litera grupy */
  g: string;
  sel: number;
  on: number;
  /** atrybut tekstu; niezerowy = nagłówek */
  a: number;
  c: number;
  /** przedmiot: klasa, kolor, rodzaj */
  o?: [number, number, string];
}

interface Req<K extends string> {
  t: 'req';
  id: number;
  kind: K;
}
/** cmd = polecenie, pos = pole na mapie, żadne = dalsze cyfry liczby; silnik sprzed 1.8 nie podaje pos */
export type KeyReq = Req<'key'> & {
  cmd: number;
  pos?: number;
  /** przy wskazywaniu: pola, które gra przyjmie, jako x, y, x, y...; puste = gra nie mówi */
  ok?: number[];
};
export type TextReq = Req<'text'> & { lines: string[] };
export type LineReq = Req<'line'> & { q: string };
/** r = dozwolone odpowiedzi (brak = dowolny znak), d = domyślna */
export type YnReq = Req<'yn'> & {
  q: string;
  r?: string;
  d: string;
  /** pytanie od naszego ostrzeżenia, a nie z gry: wyjaśnienie */
  help?: string;
};
/** how: 0 = tylko do czytania, 1 = jedna pozycja, 2 = wiele */
export type MenuReq = Req<'menu'> & { how: number; prompt: string; items: MenuItem[] };
/** Na co czeka silnik. Odpowiedź to `<id> <treść>`. */
export type Request = KeyReq | TextReq | LineReq | YnReq | MenuReq | Req<'more'> | Req<'ext'>;

export interface Status {
  t: 'st';
  /** pola paska stanu, kolejność jak w botl.h (enum statusfields) */
  v: string[];
  cond: string[];
}
export interface Hero {
  t: 'hero';
  x: number;
  y: number;
  theme: string;
  depth: number;
  lvl: number;
  /** stały numer gry; odróżnia bohaterów o tym samym imieniu */
  born: number;
  /** 1 = samouczek */
  tut: number;
}
/** Wiersz przeglądu poziomów; lvl = numer poziomu albo -1 (nagłówek lub szczegóły). */
export interface LevelLine {
  s: string;
  lvl: number;
  a: number;
}
/** Ustawienie automatycznego podnoszenia; puste types = wszystkie klasy. */
export interface Options {
  t: 'opt';
  pickup: number;
  types: string;
}
/** Zwykłe cechy gatunku; ataki po cztery liczby: rodzaj (AT_), działanie (AD_), kostki i ścianki. */
export type MonsterKind = [level: number, speed: number, ac: number, stone: number, attacks: number[]];
/** Bieżący wynik, najedzenie (u.uhunger), poziom i doświadczenie; from i next = próg tego i następnego poziomu, next 0 = najwyższy. */
export interface Vitals {
  t: 'vit';
  score: number;
  food: number;
  lvl: number;
  exp: number;
  from: number;
  next: number;
}
export type CorpseInfo = [where: string, name: string, risk: number, why: string];
/** [nazwa, opis] */
export type ExtCommand = [string, string];

export type EngineMessage =
  | { t: 'hello'; running: boolean }
  | { t: 'init'; ext: ExtCommand[]; mons?: MonsterKind[] }
  | ({ t: 'g' } & Glyph)
  | { t: 'clear' }
  | { t: 'vis'; v: string }
  | Hero
  /** pola widocznych spokojnych potworów */
  | { t: 'peace'; a: string[] }
  | { t: 'levels'; items: LevelLine[] }
  | Vitals
  /** trupy w plecaku (litera) i pod nogami ('.'): potwór, 0 = można zjeść, 1 = ryzyko, 2 = nie, i dlaczego */
  | { t: 'corpses'; v: CorpseInfo[] }
  | { t: 'cur'; x: number; y: number }
  | Status
  | { t: 'inv'; i: InvItem[] }
  | Options
  | { t: 'dead' | 'exit'; s: string }
  | { t: 'msg' | 'raw'; s: string; a?: number }
  | { t: 'snd'; s: string; v: number }
  | { t: 'notes'; i: number; s: string; v: number }
  | { t: 'ach'; a: number; w: number; v: number }
  | { t: 'bell' | 'prevmsg' | 'delay' }
  | Request
  | { t: 'end'; why: string };

/** Nowa gra albo wczytanie zapisu (wtedy liczy się tylko imię). */
export interface StartOptions {
  name: string;
  role?: string;
  race?: string;
  gender?: string;
  align?: string;
  /** zacznij od samouczka */
  tutorial?: boolean;
  /** szybki start: bez wstępu o bogach na pół ekranu */
  brief?: boolean;
  /** opcje gracza w składni .nethackrc */
  rc?: string;
}

/* Stan po stronie interfejsu. */

export interface Point {
  x: number;
  y: number;
}
/** Pole mapy: ostatni glif, teren (t) i ewentualny efekt do pokazania. */
export interface Cell extends Omit<Glyph, 'u'> {
  t: number;
  tn?: string;
  eff: Glyph | null;
}
/** Postać lub przedmiot stojący w scenie. */
export interface Entity {
  /** opis wyglądu; pierwsza litera: H bohater, m potwór, p zwierzak, reszta jak CellKind */
  s: string;
  x: number;
  y: number;
  n: string;
  k: CellKind;
  /** litera klasy i kolor, jak w Glyph */
  ch: number;
  c: number;
  g: THREE.Object3D;
  rot: number;
  born: number;
  /** do kiedy przedmiot jest w locie */
  air?: number;
  lunge?: number;
  shake?: number;
  /** odrzut po ciosie: kiedy i o ile, w osiach mapy */
  push?: { t0: number; x: number; z: number };
  /** wysokość podpisu i model, dla którego ją zmierzono */
  top?: number;
  topOf?: THREE.Object3D;
  /** Wysokość do wskazywania myszą i model, dla którego ją policzono. */
  tall?: number;
  tallOf?: THREE.Object3D;
}
export interface Feature {
  t: number;
  k: string;
  g: THREE.Object3D | null;
  x: number;
  y: number;
}
/** Krótka animacja: g znika po d milisekundach. */
export interface Effect {
  g: THREE.Object3D;
  t0: number;
  d: number;
  /** padający potwór: model i sposób (1 = własny klip, 2 = przewrócenie) */
  m?: THREE.Object3D;
  fall?: number;
  /** trup na tym samym polu: ukryty, aż ciało upadnie */
  body?: Entity;
  die?: number;
  v?: [number, number, number];
  ring?: number;
  grow?: number;
}
export type ViewMode = 'iso' | 'top' | 'tpp' | 'fpp';
/** Płynne przejście między widokami. */
export interface Transition {
  t0: number;
  p: THREE.Vector3;
  q: THREE.Quaternion;
  fov: number;
  /** reset w tym samym widoku: obrót razem z ruchem */
  same?: boolean;
}
export const isMesh = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true;
