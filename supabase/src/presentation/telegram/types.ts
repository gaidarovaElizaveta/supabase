/**
 * Минимальные типы Telegram Update — только поля, которые читает бот.
 * Полный формат: https://core.telegram.org/bots/api#update
 */
export interface TelegramMessage {
  message_id: number;
  text?: string;
  chat: { id: number; type: 'private' | 'group' | 'supergroup' | 'channel' };
  from?: { first_name?: string };
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
}
