/**
 * Client logic for /account — the removal workspace.
 *
 * Talks only to the same-origin `/api/*` routes in `src/worker.ts`.
 * Everything rendered from server data uses `textContent` (never innerHTML).
 *
 * The wording of the request emails and the AI prompt lives in
 * `src/lib/removal-prompt.ts` so it can be edited without touching this file.
 */

import { buildAiPrompt, buildRequestEmail } from '@/lib/removal-prompt';

type Kind = 'name' | 'email' | 'phone' | 'username' | 'location';
type Status = 'to_send' | 'sent' | 'confirmed' | 'not_found' | 'needs_attention';
type AuthMode = 'register' | 'login';

interface Identifier {
  id: string;
  kind: Kind;
  value: string;
  created_at: string;
}

interface RequestItem {
  id: string;
  brokerId: string;
  broker: string;
  category: string;
  coverage: string;
  status: Status;
  note: string;
  createdAt: string;
  updatedAt: string;
}

interface Workspace {
  user: { email: string; displayName: string; createdAt: string };
  identifiers: Identifier[];
  requests: RequestItem[];
  summary: Record<Status | 'total', number>;
  registrySize: number;
}

type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string; field?: string };

/* ------------------------------------------------------------------ */
/* Labels                                                              */
/* ------------------------------------------------------------------ */

const KIND_LABELS: Record<Kind, string> = {
  name: 'Name',
  email: 'Email',
  phone: 'Phone',
  username: 'Username',
  location: 'Location',
};

const KIND_PLACEHOLDERS: Record<Kind, string> = {
  name: 'e.g. Alex Rivera',
  email: 'e.g. alex@example.com',
  phone: 'e.g. +1 555 010 0199',
  username: 'e.g. alexr_92',
  location: 'e.g. Portland, Oregon',
};

const KIND_MAX_LENGTH: Record<Kind, number> = { name: 80, email: 254, phone: 24, username: 60, location: 80 };

const KIND_INPUTMODE: Record<Kind, string> = {
  name: 'text',
  email: 'email',
  phone: 'tel',
  username: 'text',
  location: 'text',
};

const STATUS_ORDER: Status[] = ['to_send', 'sent', 'confirmed', 'not_found', 'needs_attention'];

const STATUS_LABELS: Record<Status, string> = {
  to_send: 'To send',
  sent: 'Sent · awaiting reply',
  confirmed: 'Confirmed removed',
  not_found: 'No listing found',
  needs_attention: 'Needs attention',
};

const STATUS_SHORT: Record<Status, string> = {
  to_send: 'To send',
  sent: 'Sent',
  confirmed: 'Confirmed',
  not_found: 'No listing',
  needs_attention: 'Needs attention',
};

const CATEGORY_LABELS: Record<string, string> = {
  'people-search': 'People search',
  marketing: 'Marketing',
  risk: 'Risk & credit',
  recruitment: 'Recruitment',
  financial: 'Financial',
};

const COVERAGE_LABELS: Record<string, string> = {
  automated: 'Automated opt-out',
  custom: 'Custom request',
  not_covered: 'Not covered',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const $ = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T | null =>
  root.querySelector<T>(selector);

function toast(message: string) {
  window.dispatchEvent(new CustomEvent<string>('app:toast', { detail: message }));
}

async function api<T>(
  path: string,
  options: { method?: string; body?: Record<string, unknown> } = {},
): Promise<ApiResult<T>> {
  const { method = 'GET', body } = options;
  try {
    const response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const data = (payload ?? {}) as { error?: unknown; field?: unknown };
      return {
        ok: false,
        status: response.status,
        error: typeof data.error === 'string' ? data.error : 'Something went wrong. Try again in a moment.',
        field: typeof data.field === 'string' ? data.field : undefined,
      };
    }

    return { ok: true, data: payload as T };
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'Cannot reach the server. Check your connection and try again.',
    };
  }
}

/* ------------------------------------------------------------------ */
/* Element references                                                  */
/* ------------------------------------------------------------------ */

