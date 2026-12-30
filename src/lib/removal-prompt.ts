/**
 * All wording that goes out on the user's behalf lives in this file:
 *
 *   - REQUEST_SUBJECT + letterBodyLines() → the deletion-request email a broker
 *     receives (shown per broker on /account and embedded in the AI prompt)
 *   - buildAiPrompt()                     → the detailed prompt the user pastes
 *     into their preferred AI assistant (step 3 on /account)
 *
 * Plain strings only — no DOM, no network, no dependencies — so the wording can
 * be edited here without touching the logic in src/scripts/account.ts.
 *
 * Placeholders used inside the prompt's email template: {{BROKER}} and
 * [today's date] (replaced by the AI when it sends each email).
 */

export type PromptKind = 'name' | 'email' | 'phone' | 'username' | 'location';

export interface PromptIdentifier {
  kind: PromptKind;
  value: string;
}

export interface PromptGroup {
  label: string;
  items: string[];
}

export interface PromptBroker {
  broker: string;
  category: string;
  coverage: string;
}

export interface AiPromptInput {
  /** Human-readable date, e.g. "December 30, 2026". */
  today: string;
  /** Everything the user added in step 1 of /account. */
  identifiers: PromptIdentifier[];
  /** Requests currently marked "To send". */
  pending: PromptBroker[];
  /** Maps a broker category key to its display name. */
  categoryLabels: Record<string, string>;
}

export const REQUEST_SUBJECT = 'Request to delete my personal information and stop selling it';

/* ------------------------------------------------------------------ */
/* Identifiers                                                         */
/* ------------------------------------------------------------------ */

/** Label of each identifier group, in the order shown in emails and the prompt. */
const GROUP_LABELS: [PromptKind, string][] = [
  ['name', 'Full name'],
  ['email', 'Email address'],
  ['phone', 'Phone number'],
  ['username', 'Username or alias'],
  ['location', 'City or region'],
];

function values(identifiers: PromptIdentifier[], kind: PromptKind): string[] {
  return identifiers.filter((item) => item.kind === kind).map((item) => item.value);
}

export function identifierGroups(identifiers: PromptIdentifier[]): PromptGroup[] {
  return GROUP_LABELS.map(([kind, label]) => ({ label, items: values(identifiers, kind) }));
}

/**
 * The address every request email is sent from: the first email the user added
 * in step 1 (identifiers are stored in the order they were added). Returns ''
 * when the user has not added any email address yet.
 */
export function sendingAddress(identifiers: PromptIdentifier[]): string {
  return values(identifiers, 'email')[0] ?? '';
}

/**
 * The sender name shown in the From field: the first full name the user added
 * in step 1. Returns '' when no name has been added yet.
 */
export function sendingName(identifiers: PromptIdentifier[]): string {
  return values(identifiers, 'name')[0] ?? '';
}

/** Name + email line at the end of every request email. */
function signatureLines(identifiers: PromptIdentifier[]): string[] {
  const names = values(identifiers, 'name');
  const emails = values(identifiers, 'email');
  const usernames = values(identifiers, 'username');
  const signer = names[0] ?? emails[0] ?? usernames[0] ?? '';
  const lines: string[] = [];
  if (signer) lines.push(signer);
  if (emails[0] && emails[0] !== signer) lines.push(emails[0]);
  return lines;
}

/* ------------------------------------------------------------------ */
/* Email body (shared by the per-broker letter and the prompt template) */
/* ------------------------------------------------------------------ */

/**
 * Plain-text body of the request email. `broker` may be the literal
 * `{{BROKER}}` when the body is embedded as a template in the AI prompt.
 */
export function letterBodyLines(broker: string, identifiers: PromptIdentifier[]): string[] {
  const lines: string[] = [
    'To whom it may concern,',
    '',
    `I am writing to ask ${broker} to delete the personal information it holds about me, and to stop selling or sharing it. This is a request to delete my data and to opt out under the privacy laws that apply to me.`,
    '',
    'Please use the details below to find and remove every record that refers to me:',
    '',
  ];

  for (const group of identifierGroups(identifiers)) {
    if (group.items.length === 0) continue;
    lines.push(group.items.length > 1 ? `${group.label}s:` : `${group.label}:`);
    for (const item of group.items) lines.push(`  - ${item}`);
  }

  lines.push(
    '',
    'If you cannot delete a record because the law allows you to keep it, please tell me which record and why. Please confirm in writing when the deletion is complete.',
    '',
    'Sincerely,',
    ...signatureLines(identifiers),
  );

  return lines;
}

