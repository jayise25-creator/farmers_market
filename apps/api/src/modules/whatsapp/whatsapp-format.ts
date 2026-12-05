/**
 * Pure helpers that translate between Meta WhatsApp Cloud API payloads and the
 * internal conversation engine (DemoService state machine).
 *
 * Meta limits (Cloud API):
 *  - text body: 4096 chars
 *  - interactive body: 1024 chars
 *  - reply buttons: max 3, title max 20 chars, id max 256 chars
 *  - list: max 10 rows, row title max 24 chars, row description max 72 chars,
 *    row id max 200 chars, list button label max 20 chars, section title max 24 chars
 */

export interface EngineButton {
  label: string;
  action: string;
}

export type OutboundPayload = Record<string, unknown>;

export type InboundKind =
  | 'text'
  | 'button'
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'unsupported';

export interface ParsedInboundMessage {
  messageId: string;
  from: string; // digits only, e.g. 919845012345
  profileName?: string;
  kind: InboundKind;
  text?: string;
  buttonAction?: string;
  mediaId?: string;
  mediaMimeType?: string;
  caption?: string;
}

const TEXT_LIMIT = 4096;
const INTERACTIVE_BODY_LIMIT = 1024;
const BUTTON_TITLE_LIMIT = 20;
const ROW_TITLE_LIMIT = 24;
const ROW_DESCRIPTION_LIMIT = 72;
const ROW_ID_LIMIT = 200;
const MAX_REPLY_BUTTONS = 3;
const MAX_LIST_ROWS = 10;

export const MEDIA_UPLOAD_HINT: Record<'en' | 'hi' | 'kn', string> = {
  en: '📎 *Tap the 📎 or 📷 icon below and send a photo or video of your crop in this chat.*',
  hi: '📎 *नीचे 📎 या 📷 आइकन दबाएं और इसी चैट में अपनी फसल का फोटो या वीडियो भेजें।*',
  kn: '📎 *ಕೆಳಗಿನ 📎 ಅಥವಾ 📷 ಐಕಾನ್ ಒತ್ತಿ ಮತ್ತು ಈ ಚಾಟ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಬೆಳೆಯ ಫೋಟೋ ಅಥವಾ ವಿಡಿಯೋ ಕಳುಹಿಸಿ.*',
};

/** Truncate by Unicode code points (keeps emoji intact). */
export function truncate(value: string, max: number): string {
  const chars = Array.from(value.trim());
  if (chars.length <= max) return chars.join('');
  return `${chars.slice(0, Math.max(1, max - 1)).join('')}…`;
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

/** Split long text into <= limit chunks, preferring paragraph/line boundaries. */
export function splitText(text: string, limit = TEXT_LIMIT): string[] {
  if (codePointLength(text) <= limit) return [text];
  const chunks: string[] = [];
  let current = '';
  for (const line of text.split('\n')) {
    const candidate = current ? `${current}\n${line}` : line;
    if (codePointLength(candidate) <= limit) {
      current = candidate;
      continue;
    }
    if (current) chunks.push(current);
    if (codePointLength(line) <= limit) {
      current = line;
    } else {
      const chars = Array.from(line);
      for (let i = 0; i < chars.length; i += limit) {
        chunks.push(chars.slice(i, i + limit).join(''));
      }
      current = '';
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Normalise any phone representation to digits only (Meta "to"/"from" format). */
export function toWhatsAppDigits(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) {
    return `91${digits}`;
  }
  return digits;
}

/** Internal storage format for real WhatsApp users: "+<digits>". */
export function toStoredPhone(waDigits: string): string {
  return `+${toWhatsAppDigits(waDigits)}`;
}

/**
 * Convert one engine message (text + buttons) into one or more Cloud API
 * message payloads. UPLOAD_MEDIA buttons are replaced by an instruction to
 * attach media natively, because WhatsApp users attach files directly.
 */
export function buildOutboundPayloads(
  to: string,
  text: string,
  buttons: EngineButton[] = [],
  locale: 'en' | 'hi' | 'kn' = 'en',
): OutboundPayload[] {
  const recipient = toWhatsAppDigits(to);
  const hasMediaOption = buttons.some((b) => b.action.startsWith('UPLOAD_MEDIA:'));
  const actionable = buttons
    .filter((b) => !b.action.startsWith('UPLOAD_MEDIA:'))
    .filter((b) => b.action.length <= ROW_ID_LIMIT)
    .slice(0, MAX_LIST_ROWS);

  const bodyText = hasMediaOption ? `${text}\n\n${MEDIA_UPLOAD_HINT[locale]}` : text;

  const base = { messaging_product: 'whatsapp', recipient_type: 'individual', to: recipient };

  if (actionable.length === 0) {
    return splitText(bodyText).map((chunk) => ({
      ...base,
      type: 'text',
      text: { body: chunk, preview_url: false },
    }));
  }

  const payloads: OutboundPayload[] = [];
  let interactiveBody = bodyText;
  if (codePointLength(bodyText) > INTERACTIVE_BODY_LIMIT) {
    for (const chunk of splitText(bodyText)) {
      payloads.push({ ...base, type: 'text', text: { body: chunk, preview_url: false } });
    }
    interactiveBody =
      locale === 'hi' ? '👇 नीचे से एक विकल्प चुनें:' : locale === 'kn' ? '👇 ಕೆಳಗಿನಿಂದ ಒಂದು ಆಯ್ಕೆ ಮಾಡಿ:' : '👇 Choose an option below:';
  }

  const fitsReplyButtons =
    actionable.length <= MAX_REPLY_BUTTONS &&
    actionable.every((b) => codePointLength(b.label.trim()) <= BUTTON_TITLE_LIMIT);

  if (fitsReplyButtons) {
    payloads.push({
      ...base,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: interactiveBody },
        action: {
          buttons: actionable.map((b) => ({
            type: 'reply',
            reply: { id: b.action, title: b.label.trim() },
          })),
        },
      },
    });
    return payloads;
  }

  const listButtonLabel = locale === 'hi' ? 'विकल्प देखें' : locale === 'kn' ? 'ಆಯ್ಕೆಗಳು' : 'Choose option';
  payloads.push({
    ...base,
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: interactiveBody },
      action: {
        button: truncate(listButtonLabel, BUTTON_TITLE_LIMIT),
        sections: [
          {
            title: truncate(locale === 'hi' ? 'विकल्प' : locale === 'kn' ? 'ಆಯ್ಕೆಗಳು' : 'Options', ROW_TITLE_LIMIT),
            rows: actionable.map((b) => {
              const label = b.label.trim();
              const row: Record<string, string> = {
                id: b.action,
                title: truncate(label, ROW_TITLE_LIMIT),
              };
              if (codePointLength(label) > ROW_TITLE_LIMIT) {
                row.description = truncate(label, ROW_DESCRIPTION_LIMIT);
              }
              return row;
            }),
          },
        ],
      },
    },
  });
  return payloads;
}