const loadingEl = $('[data-loading]');
const authView = $('[data-auth-view]');
const workspaceView = $('[data-workspace-view]');

const authTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-auth-tab]'));
const authForm = $<HTMLFormElement>('[data-auth-form]');
const authTitle = $('[data-auth-title]');
const authSub = $('[data-auth-sub]');
const authError = $('[data-auth-error]');
const authSubmit = $<HTMLButtonElement>('[data-auth-submit]');
const emailInput = $<HTMLInputElement>('#acct-email');
const passwordInput = $<HTMLInputElement>('#acct-password');
const passwordHint = $('[data-password-hint]');

const identifierForm = $<HTMLFormElement>('[data-identifier-form]');
const identifierKind = $<HTMLSelectElement>('[data-identifier-kind]');
const identifierValue = $<HTMLInputElement>('[data-identifier-value]');
const identifierError = $('[data-identifier-error]');
const identifierSubmit = $<HTMLButtonElement>('[data-identifier-submit]');

const accountEmail = $('[data-account-email]');
const signOutButton = $<HTMLButtonElement>('[data-sign-out]');
const planCount = $('[data-plan-count]');
const planEmpty = $('[data-plan-empty]');
const planError = $('[data-plan-error]');
const buildPlanButton = $<HTMLButtonElement>('[data-build-plan]');
const planBody = $('[data-plan-body]');
const summaryEl = $('[data-summary]');
const filtersEl = $('[data-plan-filters]');
const requestList = $('[data-request-list]');
const noMatchEl = $('[data-plan-no-match]');
const planGap = $('[data-plan-gap]');
const planGapText = $('[data-plan-gap-text]');
const planGapButton = $<HTMLButtonElement>('[data-plan-gap-button]');
const aiCard = $('[data-ai-card]');
const aiCopy = $<HTMLButtonElement>('[data-ai-copy]');
const aiNote = $('[data-ai-note]');
const aiPrompt = $('[data-ai-prompt]');
const aiAfter = $('[data-ai-after]');

const deleteToggle = $<HTMLButtonElement>('[data-delete-toggle]');
const deleteForm = $<HTMLFormElement>('[data-delete-form]');
const deletePassword = $<HTMLInputElement>('#delete-password');
const deleteError = $('[data-delete-error]');
const deleteCancel = $<HTMLButtonElement>('[data-delete-cancel]');
const deleteSubmit = $<HTMLButtonElement>('[data-delete-submit]');

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

let workspace: Workspace | null = null;
let authMode: AuthMode = 'register';
let activeFilter: Status | 'all' = 'all';
let aiPromptText = '';
const expanded = new Set<string>();

/* ------------------------------------------------------------------ */
/* View switching                                                      */
/* ------------------------------------------------------------------ */

