import { restain } from './stains.js';
import * as S from './sound.js';
import { $, el, phone, small } from './dom.js';
import { G, queue } from './state.js';
import { reportLink } from './report.js';
import { PICKUP, prefs, savePrefs } from './prefs.js';
import { setEco, setLight } from './scene.js';
import { afterHelp, btn, open } from './modal.js';
import { closeHelp } from './dialogs.js';
import { ownOptions, rcButton } from './rc.js';
import { reply } from './protocol.js';
import { drawPrayer, drawVitals } from './hud.js';
import { clearHint, resetHints } from './hints.js';
import { drawExplore, stopExplore } from './explore.js';
import { context } from './touch.js';
import { drawQuick } from './quick.js';

/* automatyczne podnoszenie ustawia silnik, więc zmiana czeka, aż zapyta o polecenie */
const SMALL = '$?!/="+';
let pending: string | null = null,
  /** domyślne, więc tylko dla nowej gry */
  fresh = false;
export function startSettings() {
  pending = prefs.pickup ?? PICKUP;
  fresh = prefs.pickup === null;
  if (fresh && /autopickup|pickup_types/.test(ownOptions())) pending = null; // gracz ustawił to w opcjach NetHacka
}
/** Wysyła czekającą zmianę; prawda, jeśli zajęła bieżące pytanie silnika. */
export function sendSettings() {
  if (pending === null || G.helpOpen || G.req?.kind !== 'key' || !G.req.cmd || queue.length) return false;
  if (fresh && G.turn > 1) {
    pending = null;
    return false;
  }
  const p = pending;
  pending = null;
  reply(p ? 'o1 ' + (p === '*' ? '' : p) : 'o0');
  return true;
}
afterHelp.f = sendSettings;

/** Za wąsko na trzy panele obok siebie: pasek widoków przechodzi pod stan bohatera. */
function fit() {
  const c = document.documentElement.classList,
    nar = !small.matches && innerWidth < 660 * prefs.text + 480;
  c.toggle('nar', nar);
  // bardzo wąsko: na podpowiedź nie ma miejsca między panelami
  c.toggle('slim', nar && innerWidth < 660 * prefs.text + 200 * prefs.text);
}
addEventListener('resize', fit);
const applyText = () => {
  document.documentElement.style.setProperty('--ui', String(prefs.text));
  fit();
};
applyText();
const applyPad = () => document.documentElement.classList.toggle('nopad', !prefs.pad);
applyPad();
if (prefs.eco) setEco(true);
setLight(prefs.light);

