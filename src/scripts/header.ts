/**
 * Sticky header scroll state, mobile menu, and nav scroll-spy.
 */
const header = document.querySelector<HTMLElement>('[data-site-header]');

if (header) {
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
}

/* ---------- Mobile menu ---------- */
const menuToggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
const mobileMenu = document.querySelector<HTMLElement>('[data-mobile-menu]');

if (menuToggle && mobileMenu) {
  const setMenu = (open: boolean) => {
    menuToggle.setAttribute('aria-expanded', String(open));
    mobileMenu.hidden = !open;
  };

  menuToggle.addEventListener('click', () => setMenu(mobileMenu.hidden));
  mobileMenu.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => setMenu(false)));
}

/* ---------- Scroll-spy for in-page nav links ---------- */
const navLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-nav-link]'));

const targets = navLinks
  .map((link) => {
    const hash = link.getAttribute('href')?.split('#')[1];
    return hash ? document.getElementById(hash) : null;
  })
  .filter((el): el is HTMLElement => Boolean(el));

if (targets.length > 0) {
  let ticking = false;

  const update = () => {
    const y = window.scrollY + 140;
    let current: HTMLElement | null = null;

    for (const section of targets) {
      if (section.offsetTop <= y) current = section;
    }

    for (const link of navLinks) {
      const hash = link.getAttribute('href')?.split('#')[1];
      const active = Boolean(current && hash === current.id);
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }

    ticking = false;
  };

  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );

  update();
}
