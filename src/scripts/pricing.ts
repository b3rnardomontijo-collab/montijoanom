/**
 * Monthly / annual pricing toggle.
 * Prices live in data attributes rendered from src/data/pricing.json.
 * Thumb slides with a 0.15s linear transition; copy swaps instantly.
 */
const root = document.querySelector<HTMLElement>('[data-pricing]');

if (root) {
  type Billing = 'monthly' | 'annual';

  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-billing]'));
  const thumb = root.querySelector<HTMLElement>('[data-billing-thumb]');
  const cards = Array.from(root.querySelectorAll<HTMLElement>('[data-plan]'));

  const usd2 = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  function setBilling(mode: Billing) {
    buttons.forEach((button) => {
      const active = button.dataset.billing === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    if (thumb) thumb.style.transform = `translateX(${mode === 'annual' ? '100%' : '0%'})`;

    cards.forEach((card) => {
      const priceEl = card.querySelector<HTMLElement>('[data-plan-price]');
      const unitEl = card.querySelector<HTMLElement>('[data-plan-unit]');
      const subEl = card.querySelector<HTMLElement>('[data-plan-sub]');
      if (!priceEl || !unitEl || !subEl) return;

      const monthly = card.dataset.monthly ? Number(card.dataset.monthly) : NaN;
      const yearly = Number(card.dataset.yearly ?? '0');
      const intro = Number(card.dataset.intro ?? '0');

      if (mode === 'monthly') {
        if (Number.isNaN(monthly)) {
          priceEl.textContent = usd2.format(yearly);
          unitEl.textContent = '/year';
          subEl.textContent = 'Billed annually only.';
        } else {
          priceEl.textContent = usd2.format(monthly);
          unitEl.textContent = '/month';
          subEl.textContent = 'Billed monthly. Cancel anytime.';
        }
        return;
      }

      priceEl.textContent = usd2.format(yearly);
      unitEl.textContent = '/year';
      const perMonth = usd2.format(yearly / 12);
      subEl.textContent = intro
        ? `≈ ${perMonth}/mo · first year ${usd2.format(intro)}`
        : `≈ ${perMonth}/mo · billed annually`;
    });
  }

  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      const mode = button.dataset.billing;
      if (mode === 'monthly' || mode === 'annual') setBilling(mode);
    });
  });

  // Ensure the DOM matches the default (annual) state on load.
  const initial = buttons.find((button) => button.getAttribute('aria-pressed') === 'true');
  setBilling(initial?.dataset.billing === 'monthly' ? 'monthly' : 'annual');
}