function setAuthError(message: string, field?: string) {
  if (authError) {
    authError.textContent = message;
    authError.hidden = !message;
  }
  for (const name of ['email', 'password']) {
    const wrap = authForm ? $(`[data-field="${name}"]`, authForm) : null;
    const input = wrap?.querySelector<HTMLInputElement>('input') ?? null;
    const isBad = Boolean(message) && field === name;
    wrap?.classList.toggle('has-error', isBad);
    if (input) {
      if (isBad) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
  }
}

function showAuth(message = '') {
  if (loadingEl) loadingEl.hidden = true;
  if (workspaceView) workspaceView.hidden = true;
  if (authView) authView.hidden = false;
  setAuthError(message);
}

function resetWorkspaceState() {
  workspace = null;
  activeFilter = 'all';
  aiPromptText = '';
  expanded.clear();

  if (aiCard) aiCard.hidden = true;
  if (deleteForm) deleteForm.hidden = true;
  if (deleteToggle) deleteToggle.setAttribute('aria-expanded', 'false');
  if (deletePassword) deletePassword.value = '';
  if (deleteError) {
    deleteError.textContent = '';
    deleteError.hidden = true;
  }
  if (identifierValue) {
    identifierValue.value = '';
    identifierValue.style.removeProperty('border-color');
  }
  if (identifierError) {
    identifierError.textContent = '';
    identifierError.hidden = true;
  }
  if (planError) {
    planError.textContent = '';
    planError.hidden = true;
  }
}

function showWorkspace(data: Workspace) {
  workspace = data;
  if (loadingEl) loadingEl.hidden = true;
  if (authView) authView.hidden = true;
  if (workspaceView) workspaceView.hidden = false;
  setAuthError('');
  renderWorkspace();
}

function handleSignedOut(message = '') {
  resetWorkspaceState();
  showAuth(message);
}

/* ------------------------------------------------------------------ */
/* Auth form                                                           */
/* ------------------------------------------------------------------ */

function setAuthMode(mode: AuthMode) {
  authMode = mode;
  for (const tab of authTabs) {
    const active = tab.dataset.authTab === mode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-pressed', String(active));
  }

  const register = mode === 'register';
  if (authTitle) authTitle.textContent = register ? 'Create your workspace' : 'Welcome back';
  if (authSub) {
    authSub.textContent = register
      ? 'One account per email. You can delete it and everything in it at any time.'
      : 'Sign in to open your removal plan and tracker.';
  }
  if (authSubmit) authSubmit.textContent = register ? 'Create account' : 'Sign in';
  if (passwordInput) {
    passwordInput.autocomplete = register ? 'new-password' : 'current-password';
    passwordInput.placeholder = register ? 'At least 8 characters' : 'Your password';
    if (register) passwordInput.setAttribute('minlength', '8');
    else passwordInput.removeAttribute('minlength');
  }
  if (passwordHint) passwordHint.hidden = !register;
  setAuthError('');
}

for (const tab of authTabs) {
  tab.addEventListener('click', () => {
    const mode = tab.dataset.authTab === 'login' ? 'login' : 'register';
    if (mode !== authMode) setAuthMode(mode);
  });
}

authForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!emailInput || !passwordInput || !authSubmit) return;

  const email = emailInput.value.trim();
  const password = passwordInput.value;
  const isRegister = authMode === 'register';

  if (!email) {
    setAuthError('Enter your email address.', 'email');
    emailInput.focus();
    return;
  }
  if (!EMAIL_RE.test(email)) {
    setAuthError('Enter a valid email address.', 'email');
    emailInput.focus();
    return;
  }
  if (!password) {
    setAuthError('Enter your password.', 'password');
    passwordInput.focus();
    return;
  }
  if (isRegister && password.length < 8) {
    setAuthError('Use a password with at least 8 characters.', 'password');
    passwordInput.focus();
    return;
  }

  setAuthError('');
  const idleLabel = authSubmit.textContent ?? '';
  authSubmit.disabled = true;
  authSubmit.textContent = isRegister ? 'Creating account…' : 'Signing in…';

  const result = await api<Workspace>(isRegister ? '/api/auth/register' : '/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });

  authSubmit.disabled = false;
  authSubmit.textContent = idleLabel;

  if (!result.ok) {
    setAuthError(result.error, result.field);
    if (result.field === 'password') passwordInput.focus();
    else if (result.field === 'email') emailInput.focus();
    return;
  }

  authForm.reset();
  setAuthMode('register');
  showWorkspace(result.data);
  toast(isRegister ? 'Account created. Add your first identifier below.' : 'Signed in.');
});

/* ------------------------------------------------------------------ */
/* Identifiers                                                         */
/* ------------------------------------------------------------------ */

function renderIdentifiers() {
  if (!workspace) return;
  const list = $('[data-identifier-list]');
  const empty = $('[data-identifier-empty]');
  if (!list) return;

  list.replaceChildren();
  for (const identifier of workspace.identifiers) {
    const item = document.createElement('li');
    item.className = 'acct-id-chip';

    const kind = document.createElement('span');
    kind.className = 'acct-id-chip-kind';
    kind.textContent = KIND_LABELS[identifier.kind] ?? identifier.kind;

    const value = document.createElement('span');
    value.className = 'acct-id-chip-value';
    value.textContent = identifier.value;
    value.title = identifier.value;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'acct-id-remove';
    remove.dataset.idRemove = identifier.id;
    remove.setAttribute('aria-label', `Remove ${identifier.value}`);
    remove.textContent = '×';

    item.append(kind, value, remove);
    list.append(item);
  }

  if (empty) empty.hidden = workspace.identifiers.length > 0;
}

