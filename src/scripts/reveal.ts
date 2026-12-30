/**
 * Scroll reveal, stagger delays, progress fills, timeline rail, accordions, toast.
 * Motion values come from tokens.css; nothing here hardcodes a duration.
 */
const STAGGER = 0.15; // seconds between siblings
const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const hasIO = 'IntersectionObserver' in window;

document.documentElement.classList.add('has-js');

/* ---------- 1. Stagger delays (only when no explicit delay is set inline) ---------- */
document.querySelectorAll<HTMLElement>('[data-stagger]').forEach((group) => {
  let index = 0;
  Array.from(group.children).forEach((child) => {
    const el = child as HTMLElement;
    if (!el.hasAttribute('data-reveal')) return;
    if (!el.style.getPropertyValue('--reveal-delay')) {
      el.style.setProperty('--reveal-delay', `${(index * STAGGER).toFixed(2)}s`);
    }
    index += 1;
  });
});

/* ---------- 2. Reveal: opacity 0 → 1, translateY(10px) → 0, 0.3s ---------- */
const revealEls = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));

if (!hasIO || prefersReduced) {
  revealEls.forEach((el) => el.classList.add('is-in'));
} else {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08, rootMargin: '0px 0px -6% 0px' },
  );
  revealEls.forEach((el) => revealObserver.observe(el));
}

/* ---------- 3. Progress fills: width 0 → var(--fill), 1.2s --ease-progress ---------- */
const fillBars = Array.from(document.querySelectorAll<HTMLElement>('[data-fill-bar]'));

function fillBar(bar: HTMLElement) {
  const explicit = bar.dataset.fill;
  if (explicit) bar.style.setProperty('--fill', explicit);
  bar.classList.add('is-filled');
}

if (!hasIO || prefersReduced) {
  fillBars.forEach(fillBar);
} else {
  fillBars.forEach((bar) => {
    if (bar.dataset.fill) bar.style.setProperty('--fill', bar.dataset.fill);
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            requestAnimationFrame(() => fillBar(bar));
            observer.disconnect();
          }
        });
      },
      { threshold: 0.4 },
    );
    observer.observe(bar);
  });
}

/* ---------- 4. Timeline rail fill ---------- */
const timelines = Array.from(document.querySelectorAll<HTMLElement>('[data-timeline]'));

if (!hasIO || prefersReduced) {
  timelines.forEach((timeline) => timeline.classList.add('is-active'));
} else {
  timelines.forEach((timeline) => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            timeline.classList.add('is-active');
            observer.disconnect();
          }
        });
      },
      { threshold: 0.12 },
    );
    observer.observe(timeline);
  });
}

/* ---------- 5. Accordions (timeline steps, FAQ) — 0.3s panel expand ---------- */
document.addEventListener('click', (event) => {
  const target = event.target as Element | null;
  const trigger = target?.closest<HTMLButtonElement>('[data-accordion-trigger]');
  if (!trigger) return;

  const item = trigger.closest<HTMLElement>('.accordion-item');
  if (!item) return;

  const isOpen = item.classList.toggle('is-open');
  trigger.setAttribute('aria-expanded', String(isOpen));
});

/* ---------- 6. Toast bus (other scripts dispatch "app:toast") ---------- */
const toast = document.querySelector<HTMLElement>('[data-toast]');
let toastTimer = 0;

function showToast(message: string) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('is-on');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-on'), 1800);
}

window.addEventListener('app:toast', (event) => {
  showToast((event as CustomEvent<string>).detail);
});

/* ---------- 7. Copy for code elements marked [data-copy] ---------- */
document.addEventListener('click', (event) => {
  const target = event.target as Element | null;
  const copyEl = target?.closest<HTMLElement>('[data-copy]');
  if (!copyEl) return;

  const text = copyEl.dataset.copy ?? '';
  const done = () => showToast(`Copied ${text}`);

  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(done).catch(() => showToast('Copy unavailable'));
  } else {
    showToast('Copy unavailable in this browser');
  }
});
