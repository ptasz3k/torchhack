import { $ } from '../dom.js';

/* Gra bez internetu (web/sw.js). Pliki na zapas pobieramy dopiero komuś, kto naprawdę gra. */
const sw = window.isSecureContext ? navigator.serviceWorker : undefined;
const installed = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
let asked = false;
export async function keepOffline(all = installed()) {
  if (!sw || (asked && !all)) return;
  asked = true;
  try {
    await sw.register('sw.js');
    if (all) (await sw.ready).active?.postMessage('all');
  } catch {
    // na przykład tryb prywatny; gra działa dalej, tylko nie bez sieci
  }
}
if (sw?.controller || installed()) addEventListener('load', () => keepOffline());
addEventListener('appinstalled', () => keepOffline(true));

/* przycisk instalacji tam, gdzie przeglądarka pozwala ją zaproponować */
let ask: (Event & { prompt(): Promise<unknown> }) | null = null;
const button = $('q-inst');
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  ask = e as typeof ask;
  button.hidden = false;
});
button.querySelector('button')!.onclick = () => {
  ask?.prompt();
  ask = null;
  button.hidden = true;
};
