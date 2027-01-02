import { recall, remember } from './dom.js';

/** Ustawienia interfejsu, wspólne dla wszystkich gier w tej przeglądarce. */
export const prefs = {
  /** powiększenie tekstu */
  text: 1,
  /** oszczędzanie baterii */
  eco: false,
  /** jasność obrazu */
  light: 1,
  /** szybkość kamery */
  cam: 1,
  hints: true,
  /** szarpnięcia kamery */
  shake: true,
  /** krew na podłodze */
  blood: true,
  /** krzyżak na telefonie */
  pad: true,
  /** przycisk Explore */
  explore: true,
  /** pasek najedzenia i bieżący wynik; oryginał ich nie pokazuje */
  danger: true,
  corpses: true,
  prayer: true,
  beasts: true,
  food: false,
  /** pasek skrótów na rzeczy do rzucania i różdżki */
  quick: true,
  score: false,
  /** automatyczne podnoszenie: klasy przedmiotów, '*' = wszystko, '' = nic, null = gracz jeszcze nie wybierał */
  pickup: null as string | null,
};
try {
  const o = JSON.parse(recall('nh3d-prefs') || '{}');
  if ([1, 1.15, 1.3].includes(o.text)) prefs.text = o.text;
  if ([0.5, 1, 1.75].includes(o.cam)) prefs.cam = o.cam;
  if (o.light >= 0.5 && o.light <= 2.5) prefs.light = o.light;
  if (typeof o.eco === 'boolean') prefs.eco = o.eco;
  if (typeof o.explore === 'boolean') prefs.explore = o.explore;
  if (typeof o.pad === 'boolean') prefs.pad = o.pad;
  if (typeof o.danger === 'boolean') prefs.danger = o.danger;
  if (typeof o.corpses === 'boolean') prefs.corpses = o.corpses;
  if (typeof o.prayer === 'boolean') prefs.prayer = o.prayer;
  if (typeof o.beasts === 'boolean') prefs.beasts = o.beasts;
  if (typeof o.quick === 'boolean') prefs.quick = o.quick;
  if (typeof o.food === 'boolean') prefs.food = o.food;
  if (typeof o.score === 'boolean') prefs.score = o.score;
  if (typeof o.shake === 'boolean') prefs.shake = o.shake;
  if (typeof o.blood === 'boolean') prefs.blood = o.blood;
  if (typeof o.hints === 'boolean') prefs.hints = o.hints;
  if (typeof o.pickup === 'string') prefs.pickup = o.pickup;
} catch {}
/** Bez wyboru gracza nowa gra podnosi złoto; wczytana zostaje, jak była. */
export const PICKUP = '$';
export function savePrefs(p: Partial<typeof prefs>) {
  Object.assign(prefs, p);
  remember('nh3d-prefs', JSON.stringify(prefs));
}