/** Full prepared letter for one broker: header, body and today's date. */
export function buildRequestEmail(broker: string, identifiers: PromptIdentifier[], today: string): string {
  return [
    `To: ${broker} — Privacy / opt-out team`,
    `Subject: ${REQUEST_SUBJECT}`,
    '',
    ...letterBodyLines(broker, identifiers),
    today,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* AI prompt                                                           */
/* ------------------------------------------------------------------ */

/**
 * Ultra-detailed prompt for whichever AI assistant the user prefers. It covers
 * every request still marked "To send". The assistant sends from the user's
 * own mailbox (or hands over drafts); the workspace itself sends nothing.
 */
export function buildAiPrompt(input: AiPromptInput): string {
  const { today, identifiers, pending, categoryLabels } = input;

  const fromEmail = sendingAddress(identifiers);
  const fromName = sendingName(identifiers);

  const detailLines = identifierGroups(identifiers)
    .filter((group) => group.items.length > 0)
    .map((group) => `- ${group.items.length > 1 ? `${group.label}s` : group.label}: ${group.items.join('; ')}`);

  const senderLines = [
    fromName
      ? `- Sender name: ${fromName}. Use exactly this name as the From display name on every email you send.`
      : '- No sender name is listed above. Before sending anything, ask me what name to use as the sender name and wait for my answer.',
    ...(fromEmail
      ? [
          `- Sending address: ${fromEmail}. Send every request from this address, and from no other.`,
          `- If you cannot send as ${fromEmail} (for example because no mailbox is connected yet), do not send from a different address. Ask me to connect it, or hand me ready-to-send drafts to send myself.`,
        ]
      : [
          '- No sending address is listed above. Before sending anything, ask me which email address to send from and wait for my answer. Never choose an address yourself.',
        ]),
  ];

  const brokerLines = pending.map((request, index) => {
    const category = categoryLabels[request.category] ?? request.category;
    const route =
      request.coverage === 'custom'
        ? 'custom request — usually by email or a longer form rather than a simple opt-out page'
        : 'automated opt-out — usually by email or a web opt-out form';
    return `${index + 1}. ${request.broker} (${category}; ${route})`;
  });

  const lines: string[] = [
    `Today's date: ${today}`,
    '',
    "You are my email assistant. Your job is to prepare and send formal personal-data deletion and opt-out requests to the data brokers listed below, from my own email account, and then report back to me. Work through every broker on the list, one at a time, and do not skip any without telling me why.",
    '',
    '## 1. Who I am',
    'These are the only details you may use in the requests:',
    ...detailLines,
    '',
    '### Sender (name and address)',
    ...senderLines,
    '',
    'Do not invent, guess or add any other personal information about me — no postal address, date of birth, government ID, account numbers or payment details. Do not attach documents.',
    '',
    '## 2. Before you send anything',
    "- For each broker, find that broker's own official privacy or data-deletion contact: an email address published on the broker's own website (for example privacy@ or support@ at the broker's own domain) or the URL of the opt-out form on the broker's own website.",
    "- Use only a contact you have verified on the broker's own website or in an email the broker sent me. Never send my details to a third-party address, a directory, a guessed address, or any address you cannot confirm belongs to that broker.",
    "- If you cannot verify a broker's official contact, or a broker accepts requests only through a web form, do not email that broker. Add it to your report with the form URL and the exact text I should paste.",
    '- If I have not connected an email account you can send from, do not pretend to send anything. Give me the verified recipient, the subject line and the full ready-to-send email for each broker.',
    '',
    '## 3. How to send each email',
    "- Send one separate email per broker. Never put two brokers in the same message and never CC one broker on another broker's email.",
    "- Send each email from the sending address in section 1 only, with the sender name from section 1 as the From display name.",
    "- Address each email to the broker's privacy team.",
    `- Subject line: "${REQUEST_SUBJECT}".`,
    "- Write the body from the template in section 5. Replace {{BROKER}} with the broker's name and [today's date] with the actual date you send it. Keep the rest of the wording and my details exactly as given.",
    '- Use plain text only: no attachments, no tracking pixels, no images.',
    '- If I ask you to confirm before sending, first show me the list of brokers, the recipient addresses you verified and the email text, wait for my go-ahead, then send them all.',
    '- After each send, record the date, the recipient and the message ID if you have it.',
    '',
    `## 4. Brokers to contact (${pending.length} ${pending.length === 1 ? 'request' : 'requests'})`,
    ...brokerLines,
    '',
    '## 5. Email template',
    '=== BEGIN TEMPLATE ===',
    ...letterBodyLines('{{BROKER}}', identifiers),
    "[today's date]",
    '=== END TEMPLATE ===',
    '',
    '## 6. What to report back',
    'When you are done, reply with:',
    '1. A markdown table with one row per broker: Broker | Contact used (email address or form URL) | How it was handled (Email sent / Form — I need to submit it / Contact not confirmed / Skipped) | Date sent | Notes.',
    '2. The exact text to paste and the link for any broker that needs a web form.',
    '3. Anything I must do myself: confirm my email address, prove my identity, or complete a verification step.',
    '',
    '## 7. What not to claim',
    '- Never tell me a broker has deleted my data or removed my listing unless the broker has confirmed it in writing. A deletion request only starts the process; brokers take time and may keep some records where the law allows.',
    "- Do not call the removal 'complete' or say 'everything removed'. Report only what you sent and what each broker replied.",
    '- Do not sign me up for paid services, newsletters or accounts on any broker website.',
  ];

  return lines.join('\n');
}