type Option<T> = [string, T];
function choice<T>(name: string, now: () => T, opts: Option<T>[], set: (v: T) => void, note = '') {
  const bs = opts.map(([t, v]) => {
    const b = el('button', {
      type: 'button',
      className: 'ch',
      textContent: t,
      onclick: () => {
        set(v);
        paint();
      },
    });
    b.setAttribute('role', 'radio');
    return b;
  });
  const paint = () => bs.forEach((b, i) => b.setAttribute('aria-checked', String(opts[i][1] === now())));
  paint();
  const g = el('div', { className: 'og' }, el('span', { textContent: name }), el('div', {}, ...bs));
  g.setAttribute('role', 'radiogroup');
  g.setAttribute('aria-label', name);
  if (note) g.append(el('small', { textContent: note }));
  return g;
}
const onOff: Option<boolean>[] = [
  ['On', true],
  ['Off', false],
];
function volume(n: string, k: 'fx' | 'amb') {
  const i = el('input', { type: 'range', min: '0', max: '100', value: String(Math.round(S.prefs[k] * 100)) });
  i.oninput = () => S.save({ [k]: +i.value / 100 });
  if (k === 'fx') i.onchange = () => S.play('coins', { ui: 1 });
  return el('label', { className: 'vol' }, n, i);
}
function brightness() {
  const i = el('input', { type: 'range', min: '60', max: '220', step: '5', value: String(Math.round(prefs.light * 100)) }),
    set = (v: number) => {
      savePrefs({ light: v });
      setLight(v);
      G.active = performance.now();
    };
  i.oninput = () => set(+i.value / 100);
  i.ondblclick = () => {
    i.value = '100';
    set(1);
  };
  return el('label', { className: 'vol' }, 'Brightness', i);
}
/** Co teraz podnosi gra; null = zestaw spoza naszej listy (ustawiony w opcjach NetHacka). */
function pickup() {
  if (pending !== null) return pending;
  if (!G.playing || !G.opt) return prefs.pickup ?? PICKUP;
  if (!G.opt.pickup) return '';
  const t = [...G.opt.types].sort().join('');
  return !t ? '*' : ['$', SMALL].find(s => [...s].sort().join('') === t) ?? null;
}
export function settingsPanel() {
  const box = el(
    'div',
    { className: 'items set' },
    el('h4', { textContent: 'Game' }),
    choice(
      'Pick up automatically',
      pickup,
      [
        ['Nothing', ''],
        ['Gold', '$'],
        ['Gold and small magic items', SMALL],
        ['Everything', '*'],
      ],
      v => {
        savePrefs({ pickup: v });
        pending = v;
        fresh = false;
      },
      'Small magic items are scrolls, potions, wands, rings, amulets and spellbooks.',
    ),
    choice('Tips for beginners', () => prefs.hints, onOff, v => {
      savePrefs({ hints: v });
      if (v) resetHints();
      else clearHint();
    }),
    el('h4', { textContent: 'Extra help, not in the original game' }),
    choice(
      'Explore button',
      () => prefs.explore,
      onOff,
      v => {
        savePrefs({ explore: v });
        stopExplore();
        drawExplore();
        context();
      },
      'Walks to unexplored places for you.',
    ),
    choice('Warn before deadly attacks', () => prefs.danger, onOff, v => savePrefs({ danger: v }), 'Asks before you hit a creature that can kill or paralyze you for it.'),
    choice('Judge corpses', () => prefs.corpses, onOff, v => savePrefs({ corpses: v }), 'When you eat: is the corpse fresh, and is it poisonous.'),
    choice(
      'Prayer advice',
      () => prefs.prayer,
      onOff,
      v => {
        savePrefs({ prayer: v });
        drawPrayer();
      },
      'Counts the turns since your last prayer and tells you when it is too early.',
    ),
    choice('Describe creatures', () => prefs.beasts, onOff, v => savePrefs({ beasts: v }), 'Level, speed and dangers, when you point at a creature or open Nearby.'),
    choice(
      'Food bar',
      () => prefs.food,
      onOff,
      v => {
        savePrefs({ food: v });
        drawVitals();
      },
      'Shows exactly how well fed you are. You get hungry at 150 and weak at 50.',
    ),
    choice(
      'Current score',
      () => prefs.score,
      onOff,
      v => {
        savePrefs({ score: v });
        drawVitals();
      },
      'From experience, gold and depth. The final score can be different.',
    ),
    el('h4', { textContent: 'Display' }),
    choice(
      'Text size',
      () => prefs.text,
      [
        ['Normal', 1],
        ['Large', 1.15],
        ['Largest', 1.3],
      ],
      v => {
        savePrefs({ text: v });
        applyText();
      },
    ),
    brightness(),
    choice(
      'Camera speed',
      () => prefs.cam,
      [
        ['Slow', 0.5],
        ['Normal', 1],
        ['Fast', 1.75],
      ],
      v => savePrefs({ cam: v }),
    ),
    choice(
      'Quick slots',
      () => prefs.quick,
      onOff,
      v => {
        savePrefs({ quick: v });
        drawQuick();
      },
      'Four places for things you throw and wands you zap.',
    ),
    choice('Camera shake', () => prefs.shake, onOff, v => savePrefs({ shake: v }), 'When you are hit hard or something explodes.'),
    choice('Blood', () => prefs.blood, onOff, v => {
      savePrefs({ blood: v });
      restain();
      G.active = performance.now();
    }),
    ...(phone()
      ? [
          choice(
            'Direction pad',
            () => prefs.pad,
            onOff,
            v => {
              savePrefs({ pad: v });
              applyPad();
            },
            'Without it: tap a square to walk there, drag to look around.',
          ),
        ]
      : []),
    choice(
      'Battery saver',
      () => prefs.eco,
      onOff,
      v => {
        savePrefs({ eco: v });
        setEco(v);
      },
      'Fewer frames, no shadows or glow.',
    ),
    el('h4', { textContent: 'Sound' }),
    choice('Sound', () => S.prefs.on, onOff, v => {
      S.save({ on: v });
      paintSound();
    }),
    volume('Effects', 'fx'),
    volume('Ambience', 'amb'),
  );
  box.onkeydown = e => {
    if (e.key !== 'Escape') e.stopPropagation();
  }; // strzałki ruszają suwakiem, nie bohaterem
  open(
    false,
    el('h3', { textContent: 'Settings' }),
    box,
    el('div', { className: 'btns' }, btn('Close (Esc)', closeHelp, 1), ...rcButton(settingsPanel), reportLink('Report a bug')),
  );
  G.helpOpen = true;
}
function paintSound() {
  $('snd-b').setAttribute('aria-pressed', String(S.prefs.on));
  $('snd-b').title = S.prefs.on ? 'Turn sound off' : 'Turn sound on';
}
$('snd-b').onclick = e => {
  (e.currentTarget as HTMLElement).blur();
  S.save({ on: !S.prefs.on });
  paintSound();
};
$('set-b').onclick = e => {
  (e.currentTarget as HTMLElement).blur();
  settingsPanel();
};
paintSound();
