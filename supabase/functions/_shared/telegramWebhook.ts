/**
 * Обработчик Edge Function telegram-webhook: HTTP-запрос от Telegram → Update → общий код бота.
 *
 * Цепочка: метод → secret token → content-type → лимит тела → JSON → update_id → обработка → 200.
 * Секрет проверяется первым: тело чужих запросов даже не читается.
 */
import type { HandleUpdate } from '../../src/presentation/telegram/commandController.ts';
import type { TelegramUpdate } from '../../src/presentation/telegram/types.ts';
import type { Logger } from '../../src/shared/logger.ts';
import { type Handler, isValidSecret, methodNotAllowed, text } from './http.ts';

export const SECRET_HEADER = 'x-telegram-bot-api-secret-token';

/**
 * Защита от повторной обработки: Telegram может прислать тот же update_id повторно (ретрай),
 * а злоумышленник — переиграть перехваченный запрос. Память — в пределах инстанса функции.
 */
export function createUpdateDeduplicator(capacity = 1_000) {
  const seen = new Set<number>();
  return {
    /** true, если update_id уже обрабатывался. */
    isDuplicate(updateId: number): boolean {
      if (seen.has(updateId)) return true;
      seen.add(updateId);
      if (seen.size > capacity) seen.delete(seen.values().next().value!);
      return false;
    },
  };
}

export function createTelegramWebhookHandler({ secret, handleUpdate, logger, maxBodyBytes }: {
  secret: string;
  handleUpdate: HandleUpdate;
  logger: Logger;
  maxBodyBytes: number;
}): Handler {
  const dedup = createUpdateDeduplicator();

  return async function telegramWebhook(req) {
    if (req.method !== 'POST') return methodNotAllowed('POST');

    if (!(await isValidSecret(req.headers.get(SECRET_HEADER), secret))) {
      logger.warn('Отклонён webhook-запрос: неверный или отсутствующий secret token');
      return text('forbidden', 401);
    }
    if (!req.headers.get('content-type')?.startsWith('application/json')) {
      return text('unsupported media type', 415);
    }
    if (Number(req.headers.get('content-length') ?? 0) > maxBodyBytes) return text('payload too large', 413);

    const body = await req.text();
    if (new TextEncoder().encode(body).length > maxBodyBytes) return text('payload too large', 413);

    let update: TelegramUpdate;
    try {
      update = JSON.parse(body);
    } catch {
      return text('bad request', 400);
    }
    if (!Number.isSafeInteger(update?.update_id)) return text('bad request', 400);

    if (dedup.isDuplicate(update.update_id)) {
      logger.warn(`Повтор update_id=${update.update_id}, пропускаю`);
      return text('ok');
    }

    // Обрабатываем до ответа: после ответа инстанс Edge Function может быть остановлен.
    // Внешние API ограничены таймаутом 8 с, так что Telegram дождётся. Ошибка обработки — не повод
    // для ретрая Telegram (он прислал бы то же сообщение снова), поэтому всё равно 200.
    try {
      await handleUpdate(update);
    } catch (err) {
      logger.error(`Ошибка обработки update_id=${update.update_id}:`, err);
    }
    return text('ok');
  };
}
