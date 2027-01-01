import { $, el } from './dom.js';
import { btn, closeModal, open } from './modal.js';
import { host, type PendingSave } from './host.js';

const tell = (s: string, bad = false) => {
  $('save-note').textContent = s;
  $('save-note').classList.toggle('bad', bad);
};
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function download(name: string, file: Blob, ext = 'save') {
  const url = URL.createObjectURL(file),
    d = new Date(),
    day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'),
    a = el('a', { href: url, download: `torchhack-${name}-${day}.${ext}` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
/** Przycisk "Save to file" obok zapisanej postaci. */
export function exportButton(name: string) {
  const api = host.saves;
  if (!api) return [];
  const save = async () => {
    try {
      download(name, await api.pack(name));
      tell(`Saved a copy of ${name}. Load it on another device with “Load from file”.`);
    } catch (e) {
      tell('Could not save the file: ' + reason(e), true);
    }
  };
  const b = el('button', { type: 'button', className: 'file', textContent: 'Save to file', onclick: save });
  b.setAttribute('aria-label', `Save ${name} to a file`);
  return [b];
}

/** Przycisk "Load from file"; done() po wczytaniu. */
export function importButton(done: () => Promise<void>) {
  const api = host.saves;
  if (!api) return [];
  const pick = el('input', { type: 'file', hidden: true });
  const store = async (s: PendingSave) => {
    try {
      await s.put();
      await done();
      tell(`Loaded ${s.name}.`);
    } catch (e) {
      tell('Could not load the file: ' + reason(e), true);
    }
  };
  pick.onchange = async () => {
    const f = pick.files?.[0];
    pick.value = ''; // ten sam plik można wybrać ponownie
    if (!f) return;
    tell('');
    try {
      const s = await api.unpack(f);
      if (s.exists) askReplace(s, () => store(s));
      else await store(s);
    } catch (e) {
      tell('Could not load the file: ' + reason(e), true);
    }
  };
  return [
    el('button', { type: 'button', className: 'file', textContent: 'Load from file', onclick: () => pick.click() }),
    pick,
  ];
}

function askReplace(s: PendingSave, yes: () => void) {
  const keep = btn('Keep the current game', closeModal, 1);
  const box = el(
    'div',
    {},
    el('h3', { textContent: `Replace ${s.name}?` }),
    el('p', {
      textContent:
        `This browser already has a saved game for ${s.name}. The file` +
        (s.date ? ` from ${s.date.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : '') +
        ' will replace it, and the current game will be lost.',
    }),
    el(
      'div',
      { className: 'btns' },
      keep,
      btn('Replace it', () => {
        closeModal();
        yes();
      }),
    ),
  );
  box.onkeydown = e => {
    if (e.key === 'Escape') closeModal();
  };
  open(false, box);
  keep.focus();
}
