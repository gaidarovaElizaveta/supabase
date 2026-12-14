/**
 * Адаптер: Telegram Bot API (исходящие вызовы).
 * Документация: https://core.telegram.org/bots/api
 */
import { HttpError, requestJson } from './httpClient.ts';

export interface BotCommand {
  command: string;
  description: string;
}

export interface WebhookInfo {
  url: string;
  pending_update_count: number;
  last_error_message?: string;
}

export interface SetWebhookParams {
  url: string;
  secret_token: string;
  allowed_updates?: string[];
  max_connections?: number;
  drop_pending_updates?: boolean;
}

export type TelegramClient = ReturnType<typeof createTelegramClient>;

export function createTelegramClient({ token, timeoutMs }: { token: string; timeoutMs: number }) {
  const baseUrl = `https://api.telegram.org/bot${token}`;

  async function call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    try {
      const data = await requestJson(`${baseUrl}/${method}`, { method: 'POST', body: params, timeoutMs });
      return data.result as T;
    } catch (err) {
      // У Telegram в description понятная причина ("chat not found", "bad webhook: ...").
      if (err instanceof HttpError && err.data?.description) err.message = `Telegram ${method}: ${err.data.description}`;
      throw err;
    }
  }

  return {
    sendMessage: (chatId: number, text: string, extra: Record<string, unknown> = {}) =>
      call('sendMessage', {
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        ...extra,
      }),
    /** Фото по URL: Telegram сам скачивает картинку и показывает её в чате. */
    sendPhoto: (chatId: number, photoUrl: string, extra: Record<string, unknown> = {}) =>
      call('sendPhoto', { chat_id: chatId, photo: photoUrl, ...extra }),
    getMe: () => call<{ username: string }>('getMe'),
    setWebhook: (params: SetWebhookParams) => call<boolean>('setWebhook', { ...params }),
    getWebhookInfo: () => call<WebhookInfo>('getWebhookInfo'),
    setMyCommands: (commands: BotCommand[]) => call<boolean>('setMyCommands', { commands }),
  };
}
