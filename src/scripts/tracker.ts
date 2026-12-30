/**
 * Broker & request tracker: filter, search, sort, expandable rows,
 * custom removal drawer (validation → table), demo toggles.
 * All dynamic rows are built with DOM APIs (textContent only) so user input is never parsed as HTML.
 */
import brokersRaw from '@/data/brokers.json';
import { createCustomRemoval } from '@/lib/adapters';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  COVERAGE_LABELS,
  EVIDENCE_CLASS,
  EVIDENCE_LABELS,
  EVIDENCE_MARK,
  STATUS_META,
  STATUS_ORDER,
} from '@/lib/labels';
import { formatDate } from '@/lib/format';
import { hasErrors, validateCustomRemoval } from '@/lib/validation';
import type { BrokersFile, Broker, BrokerCategory, CustomRemovalInput, Coverage, Origin, RequestStatus } from '@/lib/types';

type FilterId = 'all' | RequestStatus;
type SortKey = 'updated' | 'broker' | 'status' | 'category';

const STORAGE_KEY = 'montijoanom.customRequests';
const FILTERS: FilterId[] = ['all', ...STATUS_ORDER];
const SORTS: SortKey[] = ['updated', 'broker', 'status', 'category'];
const NOTE_MAX = 240;

/* ------------------------------------------------------------------ */
/* helpers                                                              */
/* ------------------------------------------------------------------ */

function toast(message: string) {
  window.dispatchEvent(new CustomEvent<string>('app:toast', { detail: message }));
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: { className?: string; text?: string; attrs?: Record<string, string> } = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  if (options.attrs) {
    for (const [key, value] of Object.entries(options.attrs)) node.setAttribute(key, value);
  }
  return node;
}

const isStatus = (value: unknown): value is RequestStatus => STATUS_ORDER.includes(value as RequestStatus);
const isCategory = (value: unknown): value is BrokerCategory => CATEGORY_ORDER.includes(value as BrokerCategory);
const isCoverage = (value: unknown): value is Coverage => value === 'automated' || value === 'custom' || value === 'not_covered';

/** Accepts only well-formed broker records (e.g. from sessionStorage). */
function sanitizeBroker(value: unknown): Broker | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || typeof raw.broker !== 'string' || !raw.broker.trim()) return null;
  if (!isStatus(raw.status) || !isCategory(raw.category) || !isCoverage(raw.coverage)) return null;

  const evidence = raw.evidenceStatus === 'verified' || raw.evidenceStatus === 'company_claim' ? raw.evidenceStatus : 'inferred';
  const origin: Origin = raw.origin === 'custom_removal' ? 'custom_removal' : 'registry';
  const updated = typeof raw.updated === 'string' ? raw.updated.slice(0, 10) : '';

  return {
    id: raw.id,
    broker: raw.broker.trim().slice(0, 80),
    category: raw.category,
    status: raw.status,
    coverage: raw.coverage,
    evidenceStatus: evidence,
    asOf: typeof raw.asOf === 'string' ? raw.asOf : '',
    updated,
    origin,
    note: typeof raw.note === 'string' ? raw.note.slice(0, 400) : undefined,
  };
}

function readCustomRequests(): Broker[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeBroker).filter((item): item is Broker => item !== null);
  } catch {
    return [];
  }
}

function writeCustomRequests(items: Broker[]) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* storage unavailable — the session list simply won't persist across reloads */
  }
}

/* ------------------------------------------------------------------ */
/* tracker                                                              */
/* ------------------------------------------------------------------ */

const root = document.querySelector<HTMLElement>('[data-tracker]');

