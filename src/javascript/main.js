import { initLanguage } from './language.js';
import { initCopyButtons } from './clipboard.js';
import { initHeaderMenu } from './header-menu.js';
import { initHumanCheck } from './human-check.js';

initLanguage();
initCopyButtons();
initHeaderMenu();
initHumanCheck();

document.querySelectorAll('[data-print]').forEach((btn) => {
  btn.addEventListener('click', () => window.print());
});
