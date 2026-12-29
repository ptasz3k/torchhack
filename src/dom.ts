/** Element strony o danym id. */
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Props<T> = Partial<Omit<T, 'style'>> & { style?: string };
/** Nowy element z właściwościami i zawartością. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props<HTMLElementTagNameMap[K]> = {},
  ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}
/** Ustawienie w pamięci przeglądarki; bywa zablokowana, wtedy po prostu nie zostaje zapamiętane. */
export const recall = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
export const remember = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
/* telefon: osobny układ (klasa m) i lżejsza grafika (lite) */
export const small = matchMedia('(pointer: coarse), (max-width: 700px), (max-height: 480px)');
export const lite = matchMedia('(pointer: coarse)').matches;
export const phone = () => document.documentElement.classList.contains('m');
const setSmall = () => document.documentElement.classList.toggle('m', small.matches);
setSmall();
small.addEventListener('change', setSmall);
new ResizeObserver(() => document.documentElement.style.setProperty('--st', $('stat').offsetHeight + 'px')).observe(
  $('stat'),
);
