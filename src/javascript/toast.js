let hideTimer = null;

export function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast || !message) return;
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2400);
}
