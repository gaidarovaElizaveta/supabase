# Данные · ER-диаграмма базы

Таблицы Postgres проекта Supabase в том виде, в каком их создают миграции `supabase/migrations/`. Источник правды — миграции;
эта диаграмма — их картинка. После новой миграции обновите и её.

Таблицы не связаны внешними ключами: обе ссылаются на чат Telegram по `chat_id`, но самого чата в базе нет — он живёт в Telegram.

```mermaid
---
title: "01-bot · ER · схема public"
---
erDiagram
  telegram_messages {
    bigint chat_id PK "ID чата Telegram, у групп отрицательный"
    bigint message_id PK "ID сообщения внутри чата"
    text username "без @, может быть null"
    text first_name
    text last_name
    text text "null для фото, стикеров"
    timestamptz sent_at "время из Telegram"
    timestamptz created_at "default now()"
  }

  message_log {
    bigint id PK "identity, тай-брейк сортировки"
    bigint chat_id UK "unique (chat_id, message_id)"
    bigint message_id UK "повтор Update не запишется"
    text role "CHECK: user или assistant"
    text first_name
    text last_name
    text username
    text text "not null; фото: [фото] URL"
    timestamptz sent_at "not null"
    timestamptz created_at "default now()"
  }
```

🖼 Картинка: [svg/1-er.svg](svg/1-er.svg)

| Таблица | Миграция | Кто пишет | Кто читает | Ограничения и индексы |
|---|---|---|---|---|
| `telegram_messages` | `20261221120000_create_telegram_messages.sql` | функция `messages`, `POST` (UC-7) | функция `messages`, `GET` (UC-8) | PK `(chat_id, message_id)`; индекс `(chat_id, sent_at desc)`; RLS включён, политик нет |
| `message_log` | `20261223090513_create_message_log.sql` | *план:* `telegram-webhook` — входящее и ответ бота (UC-9, [ТЗ 05-message-log](../../specs/05-message-log.md)) | *план:* `admin-chats`, `admin-messages` (UC-10, [контракт](../../api/admin-api.md)) | identity PK `id`; `message_log_role_check` — `role in ('user','assistant')`; `message_log_chat_message_key` — `unique (chat_id, message_id)`; индекс `(chat_id, sent_at desc)`; RLS включён, политик нет |

Почему так:

- **`(chat_id, message_id)`** — в Telegram `message_id` уникален только внутри чата. Повторная доставка того же Update
  упирается в `unique` и пропускается (`on conflict do nothing` / `upsert … ignoreDuplicates`).
- **`id` в `message_log`** нужен для устойчивого порядка страниц: `sent_at` с точностью до секунды, поэтому сортировка —
  `sent_at desc, id desc`.
- **`bigint`** — ID в Telegram выходят за 2^31; в JSON API отдаёт их строками, потому что они могут не влезть в число JavaScript (2^53).
- **RLS без политик** — с публичным anon-ключом таблицы закрыты; функции ходят с ключом `service_role`
  (см. [безопасность](../../specs/security.md)).

Назад: [C4 · Контейнеры](../c4/2-containers.md)
