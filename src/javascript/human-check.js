import { t } from './config.js';
import { showToast } from './toast.js';
import { revealEmails } from './email.js';

const VERIFY_THRESHOLD = 96;
const KEY_STEP = 20;
const MIN_ELAPSED_MS = 350;
const MIN_MOVE_SAMPLES = 3;
const THUMB_INSET = 3;

export function initHumanCheck() {
  const dialog = document.getElementById('human-modal');
  if (!dialog || typeof dialog.showModal !== 'function') return;

  const honeypot = document.getElementById('hp-website');
  const track = document.getElementById('slider-track');
  const fill = document.getElementById('slider-fill');
  const label = document.getElementById('slider-label');
  const thumb = document.getElementById('slider-thumb');
  const error = document.getElementById('challenge-error');

  const state = {
    verified: false,
    openedAt: 0,
    dragging: false,
    pointerId: null,
    startX: 0,
    percent: 0,
    samples: 0,
    trigger: null,
  };

  const maxTravel = () => Math.max(0, track.clientWidth - thumb.offsetWidth - THUMB_INSET * 2);

  function render(percent) {
    state.percent = Math.max(0, Math.min(100, Math.round(percent)));
    const offset = Math.round((maxTravel() * state.percent) / 100);
    thumb.style.left = `${THUMB_INSET + offset}px`;
    thumb.setAttribute('aria-valuenow', String(state.percent));
    thumb.setAttribute('aria-valuetext', `${state.percent} %`);
    fill.style.width = state.percent > 0 ? `${offset + thumb.offsetWidth + THUMB_INSET}px` : '0px';
  }

  function setError(key) {
    error.textContent = key ? t(key) : '';
  }

  function reset(keepError = false) {
    state.dragging = false;
    state.pointerId = null;
    state.samples = 0;
    track.classList.remove('is-verified');
    label.textContent = t('sliderPrompt');
    if (!keepError) setError('');
    render(0);
  }

  function open(trigger) {
    if (state.verified) return;
    state.trigger = trigger;
    state.openedAt = Date.now();
    honeypot.value = '';
    dialog.showModal();
    reset();
    thumb.focus();
  }

  function close(restoreFocus = true) {
    state.dragging = false;
    dialog.close();
    if (restoreFocus && state.trigger && state.trigger.isConnected) state.trigger.focus();
  }

  function attemptVerify(event) {
    if (!event.isTrusted || navigator.webdriver === true || honeypot.value !== '') {
      setError('errAutomated');
      reset(true);
      return;
    }
    if (Date.now() - state.openedAt < MIN_ELAPSED_MS || state.samples < MIN_MOVE_SAMPLES) {
      setError('errTooFast');
      reset(true);
      return;
    }

    state.verified = true;
    state.dragging = false;
    render(100);
    track.classList.add('is-verified');
    label.textContent = t('sliderVerified');
    setError('');
    revealEmails();

    window.setTimeout(() => {
      close(false);
      showToast(t('toastUnlocked'));
      const copyBtn = document.querySelector('[data-revealed-copy]');
      if (copyBtn) copyBtn.focus();
    }, 220);
  }

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-reveal-contact]');
    if (trigger && event.isTrusted) open(trigger);
  });

  dialog.querySelectorAll('[data-close-modal]').forEach((btn) => btn.addEventListener('click', () => close()));

  // Close when clicking the backdrop (outside the dialog box).
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside = event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
    if (!inside) close();
  });

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });

  thumb.addEventListener('pointerdown', (event) => {
    if (!event.isTrusted || state.verified) return;
    state.dragging = true;
    state.pointerId = event.pointerId;
    state.startX = event.clientX;
    state.samples = 0;
    setError('');
    thumb.setPointerCapture(event.pointerId);
  });

  thumb.addEventListener('pointermove', (event) => {
    if (!state.dragging || event.pointerId !== state.pointerId || !event.isTrusted) return;
    const travel = maxTravel();
    state.samples += 1;
    render(travel > 0 ? ((event.clientX - state.startX) / travel) * 100 : 0);
    if (state.percent >= VERIFY_THRESHOLD) attemptVerify(event);
  });

  const endDrag = (event) => {
    if (!state.dragging || event.pointerId !== state.pointerId) return;
    if (thumb.hasPointerCapture(event.pointerId)) thumb.releasePointerCapture(event.pointerId);
    if (state.verified) return;
    if (state.percent >= VERIFY_THRESHOLD) {
      attemptVerify(event);
    } else {
      const partial = state.percent > 5;
      if (partial) setError('errIncomplete');
      reset(partial);
    }
  };

  thumb.addEventListener('pointerup', endDrag);
  thumb.addEventListener('pointercancel', endDrag);

  thumb.addEventListener('keydown', (event) => {
    if (!event.isTrusted || state.verified) return;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        event.preventDefault();
        state.samples += 1;
        render(state.percent + KEY_STEP);
        if (state.percent >= 100) attemptVerify(event);
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        event.preventDefault();
        render(state.percent - KEY_STEP);
        break;
      case 'Home':
        event.preventDefault();
        reset();
        break;
      default:
        break;
    }
  });

  window.addEventListener('resize', () => {
    if (dialog.open) render(state.percent);
  });
}
