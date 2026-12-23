-- Журнал переписки бота: сообщения пользователей и ответы бота в одной таблице.
-- ТЗ: docs/specs/05-message-log.md.
--
-- Роль автора хранится так же, как в API языковых моделей (массив messages с role),
-- чтобы потом передать историю чата ИИ без переделки:
--   user      — сообщение пользователя;
--   assistant — ответ бота.
-- Роль system (инструкции модели) появится вместе с ИИ — отдельной миграцией, расширяющей CHECK.

create table public.message_log (
    id          bigint       generated always as identity primary key,
    chat_id     bigint       not null,   -- ID чата Telegram (у групп отрицательный, в int может не влезть)
    message_id  bigint       not null,   -- ID сообщения в Telegram (у ответа бота — из ответа sendMessage/sendPhoto)
    role        text         not null,   -- user | assistant
    first_name  text,                    -- имя пользователя (для role = user)
    last_name   text,                    -- фамилия: в Telegram необязательна
    username    text,                    -- @username без «@»: есть не у всех
    text        text         not null,   -- текст; ответ-фото — «[фото] <адрес картинки>»
    sent_at     timestamptz  not null,   -- когда отправлено: пользователем (поле date) или ботом
    created_at  timestamptz  not null default now(),  -- когда записали в базу

    -- Только роли из API языковых моделей. Опечатка или другое значение — ошибка при записи, а не мусор в журнале.
    constraint message_log_role_check
        check (role in ('user', 'assistant')),

    -- Защита от дублей (FR-1.4). В Telegram сообщение однозначно определяет пара (chat_id, message_id):
    -- message_id уникален только внутри чата. Telegram может доставить тот же Update повторно —
    -- повторная вставка нарушит это ограничение, и бот пишет через
    -- upsert(…, { onConflict: 'chat_id,message_id', ignoreDuplicates: true }): дубль просто не записывается.
    constraint message_log_chat_message_key
        unique (chat_id, message_id)
);

comment on table public.message_log is
    'Журнал переписки бота: сообщения пользователей (user) и ответы бота (assistant)';
comment on column public.message_log.role is 'Автор: user | assistant — как роли в API языковых моделей';
comment on column public.message_log.message_id is 'ID сообщения Telegram; вместе с chat_id уникален (защита от повторной доставки)';
comment on column public.message_log.sent_at is 'Момент отправки сообщения, а не обработки ботом';

-- История диалога для админки и для ИИ: сообщения одного чата по времени.
create index message_log_chat_sent_at_idx
    on public.message_log (chat_id, sent_at desc);

-- Схема public открыта через REST API Supabase. RLS без политик: anon-ключ таблицу не видит,
-- Edge Functions ходят с service_role, который RLS обходит.
alter table public.message_log enable row level security;
