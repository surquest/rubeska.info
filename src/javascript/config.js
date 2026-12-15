// Runtime configuration rendered by the build into <script type="application/json" id="app-config">.
const FALLBACK = { lang: 'cs', strings: {}, langPaths: {}, email: { payload: [], seedParts: [] } };

function readConfig() {
  const el = document.getElementById('app-config');
  if (!el) return FALLBACK;
  try {
    return { ...FALLBACK, ...JSON.parse(el.textContent) };
  } catch {
    return FALLBACK;
  }
}

export const config = readConfig();

export function t(key) {
  return Object.prototype.hasOwnProperty.call(config.strings, key) ? config.strings[key] : '';
}
