-- Сообщения, которые пользователи присылают Telegram-боту.
-- В Telegram message_id уникален только внутри одного чата,
-- поэтому первичный ключ составной: (chat_id, message_id).

create table if not exists public.telegram_messages (
    chat_id     bigint       not null,              -- ID чата (у групп отрицательный, может не влезть в int)
    message_id  bigint       not null,              -- ID сообщения внутри чата
    username    text,                               -- @username без «@»; у многих пользователей его нет
    first_name  text,                               -- имя отправителя
    last_name   text,                               -- фамилия отправителя (необязательна в Telegram)
    text        text,                               -- текст сообщения; null для фото, стикеров и т. п.
    sent_at     timestamptz  not null,              -- дата отправки (поле date из Telegram, Unix-время)
    created_at  timestamptz  not null default now(),-- когда записали в базу

    constraint telegram_messages_pkey primary key (chat_id, message_id)
);

comment on table public.telegram_messages is 'Входящие сообщения Telegram-бота';

-- Быстрая выборка истории чата: последние сообщения сначала.
create index if not exists telegram_messages_chat_sent_at_idx
    on public.telegram_messages (chat_id, sent_at desc);

-- Схему public Supabase открывает через REST API. Включаем RLS без политик:
-- анонимный ключ таблицу не видит, а service_role (Edge Functions) RLS обходит.
alter table public.telegram_messages enable row level security;