function setIdentifierError(message: string) {
  if (identifierError) {
    identifierError.textContent = message;
    identifierError.hidden = !message;
  }
}

function syncIdentifierField() {
  if (!identifierKind || !identifierValue) return;
  const kind = identifierKind.value as Kind;
  identifierValue.placeholder = KIND_PLACEHOLDERS[kind] ?? '';
  identifierValue.maxLength = KIND_MAX_LENGTH[kind] ?? 80;
  identifierValue.inputMode = (KIND_INPUTMODE[kind] ?? 'text') as HTMLInputElement['inputMode'];
}

identifierKind?.addEventListener('change', () => {
  setIdentifierError('');
  syncIdentifierField();
});

identifierForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!identifierKind || !identifierValue || !identifierSubmit) return;

  const kind = identifierKind.value as Kind;
  const value = identifierValue.value.trim();
  if (value.length < 2) {
    setIdentifierError('Enter a little more detail.');
    identifierValue.focus();
    return;
  }

  setIdentifierError('');
  const idleLabel = identifierSubmit.textContent ?? 'Add';
  identifierSubmit.disabled = true;
  identifierSubmit.textContent = 'Adding…';

  const result = await api<Workspace>('/api/identifiers', { method: 'POST', body: { kind, value } });

  identifierSubmit.disabled = false;
  identifierSubmit.textContent = idleLabel;

  if (!result.ok) {
    if (result.status === 401) {
      handleSignedOut(result.error);
      return;
    }
    setIdentifierError(result.error);
    identifierValue.focus();
    return;
  }

  workspace = result.data;
  identifierValue.value = '';
  renderWorkspace();
  identifierValue.focus();
  toast('Added to your list.');
});

