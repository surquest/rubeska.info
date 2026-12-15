import { initLanguage } from './language.js';
import { initCopyButtons } from './clipboard.js';
import { initHumanCheck } from './human-check.js';

initLanguage();
initCopyButtons();
initHumanCheck();

document.querySelectorAll('[data-print]').forEach((btn) => {
  btn.addEventListener('click', () => window.print());
});
