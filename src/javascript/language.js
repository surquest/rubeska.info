import { config } from './config.js';

const STORAGE_KEY = 'svj_lang_manual';

function readPreference() {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function savePreference(lang) {
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* storage may be blocked (privacy mode, sandboxed iframes) */
  }
}

// Honour a language the visitor explicitly chose earlier (e.g. when arriving
// via the camera-sign link /gdpr/kamery). No automatic browser-language
// redirects, so crawlers always index each language version at its own URL.
export function initLanguage() {
  const url = new URL(window.location.href);
  const requested = url.searchParams.get('lang');

  if (requested && Object.prototype.hasOwnProperty.call(config.langPaths, requested)) {
    savePreference(requested);
    url.searchParams.delete('lang');

    const target = config.langPaths[requested];
    if (requested !== config.lang) {
      window.location.replace(`${target}${url.search}${url.hash}`);
      return;
    }

    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }

  const preferred = readPreference();
  const target = preferred && preferred !== config.lang ? config.langPaths[preferred] : null;
  if (target) {
    window.location.replace(target + window.location.hash);
    return;
  }

  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-set-lang]');
    if (link) savePreference(link.dataset.setLang);
  });
}
