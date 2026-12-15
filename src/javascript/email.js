import { config, t } from './config.js';

// E-mail is XOR-obfuscated at rest and decoded only after a successful human check.
function decodeEmail() {
  const seed = config.email.seedParts.join('').replace(/\D/g, '');
  if (!seed) return '';
  return config.email.payload
    .map((byte, i) => String.fromCharCode(byte ^ seed.charCodeAt(i % seed.length)))
    .join('');
}

function buildCopyButton(email) {
  const template = document.querySelector('.icon-btn[data-copy]');
  const btn = template ? template.cloneNode(true) : document.createElement('button');
  btn.type = 'button';
  btn.className = 'icon-btn';
  btn.dataset.copy = email;
  btn.dataset.copyToast = 'toastCopiedEmail';
  btn.dataset.revealedCopy = '';
  btn.title = t('titleCopy');
  btn.setAttribute('aria-label', t('ariaCopyEmail'));
  return btn;
}

export function revealEmails() {
  const email = decodeEmail();
  if (!email) return;

  document.querySelectorAll('[data-email-widget]').forEach((widget) => {
    const pill = document.createElement('span');
    pill.className = 'mono-pill';
    pill.textContent = email;

    const chip = document.createElement('span');
    chip.className = 'copy-chip';
    chip.append(pill, buildCopyButton(email));

    const write = document.createElement('a');
    write.className = 'btn btn-tonal btn-sm';
    write.href = `mailto:${email}`;
    write.textContent = t('btnWriteEmail');

    widget.replaceChildren(chip, write);
    widget.dataset.revealed = 'true';
  });
}
