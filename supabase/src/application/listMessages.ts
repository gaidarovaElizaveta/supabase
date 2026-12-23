/**
 * UC-8 listMessages — последние сообщения чата (функция messages, GET).
 * Правила:
 *   - chatId — целое число, не 0;
 *   - limit — от 1 до 100, по умолчанию 20; новые сообщения сначала.
 */
import type { StoredChatMessage } from '../shared/models.ts';
import { assertChatId, invalidField } from './saveMessage.ts';

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

export interface MessageReader {
  latest(chatId: number, limit: number): Promise<StoredChatMessage[]>;
}

export type ListMessages = (input: { chatId: number; limit?: number | null }) => Promise<StoredChatMessage[]>;

export function createListMessages({ messageReader }: { messageReader: MessageReader }): ListMessages {
  return async function listMessages({ chatId, limit }) {
    assertChatId(chatId);
    const n = limit ?? DEFAULT_LIMIT;
    if (!Number.isInteger(n) || n < 1 || n > MAX_LIMIT) throw invalidField('limit', { max: String(MAX_LIMIT) });
    return messageReader.latest(chatId, n);
  };
}
