/**
 * Регистрация webhook в Telegram — «договор»: Telegram получает URL и secret_token,
 * которым будет подписывать каждый запрос, и меню команд бота.
 * Вызывается из Edge Function set-webhook.
 *
 * Безопасно вызывать повторно: setWebhook и setMyCommands с теми же параметрами ничего
 * не ломают, накопившиеся обновления не сбрасываются (drop_pending_updates: false).
 */
import { BOT_COMMANDS } from './commandController.ts';

/** Вызовы Telegram, нужные для регистрации (их реализует adapters/telegramClient). */
export interface WebhookAdmin {
  setWebhook(params: {
    url: string;
    secret_token: string;
    allowed_updates: string[];
    max_connections: number;
    drop_pending_updates: boolean;
  }): Promise<unknown>;
  setMyCommands(commands: { command: string; description: string }[]): Promise<unknown>;
  getWebhookInfo(): Promise<{ url: string }>;
}

export interface WebhookRegistration {
  url: string;
  /** Адрес, который был у Telegram до вызова ("" — webhook не был задан). */
  previousUrl: string;
  /** true — адрес поменялся (например, переехали с Render на Supabase). */
  changed: boolean;
}

export async function registerWebhook({ telegram, url, secret }: {
  telegram: WebhookAdmin;
  url: string;
  secret: string;
}): Promise<WebhookRegistration> {
  if (new URL(url).protocol !== 'https:') throw new Error('Telegram принимает только https-адреса webhook');

  const { url: previousUrl } = await telegram.getWebhookInfo();
  await telegram.setWebhook({
    url,
    secret_token: secret,
    allowed_updates: ['message'], // получаем только то, что обрабатываем
    max_connections: 10,
    drop_pending_updates: false,
  });
  await telegram.setMyCommands(BOT_COMMANDS);
  return { url, previousUrl, changed: previousUrl !== url };
}