async function removeIdentifier(id: string) {
  const result = await api<Workspace>(`/api/identifiers/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!result.ok) {
    if (result.status === 401) {
      handleSignedOut(result.error);
      return;
    }
    toast(result.error);
    return;
  }
  workspace = result.data;
  renderWorkspace();
  toast('Removed from your list.');
}

/* ------------------------------------------------------------------ */
/* Plan, summary, filters, requests                                    */
/* ------------------------------------------------------------------ */

function renderSummary() {
  if (!workspace) return;
  const { summary } = workspace;

  if (summaryEl) {
    summaryEl.replaceChildren();
    for (const status of STATUS_ORDER) {
      const card = document.createElement('div');
      card.className = `acct-stat${status === 'to_send' ? ' is-accent' : ''}`;

      const value = document.createElement('p');
      value.className = 'acct-stat-value';
      value.textContent = String(summary[status] ?? 0);

      const label = document.createElement('p');
      label.className = 'acct-stat-label';
      label.textContent = STATUS_LABELS[status];

      card.append(value, label);
      summaryEl.append(card);
    }
  }

  if (filtersEl) {
    filtersEl.replaceChildren();
    const options: { key: Status | 'all'; label: string; count: number }[] = [
      { key: 'all', label: 'All', count: summary.total ?? 0 },
      ...STATUS_ORDER.map((status) => ({
        key: status,
        label: STATUS_SHORT[status],
        count: summary[status] ?? 0,
      })),
    ];

    for (const option of options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `pill-filter${activeFilter === option.key ? ' is-active' : ''}`;
      button.dataset.planFilter = option.key;
      button.setAttribute('aria-pressed', String(activeFilter === option.key));

      const label = document.createElement('span');
      label.textContent = option.label;

      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = String(option.count);

      button.append(label, count);
      filtersEl.append(button);
    }
  }
}

function todayLong(): string {
  return new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

function buildLetter(request: RequestItem): string {
  return buildRequestEmail(request.broker, workspace?.identifiers ?? [], todayLong());
}

function renderAiPrompt() {
  if (!workspace) return;

  const pending = workspace.requests.filter((request) => request.status === 'to_send');
  aiPromptText =
    pending.length > 0
      ? buildAiPrompt({
          today: todayLong(),
          identifiers: workspace.identifiers,
          pending,
          categoryLabels: CATEGORY_LABELS,
        })
      : '';

  if (aiCard) aiCard.hidden = workspace.requests.length === 0;
  if (aiPrompt) {
    aiPrompt.hidden = pending.length === 0;
    aiPrompt.textContent = aiPromptText;
    aiPrompt.scrollTop = 0;
  }
  if (aiCopy) aiCopy.hidden = pending.length === 0;
  if (aiAfter) aiAfter.hidden = pending.length === 0;
  if (aiNote) {
    aiNote.textContent =
      pending.length === 0
        ? 'No requests are marked “To send” right now. Set a request back to “To send” to include it in a new prompt.'
        : `Covers ${pending.length} ${pending.length === 1 ? 'request' : 'requests'} currently marked “To send”. The prompt is rebuilt whenever your identifiers or statuses change.`;
  }
}

async function copyPrompt() {
  if (!aiPromptText) return;
  try {
    await navigator.clipboard.writeText(aiPromptText);
    toast('Prompt copied. Paste it into your preferred AI assistant.');
  } catch {
    toast('Copy unavailable in this browser — select the prompt text and copy it manually.');
  }
}

aiCopy?.addEventListener('click', () => {
  void copyPrompt();
});

function letterHint(request: RequestItem): string {
  if (request.coverage === 'custom') {
    return `${request.broker} usually takes requests by email or a longer form rather than a simple opt-out page. Paste the letter there and keep a copy of what you sent.`;
  }
  return `Copy this into ${request.broker}'s own opt-out or privacy page, send it from an email you control, and keep the confirmation email you receive.`;
}

function renderRequests() {
  if (!workspace || !requestList) return;

  const visible =
    activeFilter === 'all'
      ? workspace.requests
      : workspace.requests.filter((request) => request.status === activeFilter);

  requestList.replaceChildren();
  if (noMatchEl) noMatchEl.hidden = visible.length > 0;

  for (const request of visible) {
    const item = document.createElement('li');
    item.className = 'acct-request';
    item.dataset.requestId = request.id;

    const main = document.createElement('div');
    main.className = 'acct-request-main';

    const info = document.createElement('div');
    info.className = 'min-w-0';

    const name = document.createElement('p');
    name.className = 'acct-request-name';
    name.textContent = request.broker;

    const meta = document.createElement('p');
    meta.className = 'acct-request-meta';
    const category = CATEGORY_LABELS[request.category] ?? request.category;
    const coverage = COVERAGE_LABELS[request.coverage] ?? request.coverage;
    meta.textContent = `${category} · ${coverage}`;

    info.append(name, meta);

    const actions = document.createElement('div');
    actions.className = 'acct-request-actions';

    const select = document.createElement('select');
    select.className = 'select acct-status-select';
    select.dataset.statusSelect = 'true';
    select.setAttribute('aria-label', `Status for ${request.broker}`);
    for (const status of STATUS_ORDER) {
      const option = document.createElement('option');
      option.value = status;
      option.textContent = STATUS_LABELS[status];
      if (status === request.status) option.selected = true;
      select.append(option);
    }

    const isOpen = expanded.has(request.id);
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'btn btn-quiet btn-sm';
    toggle.dataset.letterToggle = 'true';
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.textContent = isOpen ? 'Hide letter' : 'Letter';

    actions.append(select, toggle);
    main.append(info, actions);
    item.append(main);

    if (isOpen) {
      const letter = document.createElement('div');
      letter.className = 'acct-letter';

      const head = document.createElement('div');
      head.className = 'acct-letter-head';

      const headLabel = document.createElement('p');
      headLabel.className = 'micro';
      headLabel.textContent = 'Prepared letter';

      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'btn btn-primary btn-sm';
      copy.dataset.letterCopy = 'true';
      copy.textContent = 'Copy letter';

      head.append(headLabel, copy);

      const text = document.createElement('pre');
      text.className = 'acct-letter-text';
      text.textContent = buildLetter(request);

      const hint = document.createElement('p');
      hint.className = 'acct-fine';
      hint.textContent = letterHint(request);

      letter.append(head, text, hint);
      item.append(letter);
    }

    requestList.append(item);
  }
}

function renderPlan() {
  if (!workspace) return;

  const hasPlan = workspace.requests.length > 0;
  if (planEmpty) planEmpty.hidden = hasPlan;
  if (planBody) planBody.hidden = !hasPlan;
  if (hasPlan && planError) {
    planError.textContent = '';
    planError.hidden = true;
  }

  // Brokers added to the registry after the plan was built can be picked up here.
  const missing = Math.max(0, workspace.registrySize - workspace.requests.length);
  if (planGap) planGap.hidden = !hasPlan || missing === 0;
  if (planGapText) {
    planGapText.textContent = `${missing} of the ${workspace.registrySize} brokers in the registry are not in your plan yet.`;
  }

  if (!hasPlan) {
    aiPromptText = '';
    if (aiCard) aiCard.hidden = true;
    return;
  }

  renderSummary();
  renderRequests();
  renderAiPrompt();
}

function renderWorkspace() {
  if (!workspace) return;
  if (accountEmail) accountEmail.textContent = workspace.user.email;
  if (planCount) planCount.textContent = String(workspace.registrySize);
  renderIdentifiers();
  renderPlan();
}

/* ------------------------------------------------------------------ */
/* Plan actions                                                        */
/* ------------------------------------------------------------------ */

async function buildPlan(button: HTMLButtonElement, showInlineError: boolean) {
  if (planError) {
    planError.textContent = '';
    planError.hidden = true;
  }

  const idleLabel = button.textContent ?? 'Build my removal plan';
  button.disabled = true;
  button.textContent = 'Building your plan…';

  const result = await api<Workspace>('/api/plan', { method: 'POST' });

  button.disabled = false;
  button.textContent = idleLabel;

  if (!result.ok) {
    if (result.status === 401) {
      handleSignedOut(result.error);
      return;
    }
    if (showInlineError && planError) {
      planError.textContent = result.error;
      planError.hidden = false;
    } else {
      toast(result.error);
    }
    return;
  }

  workspace = result.data;
  activeFilter = 'all';
  renderWorkspace();
  toast('Removal plan ready — one request per broker.');
}

buildPlanButton?.addEventListener('click', () => {
  if (buildPlanButton) void buildPlan(buildPlanButton, true);
});

planGapButton?.addEventListener('click', () => {
  if (planGapButton) void buildPlan(planGapButton, false);
});

async function updateStatus(requestId: string, status: Status) {
  if (!workspace) return;
  const result = await api<Workspace>(`/api/requests/${encodeURIComponent(requestId)}`, {
    method: 'PATCH',
    body: { status },
  });

  if (!result.ok) {
    if (result.status === 401) {
      handleSignedOut(result.error);
      return;
    }
    toast(result.error);
    renderPlan();
    return;
  }

  workspace = result.data;
  renderPlan();
  toast('Status saved.');
}

/* ------------------------------------------------------------------ */
/* Workspace delegated events                                          */
/* ------------------------------------------------------------------ */

workspaceView?.addEventListener('click', (event) => {
  const target = event.target as Element | null;
  if (!target) return;

  const removeButton = target.closest<HTMLButtonElement>('[data-id-remove]');
  if (removeButton) {
    const id = removeButton.dataset.idRemove;
    if (id) void removeIdentifier(id);
    return;
  }

  const filterButton = target.closest<HTMLButtonElement>('[data-plan-filter]');
  if (filterButton) {
    const value = filterButton.dataset.planFilter ?? 'all';
    activeFilter = value === 'all' ? 'all' : (value as Status);
    renderPlan();
    const active = requestList?.closest('[data-plan-body]')?.querySelector<HTMLElement>(
      `[data-plan-filter="${activeFilter}"]`,
    );
    active?.focus();
    return;
  }

  const toggle = target.closest<HTMLButtonElement>('[data-letter-toggle]');
  if (toggle) {
    const item = toggle.closest<HTMLElement>('.acct-request');
    const id = item?.dataset.requestId;
    if (!id) return;
    if (expanded.has(id)) expanded.delete(id);
    else expanded.add(id);
    renderPlan();
    $<HTMLElement>(`[data-request-id="${id}"] [data-letter-toggle]`, workspaceView ?? document)?.focus();
    return;
  }

  const copy = target.closest<HTMLButtonElement>('[data-letter-copy]');
  if (copy) {
    const item = copy.closest<HTMLElement>('.acct-request');
    const text = item?.querySelector('.acct-letter-text')?.textContent ?? '';
    if (!text) return;
    void copyLetter(text);
  }
});

async function copyLetter(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Letter copied. Paste it into the broker’s form or email.');
  } catch {
    toast('Copy unavailable in this browser — select the letter text and copy it manually.');
  }
}

