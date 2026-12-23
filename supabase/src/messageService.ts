/**
 * Composition root функции messages: собирает адаптер базы и юзкейсы UC-7, UC-8.
 *
 *   Edge Function (HTTP) → application (saveMessage, listMessages) → adapters (messageSupabaseClient)
 *     → supabase-js → PostgREST → Postgres
 *
 * Клиент supabase-js создаёт Edge Function (createClient) и передаёт сюда: общий код от пакетов не зависит.
 * Чтобы сменить способ доступа к базе, достаточно заменить адаптер здесь — юзкейсы и HTTP не меняются.
 */
import { createMessageSupabaseClient, type MessagesDbClient } from './adapters/messageSupabaseClient.ts';
import { createListMessages, type ListMessages } from './application/listMessages.ts';
import { createSaveMessage, type SaveMessage, type SaveMessageInput } from './application/saveMessage.ts';

export type { ListMessages, MessagesDbClient, SaveMessage, SaveMessageInput };
export type { Database } from './shared/database.types.ts';
export { DEFAULT_LIMIT, MAX_LIMIT } from './application/listMessages.ts';

export interface MessageService {
  saveMessage: SaveMessage;
  listMessages: ListMessages;
}

export function createMessageService({ client, timeoutMs }: { client: MessagesDbClient; timeoutMs: number }): MessageService {
  const messages = createMessageSupabaseClient({ client, timeoutMs });
  return {
    saveMessage: createSaveMessage({ messageWriter: messages }),   // UC-7
    listMessages: createListMessages({ messageReader: messages }), // UC-8
  };
}
