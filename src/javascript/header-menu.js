export function initHeaderMenu() {
  const menu = document.querySelector('.header-menu');
  const toggle = menu?.querySelector('.header-menu-toggle');
  if (!toggle) return;

  menu.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !menu.open) return;
    menu.open = false;
    toggle.focus();
  });
}
