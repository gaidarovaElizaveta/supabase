/**
 * Edge Function messages — сообщения чатов Telegram в Postgres проекта (таблица telegram_messages).
 *
 *   curl "https://<ref>.supabase.co/functions/v1/messages?chat_id=123&limit=20" \
 *        -H "Authorization: Bearer $WEBHOOK_SECRET"
 *   curl -X POST https://<ref>.supabase.co/functions/v1/messages \
 *        -H "Authorization: Bearer $WEBHOOK_SECRET" -H "content-type: application/json" \
 *        -d '{"chat_id":123,"message_id":1,"first_name":"Иван","text":"Привет","sent_at":1766300000}'
 *
 * Здесь только сборка: клиент supabase-js → createMessageService (юзкейсы и адаптер) → HTTP-обработчик.
 * В базу функция ходит через PostgREST (способ 3: SDK поверх HTTP), а не прямым соединением.
 * SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY Supabase передаёт функциям сам (и в облаке, и в `functions serve`).
 * verify_jwt = false (config.toml): доступ проверяется по WEBHOOK_SECRET.
 */
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';
import { withConfig } from '../_shared/http.ts';
import { createMessagesHandler } from '../_shared/messages.ts';
import { createMessageService, type Database } from '../../src/messageService.ts';
import { logger } from '../../src/shared/logger.ts';

Deno.serve(
  withConfig(Deno.env.toObject(), (config) => {
    const { supabaseUrl, supabaseServiceRoleKey } = config;
    if (!supabaseUrl || !supabaseServiceRoleKey) {
      logger.error('✖ Ошибка конфигурации: не заданы SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY');
    }

    // Клиент живёт, пока жив инстанс функции. Сессия пользователя на сервере не нужна.
    const client = supabaseUrl && supabaseServiceRoleKey
      ? createClient<Database>(supabaseUrl, supabaseServiceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      : null;

    return createMessagesHandler({
      secret: config.webhookSecret,
      messages: client ? createMessageService({ client, timeoutMs: config.httpTimeoutMs }) : null,
      logger,
      maxBodyBytes: config.maxBodyBytes,
    });
  }),
);
