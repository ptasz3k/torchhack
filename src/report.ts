import { $, el } from './dom.js';
import { G } from './state.js';
import { renderer } from './scene.js';

const ISSUES = 'https://github.com/ptasz3k/torchhack/issues/new';
/** Wersja gry wpisana w stronę przy budowaniu. */
const version = () => document.querySelector('.ver')?.textContent || 'unknown';
function gpu() {
  try {
    const gl = renderer.getContext(),
      x = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  } catch {
    return 'unknown';
  }
}
/** Adres nowego zgłoszenia z wypełnionymi danymi; nic nie jest wysłane, dopóki gracz sam go nie wyśle. */
function address(crash: string) {
  const last = [...document.querySelectorAll('#log p')].slice(-6).map(p => p.textContent),
    body = `**What happened?**

${crash ? 'The game stopped: ' + crash : ''}

**What did you expect?**


---
Version: ${version()}
Browser: ${navigator.userAgent}
Graphics: ${gpu()}
Window: ${innerWidth}×${innerHeight}, pixel ratio ${devicePixelRatio}
${G.playing ? `View: ${G.view}, ${$('s-level').textContent}\n\nLast messages:\n${last.map(l => '> ' + l).join('\n')}` : ''}`;
  return ISSUES + '?' + new URLSearchParams({ body });
}
/** Link otwierający zgłoszenie błędu na GitHubie w nowej karcie. */
export function reportLink(text: string, crash = '') {
  const a = el('a', { className: 'report', textContent: text, href: ISSUES, target: '_blank', rel: 'noopener' });
  a.title = 'Opens a new issue on GitHub. You can check and edit it before sending.';
  a.onclick = () => {
    a.href = address(crash);
  };
  return a;
}
$('report').replaceWith(reportLink('Report a bug'));