workspaceView?.addEventListener('change', (event) => {
  const target = event.target as HTMLSelectElement | null;
  if (!target || target.dataset.statusSelect !== 'true') return;
  const requestId = target.closest<HTMLElement>('.acct-request')?.dataset.requestId;
  if (!requestId) return;
  const status = target.value as Status;
  if (!STATUS_ORDER.includes(status)) return;
  void updateStatus(requestId, status);
});

/* ------------------------------------------------------------------ */
/* Sign out + delete account                                           */
/* ------------------------------------------------------------------ */

signOutButton?.addEventListener('click', async () => {
  if (!signOutButton) return;
  signOutButton.disabled = true;
  const result = await api<{ ok: true }>('/api/auth/logout', { method: 'POST' });
  signOutButton.disabled = false;

  if (!result.ok) {
    toast(result.error);
    return;
  }
  handleSignedOut();
  toast('Signed out.');
});

function closeDeleteForm(focusToggle = false) {
  if (deleteForm) deleteForm.hidden = true;
  if (deleteToggle) {
    deleteToggle.setAttribute('aria-expanded', 'false');
    if (focusToggle) deleteToggle.focus();
  }
  if (deletePassword) deletePassword.value = '';
  if (deleteError) {
    deleteError.textContent = '';
    deleteError.hidden = true;
  }
}

