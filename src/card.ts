import { el } from './dom.js';
import { btn, open } from './modal.js';
import { composer, renderer } from './scene.js';

/** To, co z podsumowania gry trafia na ekran końcowy i na obrazek. */
export interface Result {
  title: string;
  who: string;
  how: string;
  stats: [string, string][];
}
const WIDE = 1080,
  TALL = 1350, // 4:5, tyle mieści się w całości na Instagramie
  VIEW = 850,
  EDGE = 72;
const home = /^(localhost|127\.|\[)/.test(location.hostname) ? '' : location.host;

/** Obrazek: miejsce śmierci tak, jak widać je w grze, a pod nim kto, przez co i z jakim wynikiem. */
function draw(r: Result) {
  const c = el('canvas', { width: WIDE, height: TALL }),
    x = c.getContext('2d')!,
    css = getComputedStyle(document.documentElement),
    serif = css.getPropertyValue('--serif'),
    sans = css.getPropertyValue('--sans');
  x.fillStyle = '#0b0d13';
  x.fillRect(0, 0, WIDE, TALL);
  composer.render(0); // płótno WebGL ma treść tylko tuż po narysowaniu
  const s = renderer.domElement,
    k = Math.min(s.width / WIDE, s.height / VIEW),
    w = WIDE * k,
    h = VIEW * k;
  x.imageSmoothingQuality = 'high';
  x.drawImage(s, (s.width - w) / 2, (s.height - h) / 2, w, h, 0, 0, WIDE, VIEW);
  const g = x.createLinearGradient(0, VIEW * 0.55, 0, VIEW);
  g.addColorStop(0, 'rgba(11,13,19,0)');
  g.addColorStop(1, '#0b0d13');
  x.fillStyle = g;
  x.fillRect(0, VIEW * 0.55, WIDE, VIEW * 0.45 + 1);
  const text = (t: string, px: number, py: number, font: string, color: string, max = WIDE - 2 * EDGE) => {
    x.font = font;
    x.fillStyle = color;
    x.fillText(t, px, py, max);
  };
  text(r.title, EDGE, 850, `600 92px ${serif}`, '#e8b75a');
  text(r.who, EDGE, 922, `600 46px ${serif}`, '#e9e4d8');
  // przyczyna w najwyżej dwóch wierszach
  x.font = `400 38px ${sans}`;
  const rows = [''];
  for (const word of r.how.split(' ')) {
    const t = (rows.at(-1) + ' ' + word).trim();
    if (rows.length < 2 && x.measureText(t).width > WIDE - 2 * EDGE) rows.push(word);
    else rows[rows.length - 1] = t;
  }
  rows.forEach((t, i) => text(t, EDGE, 984 + i * 50, `400 38px ${sans}`, '#c6bfb2'));
  const col = (WIDE - 2 * EDGE) / 3;
  r.stats.slice(0, 3).forEach(([name, v], i) => {
    text(name, EDGE + i * col, 1116, `400 28px ${sans}`, '#a39d92', col - 20);
    text(v, EDGE + i * col, 1176, `600 58px ${serif}`, '#e9e4d8', col - 20);
  });
  x.fillStyle = 'rgba(232,183,90,.3)';
  x.fillRect(EDGE, 1218, WIDE - 2 * EDGE, 2);
  text('Torch', EDGE, 1290, `600 50px ${serif}`, '#e9e4d8');
  text('Hack', EDGE + x.measureText('Torch').width, 1290, `600 50px ${serif}`, '#e8b75a');
  x.textAlign = 'right';
  text(home || 'NetHack in 3D', WIDE - EDGE, 1288, `400 34px ${sans}`, '#a39d92', 560);
  return c;
}
/** Okno z gotowym obrazkiem; back() wraca do ekranu końcowego. */
export async function cardPanel(r: Result, back: () => void) {
  const blob = await new Promise<Blob | null>(ok => draw(r).toBlob(ok, 'image/png'));
  if (!blob) return;
  const file = new File([blob], `torchhack-${r.who.split(' ')[0].toLowerCase() || 'hero'}.png`, { type: 'image/png' }),
    url = URL.createObjectURL(blob),
    text = `${r.title}: ${[r.who, r.how].filter(Boolean).join('. ')}.`,
    note = el('p', { className: 'hint' });
  note.setAttribute('role', 'status');
  const leave = () => {
    URL.revokeObjectURL(url);
    back();
  };
  const share = btn(
    'Share',
    async () => {
      try {
        await navigator.share({ files: [file], text: home ? `${text} https://${home}` : text });
      } catch (e) {
        if ((e as Error).name !== 'AbortError') note.textContent = 'Could not share the picture. Save it instead.';
      }
    },
    1,
  );
  const can = !!navigator.canShare?.({ files: [file] });
  const save = btn('Save picture', () => {
    el('a', { href: url, download: file.name }).click();
    note.textContent = 'Saved as ' + file.name;
  }, can ? undefined : 1);
  const panel = el(
    'div',
    {},
    el('div', { className: 'items card' }, el('img', { src: url, alt: text }), note),
    el('div', { className: 'btns' }, ...(can ? [share] : []), save, btn('Back (Esc)', leave)),
  );
  open(false, panel);
  panel.onkeydown = e => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    leave();
  };
  (can ? share : save).focus();
}