if (root) {
  const registry = (brokersRaw as BrokersFile).brokers;
  const custom = readCustomRequests();

  const state = {
    brokers: [...registry, ...custom],
    filter: 'all' as FilterId,
    query: '',
    sort: 'updated' as SortKey,
    loading: false,
    compact: false,
    expanded: new Set<string>(),
  };

  const rowsBody = root.querySelector<HTMLTableSectionElement>('[data-rows]');
  const tableEl = root.querySelector<HTMLTableElement>('.tracker-table');
  const tableWrap = root.querySelector<HTMLElement>('.table-wrap');
  const skeletonEl = root.querySelector<HTMLElement>('[data-skeleton-rows]');
  const emptyEl = root.querySelector<HTMLElement>('[data-empty-state]');
  const summaryEl = root.querySelector<HTMLElement>('[data-summary]');
  const searchInput = root.querySelector<HTMLInputElement>('[data-search]');
  const sortSelect = root.querySelector<HTMLSelectElement>('[data-sort]');
  const filterButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-filter]'));

  const chevronSvg =
    '<svg class="row-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<path d="m6 4 4 4-4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>';

  function visibleBrokers(): Broker[] {
    const query = state.query.trim().toLowerCase();

    const filtered = state.brokers.filter((broker) => {
      if (state.filter !== 'all' && broker.status !== state.filter) return false;
      if (!query) return true;
      const haystack = [
        broker.broker,
        CATEGORY_LABELS[broker.category],
        STATUS_META[broker.status].label,
        COVERAGE_LABELS[broker.coverage],
        broker.note ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return query.split(/\s+/).every((term) => haystack.includes(term));
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      switch (state.sort) {
        case 'broker':
          return a.broker.localeCompare(b.broker, 'en', { sensitivity: 'base' });
        case 'status':
          return STATUS_META[a.status].order - STATUS_META[b.status].order || b.updated.localeCompare(a.updated);
        case 'category':
          return (
            CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
            a.broker.localeCompare(b.broker, 'en', { sensitivity: 'base' })
          );
        case 'updated':
        default:
          return b.updated.localeCompare(a.updated) || a.broker.localeCompare(b.broker, 'en', { sensitivity: 'base' });
      }
    });
    return sorted;
  }

  function buildRow(broker: Broker, index: number): [HTMLTableRowElement, HTMLTableRowElement] {
    const detailId = `detail-${broker.id}`;
    const isOpen = state.expanded.has(broker.id);

    /* main row */
    const row = el('tr', { attrs: { 'data-broker-row': '', 'data-id': broker.id } });

    const cellBroker = el('td');
    const toggle = el('button', {
      className: 'row-toggle',
      attrs: {
        type: 'button',
        'aria-expanded': String(isOpen),
        'aria-controls': detailId,
        'data-row-toggle': broker.id,
      },
    });
    toggle.innerHTML = chevronSvg;
    toggle.append(el('span', { className: 'row-label', text: broker.broker }));
    cellBroker.append(toggle);

    const statusMeta = STATUS_META[broker.status];
    const cellCategory = el('td', { text: CATEGORY_LABELS[broker.category] });
    const cellCoverage = el('td', { text: COVERAGE_LABELS[broker.coverage] });

    const cellStatus = el('td');
    cellStatus.append(el('span', { className: `chip ${statusMeta.chip}`, text: statusMeta.label }));

    const cellUpdated = el('td', { className: 'cell-date', text: broker.updated ? formatDate(broker.updated) : '—' });

    const cellEvidence = el('td');
    const tag = el('span', { className: `tag ${EVIDENCE_CLASS[broker.evidenceStatus]}` });
    tag.append(el('i', { text: EVIDENCE_MARK[broker.evidenceStatus], attrs: { 'aria-hidden': 'true' } }));
    tag.append(el('span', { text: EVIDENCE_LABELS[broker.evidenceStatus] }));
    cellEvidence.append(tag);

    row.append(cellBroker, cellCategory, cellCoverage, cellStatus, cellUpdated, cellEvidence);

    /* detail row */
    const detailRow = el('tr', {
      className: 'detail-row',
      attrs: { id: detailId, 'data-detail-row': '', 'data-detail-for': broker.id },
    });
    if (!isOpen) detailRow.hidden = true;

    const detailCell = el('td', { attrs: { colspan: '6' } });
    const body = el('div', { className: 'detail-body' });
    body.append(el('p', { className: 'detail-note', text: broker.note ?? 'No additional notes.' }));

    const originLabel = broker.origin === 'custom_removal' ? 'Custom removal request' : 'Registry listing';
    const asOf = broker.asOf ? ` · as of ${broker.asOf}` : '';
    body.append(
      el('p', {
        className: 'detail-meta',
        text: `${originLabel}${asOf} · evidence: ${EVIDENCE_LABELS[broker.evidenceStatus]}`,
      }),
    );
    detailCell.append(body);
    detailRow.append(detailCell);

    void index;
    return [row, detailRow];
  }

  function updateCounts() {
    const counts: Record<FilterId, number> = {
      all: state.brokers.length,
      removed: 0,
      in_progress: 0,
      awaiting: 0,
      not_found: 0,
    };
    for (const broker of state.brokers) counts[broker.status] += 1;

    for (const filter of FILTERS) {
      const countEl = root?.querySelector<HTMLElement>(`[data-filter-count="${filter}"]`);
      if (countEl) countEl.textContent = String(counts[filter]);

      const button = filterButtons.find((item) => item.dataset.filter === filter);
      if (!button) continue;
      const active = state.filter === filter;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  function render() {
    const list = visibleBrokers();
    const hasQuery = state.query.trim().length > 0 || state.filter !== 'all';
    const isEmpty = !state.loading && list.length === 0;

    /* loading skeleton takes over the table region */
    if (tableWrap) tableWrap.hidden = state.loading || isEmpty;
    if (skeletonEl) {
      skeletonEl.hidden = !state.loading;
      skeletonEl.setAttribute('aria-hidden', String(!state.loading));
    }

    if (emptyEl) {
      emptyEl.hidden = !isEmpty;
      const title = emptyEl.querySelector<HTMLElement>('[data-empty-title]');
      const message = emptyEl.querySelector<HTMLElement>('[data-empty-message]');
      if (title && message) {
        if (hasQuery) {
          title.textContent = 'No requests match these filters';
          message.textContent = 'Try a different search term, or clear the filters to see every listing.';
        } else {
          title.textContent = 'No requests yet';
          message.textContent = 'Add a custom removal to start tracking a site outside the automated registry.';
        }
      }
    }

    if (rowsBody) {
      rowsBody.textContent = '';
      if (!state.loading) {
        const fragment = document.createDocumentFragment();
        list.forEach((broker, index) => {
          const [row, detail] = buildRow(broker, index);
          fragment.append(row, detail);
        });
        rowsBody.append(fragment);
      }
    }

    if (summaryEl) {
      const total = state.brokers.length;
      if (state.loading) {
        summaryEl.textContent = 'Loading requests…';
      } else if (list.length === total) {
        summaryEl.textContent = `Showing ${total} of ${total} requests`;
      } else {
        summaryEl.textContent = `Showing ${list.length} of ${total} requests`;
      }
    }

    updateCounts();
  }

  /* ---------- toolbar events ---------- */

  for (const button of filterButtons) {
    button.addEventListener('click', () => {
      const value = button.dataset.filter as FilterId | undefined;
      if (!value || !FILTERS.includes(value)) return;
      state.filter = value;
      render();
    });
  }

  searchInput?.addEventListener('input', () => {
    state.query = searchInput.value;
    render();
  });

  sortSelect?.addEventListener('change', () => {
    const value = sortSelect.value as SortKey;
    state.sort = SORTS.includes(value) ? value : 'updated';
    render();
  });

  /* ---------- expandable rows (event delegation) ---------- */

  rowsBody?.addEventListener('click', (event) => {
    const target = event.target as Element | null;
    const toggle = target?.closest<HTMLButtonElement>('[data-row-toggle]');
    if (!toggle) return;

    const id = toggle.dataset.rowToggle;
    if (!id) return;

    const open = !state.expanded.has(id);
    if (open) state.expanded.add(id);
    else state.expanded.delete(id);

    toggle.setAttribute('aria-expanded', String(open));
    const detail = toggle.closest('tr')?.nextElementSibling;
    if (detail instanceof HTMLTableRowElement && detail.hasAttribute('data-detail-row')) {
      detail.hidden = !open;
    }
  });

  /* ---------- empty state action ---------- */

  emptyEl?.querySelector<HTMLButtonElement>('[data-empty-action]')?.addEventListener('click', () => {
    state.filter = 'all';
    state.query = '';
    if (searchInput) searchInput.value = '';
    render();
    searchInput?.focus();
  });

  /* ---------- demo toggles ---------- */

  function applyCompact() {
    root?.classList.toggle('is-compact', state.compact);
    tableEl?.classList.toggle('is-compact', state.compact);
  }

  root.querySelectorAll<HTMLInputElement>('[data-toggle][data-action]').forEach((input) => {
    input.addEventListener('change', () => {
      const action = input.dataset.action ?? '';
      const on = input.checked;

      if (action === 'demo-skeleton') {
        state.loading = on;
        render();
        return;
      }

      if (action === 'demo-compact') {
        state.compact = on;
        applyCompact();
        return;
      }

      if (action === 'notify-removal') {
        toast(on ? 'Removal confirmations on' : 'Removal confirmations off');
        return;
      }

      if (action === 'notify-relisting') {
        toast(on ? 'Re-listing alerts on' : 'Re-listing alerts off');
        return;
      }

      if (action === 'notify-digest') {
        toast(on ? 'Weekly digest on' : 'Weekly digest off');
      }
    });
  });

  /* ---------- drawer ---------- */

  const drawer = document.querySelector<HTMLElement>('[data-drawer]');
  const panel = drawer?.querySelector<HTMLElement>('[data-drawer-panel]');
  const form = drawer?.querySelector<HTMLFormElement>('[data-removal-form]');
  const noteCount = drawer?.querySelector<HTMLElement>('[data-note-count]');
  const openButton = document.querySelector<HTMLButtonElement>('[data-drawer-open]');
  const focusableSelector =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  let drawerHideTimer = 0;
  let lastFocused: HTMLElement | null = null;

  const field = (name: string) => form?.querySelector<HTMLElement>(`[data-field="${name}"]`) ?? null;
  const control = (name: string) =>
    form?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[name="${name}"]`) ?? null;
  const errorEl = (name: string) => form?.querySelector<HTMLElement>(`[data-error="${name}"]`) ?? null;

  function clearErrors() {
    for (const name of ['broker', 'website', 'category', 'note']) {
      const wrapper = field(name);
      const message = errorEl(name);
      const input = control(name);
      wrapper?.classList.remove('has-error');
      if (message) {
        message.hidden = true;
        message.textContent = '';
      }
      input?.removeAttribute('aria-invalid');
    }
  }

  function showErrors(errors: Record<string, string | undefined>) {
    let firstInvalid: HTMLElement | null = null;
    for (const name of ['broker', 'website', 'category', 'note'] as const) {
      const text = errors[name];
      const wrapper = field(name);
      const message = errorEl(name);
      const input = control(name);
      if (!text) {
        wrapper?.classList.remove('has-error');
        if (message) {
          message.hidden = true;
          message.textContent = '';
        }
        input?.removeAttribute('aria-invalid');
        continue;
      }
      wrapper?.classList.add('has-error');
      if (message) {
        message.textContent = text;
        message.hidden = false;
      }
      input?.setAttribute('aria-invalid', 'true');
      if (!firstInvalid) firstInvalid = input;
    }
    firstInvalid?.focus();
  }

  function readInput(): CustomRemovalInput {
    const broker = control('broker')?.value ?? '';
    const website = control('website')?.value ?? '';
    const categoryValue = control('category')?.value ?? '';
    const note = control('note')?.value ?? '';
    const category = (CATEGORY_ORDER.includes(categoryValue as BrokerCategory)
      ? categoryValue
      : CATEGORY_ORDER[0]) as BrokerCategory;

    return { broker, website, category, note };
  }

  function openDrawer() {
    if (!drawer) return;
    window.clearTimeout(drawerHideTimer);
    lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    drawer.hidden = false;
    drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    // Next frame so the closed transforms are committed before transitioning in.
    requestAnimationFrame(() => {
      drawer.classList.add('is-open');
    });

    window.setTimeout(() => {
      control('broker')?.focus();
    }, 60);
  }

  function closeDrawer() {
    if (!drawer || drawer.hidden) return;
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';

    drawerHideTimer = window.setTimeout(() => {
      drawer.hidden = true;
    }, 300);

    if (lastFocused && document.contains(lastFocused)) lastFocused.focus();
  }

  openButton?.addEventListener('click', openDrawer);

  drawer?.querySelectorAll<HTMLElement>('[data-drawer-close]').forEach((closer) => {
    closer.addEventListener('click', closeDrawer);
  });

  document.addEventListener('keydown', (event) => {
    if (!drawer || drawer.hidden) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeDrawer();
      return;
    }

    if (event.key === 'Tab' && panel) {
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(focusableSelector)).filter(
        (node) => node.offsetParent !== null,
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  /* live note counter + clear-on-input error state */

  control('note')?.addEventListener('input', () => {
    if (noteCount) noteCount.textContent = `${control('note')?.value.length ?? 0}/${NOTE_MAX}`;
  });

  form?.querySelectorAll<HTMLElement>('input, select, textarea').forEach((input) => {
    input.addEventListener('input', () => {
      const wrapper = input.closest<HTMLElement>('[data-field]');
      const name = input.getAttribute('name');
      if (!wrapper || !name) return;
      wrapper.classList.remove('has-error');
      const message = errorEl(name);
      if (message) {
        message.hidden = true;
        message.textContent = '';
      }
    });
  });

  /* submit */

  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    if (form.dataset.submitting === 'true') return;

    const input = readInput();
    const errors = validateCustomRemoval(input);

    if (hasErrors(errors)) {
      showErrors(errors);
      return;
    }

    form.dataset.submitting = 'true';
    clearErrors();

    const broker = createCustomRemoval(input);

    state.brokers = [broker, ...state.brokers];
    state.expanded.add(broker.id);
    writeCustomRequests(state.brokers.filter((item) => item.origin === 'custom_removal'));

    // Make sure the new request is visible no matter what filter/search was active.
    state.filter = 'all';
    state.query = '';
    if (searchInput) searchInput.value = '';
    state.sort = 'updated';
    if (sortSelect) sortSelect.value = 'updated';

    form.reset();
    if (noteCount) noteCount.textContent = `0/${NOTE_MAX}`;

    closeDrawer();
    render();

    const newRow = rowsBody?.querySelector<HTMLTableRowElement>(`[data-id="${CSS.escape(broker.id)}"]`);
    newRow?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

    window.setTimeout(() => {
      delete form.dataset.submitting;
    }, 350);

    toast(`${broker.broker} added to your requests`);
  });

  /* ---------- initial paint ---------- */

  applyCompact();
  if (sortSelect) sortSelect.value = state.sort;
  render();
}
