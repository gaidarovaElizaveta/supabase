/**
 * Обработчик Edge Function messages — только HTTP. Ни SQL, ни бизнес-правил здесь нет.
 *
 *   GET  /messages?chat_id=<id>&limit=<1..100>   → listMessages (UC-8)
 *   POST /messages  {chat_id, message_id, username?, first_name?, last_name?, text?, sent_at}  → saveMessage (UC-7)
 *
 * Здесь: метод, `Authorization: Bearer <WEBHOOK_SECRET>`, content-type, лимит тела, JSON,
 * формат полей (snake_case, Unix-время → Date) и ответ: модель → JSON, код ошибки → HTTP-статус и текст.
 */
import type { MessageService, SaveMessageInput } from '../../src/messageService.ts';
import { AppError, ErrorCode, ExternalServiceError, ValidationError } from '../../src/shared/errors.ts';
import type { Logger } from '../../src/shared/logger.ts';
import type { ChatMessage, StoredChatMessage } from '../../src/shared/models.ts';
import { type Handler, isValidSecret, json, methodNotAllowed } from './http.ts';

export function createMessagesHandler({ secret, messages, logger, maxBodyBytes }: {
  secret: string;
  /** null — нет SUPABASE_URL или SUPABASE_SERVICE_ROLE_KEY: функция отвечает 500 configuration. */
  messages: MessageService | null;
  logger: Logger;
  maxBodyBytes: number;
}): Handler {
  return async function messagesHandler(req) {
    if (req.method !== 'GET' && req.method !== 'POST') return methodNotAllowed('GET, POST');

    const auth = req.headers.get('authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length) : null;
    if (!(await isValidSecret(token, secret))) {
      logger.warn('messages: неверный или отсутствующий Authorization');
      return json({ error: 'unauthorized' }, 401);
    }
    if (!messages) return json({ error: 'configuration' }, 500);

    try {
      if (req.method === 'GET') {
        const params = new URL(req.url).searchParams;
        const list = await messages.listMessages({
          chatId: integerParam(params.get('chat_id'), 'chatId') ?? invalid('chatId'),
          limit: integerParam(params.get('limit'), 'limit'),
        });
        return json({ messages: list.map(toJson) });
      }

      if (!req.headers.get('content-type')?.startsWith('application/json')) {
        return json({ error: 'unsupported_media_type' }, 415);
      }
      if (Number(req.headers.get('content-length') ?? 0) > maxBodyBytes) return json({ error: 'payload_too_large' }, 413);
      const raw = await req.text();
      if (new TextEncoder().encode(raw).length > maxBodyBytes) return json({ error: 'payload_too_large' }, 413);

      const { created, message } = await messages.saveMessage(toSaveInput(parseJson(raw)));
      // 201 — записали; 200 — такое сообщение уже было (повторный POST безопасен).
      return json({ created, message: toJson(message) }, created ? 201 : 200);
    } catch (err) {
      return errorResponse(err, logger);
    }
  };
}

// ── Запрос → вход юзкейса ────────────────────────────────────────────

const invalid = (field: string): never => {
  throw new ValidationError(ErrorCode.MESSAGE_FIELD_INVALID, { data: { field } });
};

/** null — параметра нет. */
function integerParam(raw: string | null, field: string): number | null {
  if (raw === null) return null;
  return /^-?\d{1,16}$/.test(raw) ? Number(raw) : invalid(field);
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return invalid('body');
  }
}

function toSaveInput(body: unknown): SaveMessageInput {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) invalid('body');
  const b = body as Record<string, unknown>;
  const number = (key: string, field: string) => (typeof b[key] === 'number' ? b[key] as number : invalid(field));
  const text = (key: string, field: string) =>
    b[key] == null ? null : typeof b[key] === 'string' ? b[key] as string : invalid(field);

  return {
    chatId: number('chat_id', 'chatId'),
    messageId: number('message_id', 'messageId'),
    username: text('username', 'username'),
    firstName: text('first_name', 'firstName'),
    lastName: text('last_name', 'lastName'),
    text: text('text', 'text'),
    sentAt: toDate(b.sent_at),
  };
}

/** sent_at: Unix-время в секундах (как поле date у Telegram) или строка ISO 8601. */
function toDate(v: unknown): Date {
  if (typeof v === 'number' && Number.isFinite(v)) return new Date(v * 1000);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v);
  return invalid('sentAt');
}

// ── Результат → ответ ────────────────────────────────────────────────

function toJson(m: ChatMessage | StoredChatMessage) {
  return {
    chat_id: m.chatId,
    message_id: m.messageId,
    username: m.username,
    first_name: m.firstName,
    last_name: m.lastName,
    text: m.text,
    sent_at: m.sentAt.toISOString(),
    ...('createdAt' in m && { created_at: m.createdAt.toISOString() }),
  };
}

/** chatId → chat_id: в ответе поля называются так же, как в запросе. */
const apiField = (field: string) => field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

const HINTS: Record<string, (max?: string) => string> = {
  body: () => 'ожидается JSON-объект',
  chat_id: () => 'целое число, не 0',
  message_id: () => 'целое положительное число',
  sent_at: () => 'Unix-время в секундах или строка ISO 8601',
  limit: (max) => `целое число от 1 до ${max ?? 100}`,
};
const textHint = (max?: string) => (max ? `строка не длиннее ${max} символов` : 'строка или null');

function errorResponse(err: unknown, logger: Logger): Response {
  if (err instanceof ValidationError) {
    const field = apiField(err.data.field ?? 'body');
    const hint = (HINTS[field] ?? textHint)(err.data.max);
    return json({ error: 'bad_request', field, message: field === 'body' ? hint : `${field}: ${hint}` }, 400);
  }
  // Текст ошибки драйвера (адрес базы, SQL) клиенту не отдаём — только в лог.
  if (err instanceof ExternalServiceError) {
    logger.error('messages: база недоступна:', err);
    return json({ error: 'database' }, 503);
  }
  logger.error(`messages: ${err instanceof AppError ? 'необработанный код ошибки' : 'непредвиденная ошибка'}:`, err);
  return json({ error: 'internal' }, 500);
}
