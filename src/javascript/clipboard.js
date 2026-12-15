import { t } from './config.js';
import { showToast } from './toast.js';

const COPIED_STATE_MS = 1800;

function legacyCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fall through to the legacy copy (e.g. clipboard permission denied in iframes) */
    }
  }
  return legacyCopy(text);
}

function setCopiedState(btn, copied) {
  btn.classList.toggle('is-copied', copied);
  btn.title = t(copied ? 'titleCopied' : 'titleCopy');
}

async function handleCopy(btn) {
  const value = btn.dataset.copy || '';
  if (value && (await copyText(value))) {
    setCopiedState(btn, true);
    showToast(t(btn.dataset.copyToast));
    window.setTimeout(() => setCopiedState(btn, false), COPIED_STATE_MS);
  } else {
    showToast(t('toastCopyFailed'));
  }
}

export function initCopyButtons(root = document) {
  root.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-copy]');
    if (btn) handleCopy(btn);
  });
}
