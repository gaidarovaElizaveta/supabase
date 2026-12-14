/**
 * Webhook dev-бота: говорит Telegram, куда слать сообщения — на адрес туннеля.
 *
 * Регистрирует только если адрес изменился (или с флагом --force), чтобы не дёргать
 * Telegram зря. Сама регистрация — та же функция registerWebhook, что и в проде
 * (Edge Function set-webhook): тот же secret_token, allowed_updates и меню команд.
 *
 * Токен и секрет берутся из supabase/functions/.env.local — то есть это ВСЕГДА dev-бот.
 *
 *   deno task dev:webhook           — зарегистрировать, если адрес изменился
 *   deno task dev:webhook --force   — зарегистрировать в любом случае
 *                                     (например, после смены WEBHOOK_SECRET)
 */
import { createTelegramClient } from '../../supabase/src/adapters/telegramClient.ts';
import { loadConfig } from '../../supabase/src/config.ts';
import { registerWebhook } from '../../supabase/src/presentation/telegram/webhookSetup.ts';
import { fail, log, readEnvFile, readState, WEBHOOK_PATH } from './lib.ts';

export async function ensureWebhook(tunnelUrl: string, { force = false } = {}): Promise<void> {
  let config;
  try {
    config = loadConfig(await readEnvFile());
  } catch (err) {
    fail(`supabase/functions/.env.local: ${(err as Error).message}`);
  }

  const telegram = createTelegramClient({ token: config.telegramToken, timeoutMs: config.httpTimeoutMs });
  const url = `${tunnelUrl}${WEBHOOK_PATH}`;

  try {
    const current = await withRetry(() => telegram.getWebhookInfo());
    if (current.url === url && !force) {
      log.ok(`webhook уже указывает на туннель, не трогаем: ${url}`);
      return;
    }

    const result = await withRetry(() => registerWebhook({ telegram, url, secret: config.webhookSecret }));
    log.ok(`webhook зарегистрирован: ${result.url}`);
    log.info(`(был: ${result.previousUrl || 'не задан'})`);
  } catch (err) {
    // Текст ошибки fetch содержит полный адрес запроса — а в нём токен бота
    // (https://api.telegram.org/bot<TOKEN>/...). Поэтому печатаем только очищенные сообщения.
    fail(
      `Telegram API недоступен: ${redact(describe(err), config.telegramToken)}`,
      'Проверьте интернет/VPN и повторите: deno task dev:webhook',
    );
  }
}

/** Одна повторная попытка через 2 секунды: соединение с api.telegram.org иногда рвётся. */
async function withRetry<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    return await call();
  }
}

/** Сообщение ошибки вместе с цепочкой причин (cause), без стека. */
function describe(err: unknown): string {
  const parts: string[] = [];
  for (let e = err; e instanceof Error; e = e.cause) parts.push(e.message);
  return parts.join(' ← ');
}

function redact(text: string, token: string): string {
  return text.replaceAll(token, '***').replace(/bot\d+:[A-Za-z0-9_-]+/g, 'bot***');
}

if (import.meta.main) {
  log.step('Webhook dev-бота');
  const tunnelUrl = await readState('tunnel.url');
  if (!tunnelUrl) fail('Туннель не открыт', 'Сначала: deno task dev:tunnel (или deno task dev:start)');
  await ensureWebhook(tunnelUrl, { force: Deno.args.includes('--force') });
}
