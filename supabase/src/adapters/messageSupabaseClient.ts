/**
 * Адаптер: таблица public.telegram_messages через SDK supabase-js (способ 3).
 *
 *   адаптер → supabase-js → HTTP → Kong (/rest/v1) → PostgREST → SQL → Postgres
 *
 * SQL здесь нет: запрос собирается вызовами методов (.from().select().eq()…), SDK превращает их
 * в HTTP-запрос к PostgREST, а тот — в SQL. Значения уходят данными запроса, а не текстом SQL.
 *
 * Клиент (createClient) создаёт Edge Function и передаёт сюда: общий код не импортирует пакеты,
 * только их типы. Тип Database сгенерирован по схеме (`supabase gen types typescript`), поэтому
 * `deno check` ловит опечатку в имени таблицы или колонки до запуска.
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.1';
import type { Database } from '../shared/database.types.ts';
import { ErrorCode, ExternalServiceError } from '../shared/errors.ts';
import type { ChatMessage, StoredChatMessage } from '../shared/models.ts';

export type MessagesDbClient = SupabaseClient<Database>;
type Row = Database['public']['Tables']['telegram_messages']['Row'];

const TABLE = 'telegram_messages';
const COLUMNS = 'chat_id, message_id, username, first_name, last_name, text, sent_at, created_at';

export function createMessageSupabaseClient({ client, timeoutMs }: { client: MessagesDbClient; timeoutMs: number }) {
  return {
    /** true — записано; false — сообщение (chatId, messageId) уже было, оно не перезаписывается. */
    async create(m: ChatMessage): Promise<boolean> {
      // upsert + ignoreDuplicates = insert … on conflict (chat_id, message_id) do nothing.
      // .select() возвращает только вставленные строки: [] — значит, такое сообщение уже было.
      const { data, error } = await run(() =>
        client
          .from(TABLE)
          .upsert(
            {
              chat_id: m.chatId,
              message_id: m.messageId,
              username: m.username,
              first_name: m.firstName,
              last_name: m.lastName,
              text: m.text,
              sent_at: m.sentAt.toISOString(),
            },
            { onConflict: 'chat_id,message_id', ignoreDuplicates: true },
          )
          .select('message_id')
          .abortSignal(AbortSignal.timeout(timeoutMs))
      );
      if (error) throw unavailable(error.message, error);
      return (data ?? []).length > 0;
    },

    /** Последние сообщения чата, новые сначала. */
    async latest(chatId: number, limit: number): Promise<StoredChatMessage[]> {
      // Пока нет await, запрос только собирается (query builder); уходит он в момент await.
      const { data, error } = await run(() =>
        client
          .from(TABLE)
          .select(COLUMNS)
          .eq('chat_id', chatId)
          .order('sent_at', { ascending: false })
          .order('message_id', { ascending: false })
          .limit(limit)
          .abortSignal(AbortSignal.timeout(timeoutMs))
      );
      if (error) throw unavailable(error.message, error);
      return (data ?? []).map(toStoredMessage);
    },
  };
}

/**
 * SDK не бросает исключений на ошибки базы — возвращает { data, error }. Но сбой сети или таймаут
 * может вылететь исключением: переводим и его в DATABASE_UNAVAILABLE.
 */
async function run<T>(query: () => PromiseLike<T>): Promise<T> {
  try {
    return await query();
  } catch (err) {
    throw unavailable((err as Error)?.message ?? String(err), err);
  }
}

function toStoredMessage(row: Row): StoredChatMessage {
  return {
    chatId: row.chat_id,
    messageId: row.message_id,
    username: row.username,
    firstName: row.first_name,
    lastName: row.last_name,
    text: row.text,
    sentAt: date(row.sent_at),
    createdAt: date(row.created_at),
  };
}

function date(value: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw unavailable(`unexpected timestamp ${value}`);
  return d;
}

function unavailable(details: string, cause?: unknown) {
  return new ExternalServiceError(ErrorCode.DATABASE_UNAVAILABLE, { cause, details: `Supabase: ${details}` });
}
