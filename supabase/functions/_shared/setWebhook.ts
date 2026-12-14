/**
 * Обработчик Edge Function set-webhook: регистрирует webhook бота на адрес telegram-webhook.
 *
 * Защита: POST и заголовок `Authorization: Bearer <WEBHOOK_SECRET>` — без него любой мог бы
 * перерегистрировать webhook. verify_jwt выключен (config.toml), проверку делаем сами.
 * Повторный вызов безопасен: регистрирует тот же адрес и тот же секрет, ничего не сбрасывает.
 */
import type { WebhookRegistration } from '../../src/presentation/telegram/webhookSetup.ts';
import type { Logger } from '../../src/shared/logger.ts';
import { type Handler, isValidSecret, json, methodNotAllowed } from './http.ts';

export function createSetWebhookHandler({ secret, url, register, logger }: {
  secret: string;
  /** Адрес telegram-webhook; функция, т.к. без SUPABASE_URL адреса нет. */
  url: () => string;
  register: (url: string) => Promise<WebhookRegistration>;
  logger: Logger;
}): Handler {
  return async function setWebhook(req) {
    if (req.method !== 'POST') return methodNotAllowed('POST');

    const auth = req.headers.get('authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length) : null;
    if (!(await isValidSecret(token, secret))) {
      logger.warn('set-webhook: неверный или отсутствующий Authorization');
      return json({ ok: false, error: 'unauthorized' }, 401);
    }

    let target: string;
    try {
      target = url();
    } catch (err) {
      logger.error('set-webhook:', err);
      return json({ ok: false, error: 'configuration' }, 500);
    }

    try {
      const result = await register(target);
      logger.info(`Webhook зарегистрирован: ${result.url}${result.changed ? ` (был: ${result.previousUrl || 'не задан'})` : ''}`);
      return json({ ok: true, url: result.url, previous_url: result.previousUrl, changed: result.changed });
    } catch (err) {
      logger.error('Не удалось зарегистрировать webhook:', err);
      return json({ ok: false, error: 'telegram_error' }, 502);
    }
  };
}