function setDeleteError(message: string) {
  if (deleteError) {
    deleteError.textContent = message;
    deleteError.hidden = !message;
  }
}

deleteToggle?.addEventListener('click', () => {
  if (!deleteForm) return;
  const open = deleteForm.hidden;
  if (open) {
    deleteForm.hidden = false;
    deleteToggle?.setAttribute('aria-expanded', 'true');
    deletePassword?.focus();
  } else {
    closeDeleteForm(true);
  }
});

deleteCancel?.addEventListener('click', () => closeDeleteForm(true));

deleteForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!deletePassword || !deleteSubmit) return;

  const password = deletePassword.value;
  if (!password) {
    setDeleteError('Enter your password to confirm.');
    deletePassword.focus();
    return;
  }

  setDeleteError('');
  const idleLabel = deleteSubmit.textContent ?? 'Delete permanently';
  deleteSubmit.disabled = true;
  deleteSubmit.textContent = 'Deleting…';

  const result = await api<{ ok: true }>('/api/account', { method: 'DELETE', body: { password } });

  deleteSubmit.disabled = false;
  deleteSubmit.textContent = idleLabel;

  if (!result.ok) {
    if (result.status === 401 && !result.field) {
      handleSignedOut(result.error);
      return;
    }
    setDeleteError(result.error);
    deletePassword.select();
    return;
  }

  closeDeleteForm();
  handleSignedOut();
  toast('Account and all its data deleted.');
});

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

async function init() {
  syncIdentifierField();
  const result = await api<Workspace>('/api/workspace');
  if (result.ok) {
    showWorkspace(result.data);
    return;
  }
  showAuth(result.status === 401 ? '' : result.error);
}

void init();
