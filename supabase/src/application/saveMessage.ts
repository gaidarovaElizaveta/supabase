/**
 * UC-7 saveMessage — сохранить сообщение из чата Telegram (функция messages, POST).
 * Правила:
 *   - chatId — целое число, не 0 (у групп отрицательный); messageId — целое положительное;
 *   - username без «@»; пустые строки — это «нет значения» (null);
 *   - длины — с запасом над пределами Telegram (текст 4096, имя 64, username 32);
 *   - sentAt — настоящая дата;
 *   - повтор того же (chatId, messageId) ничего не перезаписывает: created = false.
 * Формат входа (JSON, Unix-время, snake_case) разбирает Edge Function, сюда приходят готовые значения.
 */
import { ErrorCode, ValidationError } from '../shared/errors.ts';
import type { ChatMessage } from '../shared/models.ts';

export const MAX_LENGTH = { username: 64, firstName: 256, lastName: 256, text: 4096 } as const;

export interface MessageWriter {
  /** true — записано; false — такое сообщение уже было. */
  create(message: ChatMessage): Promise<boolean>;
}

export interface SaveMessageInput {
  chatId: number;
  messageId: number;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  text?: string | null;
  sentAt: Date;
}

export interface SaveMessageResult {
  created: boolean;
  message: ChatMessage;
}

export type SaveMessage = (input: SaveMessageInput) => Promise<SaveMessageResult>;

export function createSaveMessage({ messageWriter }: { messageWriter: MessageWriter }): SaveMessage {
  return async function saveMessage(input) {
    const message = toChatMessage(input);
    return { created: await messageWriter.create(message), message };
  };
}

/** Ошибка в поле field (имя поля модели, например chatId). */
export function invalidField(field: string, extra: Record<string, string> = {}): ValidationError {
  return new ValidationError(ErrorCode.MESSAGE_FIELD_INVALID, { data: { field, ...extra } });
}

export function assertChatId(chatId: number): void {
  if (!Number.isSafeInteger(chatId) || chatId === 0) throw invalidField('chatId');
}

function toChatMessage(input: SaveMessageInput): ChatMessage {
  assertChatId(input.chatId);
  if (!Number.isSafeInteger(input.messageId) || input.messageId <= 0) throw invalidField('messageId');
  if (!(input.sentAt instanceof Date) || Number.isNaN(input.sentAt.getTime())) throw invalidField('sentAt');

  const username = optionalText(input.username, 'username');
  return {
    chatId: input.chatId,
    messageId: input.messageId,
    username: username?.replace(/^@/, '') || null,
    firstName: optionalText(input.firstName, 'firstName'),
    lastName: optionalText(input.lastName, 'lastName'),
    text: optionalText(input.text, 'text'),
    sentAt: input.sentAt,
  };
}

function optionalText(value: string | null | undefined, field: keyof typeof MAX_LENGTH): string | null {
  if (value == null || value === '') return null;
  if (value.length > MAX_LENGTH[field]) throw invalidField(field, { max: String(MAX_LENGTH[field]) });
  return value;
}