interface MetaWebhookBody {
  object?: string;
  entry?: Array<{
    changes?: Array<{
      field?: string;
      value?: {
        contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
        messages?: Array<Record<string, unknown>>;
        statuses?: Array<{
          id?: string;
          recipient_id?: string;
          status?: string;
          errors?: Array<{
            code?: number;
            title?: string;
            message?: string;
            error_data?: { details?: string };
          }>;
        }>;
      };
    }>;
  }>;
}

export interface ParsedWebhookStatus {
  providerMessageId: string;
  recipientId?: string;
  status: string;
  errorCode?: number;
  errorMessage?: string;
}

/** Extract async delivery statuses & Meta error codes (e.g. #131047 24h window closed). */
export function parseWebhookStatuses(body: unknown): ParsedWebhookStatus[] {
  const parsed = body as MetaWebhookBody;
  if (!parsed || parsed.object !== 'whatsapp_business_account') return [];

  const statuses: ParsedWebhookStatus[] = [];
  for (const entry of parsed.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const st of change.value?.statuses ?? []) {
        if (!st?.id || !st?.status) continue;
        const firstErr = st.errors?.[0];
        const details = firstErr?.error_data?.details ?? firstErr?.message ?? firstErr?.title;
        statuses.push({
          providerMessageId: st.id,
          recipientId: st.recipient_id,
          status: st.status,
          errorCode: firstErr?.code,
          errorMessage: details
            ? `${firstErr?.code ? `#${firstErr.code}: ` : ''}${details}`
            : undefined,
        });
      }
    }
  }
  return statuses;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Extract user messages from a Meta webhook body (status updates are ignored). */
export function parseInboundWebhook(body: unknown): ParsedInboundMessage[] {
  const parsed = body as MetaWebhookBody;
  if (!parsed || parsed.object !== 'whatsapp_business_account') return [];

  const results: ParsedInboundMessage[] = [];
  for (const entry of parsed.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value?.messages) continue;
      const contacts = value.contacts ?? [];
      for (const raw of value.messages) {
        const messageId = asString(raw.id);
        const from = asString(raw.from);
        if (!messageId || !from) continue;
        const type = asString(raw.type) ?? 'unsupported';
        const profileName = contacts.find((c) => c.wa_id === from)?.profile?.name ?? contacts[0]?.profile?.name;
        const base = { messageId, from: toWhatsAppDigits(from), profileName };

        if (type === 'text') {
          results.push({ ...base, kind: 'text', text: asString(asRecord(raw.text)?.body) ?? '' });
        } else if (type === 'interactive') {
          const interactive = asRecord(raw.interactive);
          const reply = asRecord(interactive?.button_reply) ?? asRecord(interactive?.list_reply);
          results.push({ ...base, kind: 'button', buttonAction: asString(reply?.id) });
        } else if (type === 'button') {
          // Quick-reply buttons on template messages
          const btn = asRecord(raw.button);
          results.push({ ...base, kind: 'button', buttonAction: asString(btn?.payload), text: asString(btn?.text) });
        } else if (type === 'image' || type === 'video' || type === 'audio' || type === 'document') {
          const media = asRecord(raw[type]);
          results.push({
            ...base,
            kind: type,
            mediaId: asString(media?.id),
            mediaMimeType: asString(media?.mime_type),
            caption: asString(media?.caption),
          });
        } else {
          results.push({ ...base, kind: 'unsupported' });
        }
      }
    }
  }
  return results;
}
