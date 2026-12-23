---
type: architecture
status: draft
system: AI Fullstack, неделя 3 - Telegram-бот на Supabase
summary: Edge Function messages — запись и чтение сообщений чатов Telegram в Postgres проекта Supabase через SDK supabase-js и PostgREST.
entities: [Edge Function messages, Postgres, PostgREST, supabase-js, таблица telegram_messages, UC-7 saveMessage, UC-8 listMessages]
answers:
  - что делает функция messages и как её вызвать
  - какие правила проверяются при записи и чтении сообщений
  - каким способом функция ходит в базу и почему не в хранимых функциях
  - что функция отвечает при неверном вводе и при недоступной базе
related: [architecture.md, security.md, 04-dog.md]
last_reviewed: 2026-12-21
---
# ТЗ: функция messages — сообщения в Postgres

## Summary

Первая работа бота с базой данных. Нужна Edge Function `messages`, которая сохраняет сообщения из чатов Telegram
в таблицу `public.telegram_messages` базы проекта Supabase и отдаёт последние сообщения чата. В базу ходит через
SDK `supabase-js`, который шлёт HTTP-запросы в PostgREST — REST-сервис Supabase рядом с базой (способ 3 из урока
«Три способа подключиться к Postgres из Edge-функции»). Команды бота не меняются: сам бот пока ничего в базу не пишет, функция — отдельный HTTP API.

## 1. Исходное состояние (AS IS)

- Три Edge Functions: `telegram-webhook`, `set-webhook`, `health`.
- База Postgres проекта Supabase есть (и в облаке, и в локальном стеке), но бот её не использует: таблиц нет.
- Всё состояние бота — в памяти инстанса функции (кеш валют, дедупликация `update_id`).

## 2. Цель (TO BE)

- Хранить сообщения чатов: кто написал, в каком чате, когда и что.
- Читать историю чата: последние N сообщений, новые сначала.
- Сохранить архитектуру проекта: HTTP — в Edge Function, правила — в юзкейсах, доступ к базе — в адаптере.

## 3. Участники

| Участник | Описание |
|---|---|
| Клиент API | Разработчик (`curl`), скрипт или будущий сервис. Знает `WEBHOOK_SECRET` |
| Функция `messages` | Наша система: Edge Function в проекте Supabase |
| PostgREST | REST API базы в стеке Supabase (`/rest/v1/…` за шлюзом Kong): превращает HTTP-запросы в SQL |
| Postgres | База проекта Supabase |

## 4. Пользовательские истории

- **US-1.** Как клиент API, я хочу отправить сообщение чата и знать, записалось ли оно.
- **US-2.** Как клиент API, я хочу повторно отправить то же сообщение и не получить дубль.
- **US-3.** Как клиент API, я хочу получить последние сообщения чата, новые сначала.
- **US-4.** Как клиент API, при неверных данных я хочу понять, какое поле не так.

## 5. Данные

Таблица `public.telegram_messages` — миграция [`supabase/migrations/20261221120000_create_telegram_messages.sql`](../../supabase/migrations/20261221120000_create_telegram_messages.sql).

| Колонка | Тип | Обязательна | Смысл |
|---|---|---|---|
| `chat_id` | `bigint` | да | ID чата; у групп отрицательный и длинный (`-100…`), в `int` не помещается |
| `message_id` | `bigint` | да | ID сообщения; уникален только внутри чата |
| `username` | `text` | нет | `@username` без «@»; есть не у всех |
| `first_name`, `last_name` | `text` | нет | имя и фамилия отправителя; фамилия в Telegram необязательна |
| `text` | `text` | нет | текст; `null` у фото, стикеров и т. п. |
| `sent_at` | `timestamptz` | да | когда отправлено (поле `date` у Telegram) |
| `created_at` | `timestamptz` | да, `default now()` | когда записано в базу |

- **Первичный ключ — `(chat_id, message_id)`**: в Telegram номер сообщения повторяется в разных чатах.
- Индекс `(chat_id, sent_at desc)` — для «последних сообщений чата».
- **RLS включён, политик нет**: с публичным ключом `anon` таблица через PostgREST закрыта. Функция ходит с ключом
  `service_role`, который RLS обходит, — поэтому этот ключ живёт только на сервере.

## 6. Функциональные требования

### FR-1. Доступ

- Только `Authorization: Bearer <WEBHOOK_SECRET>`, иначе `401 {"error":"unauthorized"}`. Секрет сравнивается
  за постоянное время, как у `set-webhook`. `verify_jwt = false` в `config.toml`.
- Методы — `GET` и `POST`, иначе `405`.

### FR-2. Записать сообщение (UC-7 saveMessage) — `POST /functions/v1/messages`

```json
{ "chat_id": -1001234567890, "message_id": 42, "username": "@ivan", "first_name": "Иван",
  "last_name": "Петров", "text": "Привет!", "sent_at": 1766300000 }
```

- `Content-Type: application/json`, тело ≤ 256 КБ (иначе `415` / `413`).
- `sent_at` — Unix-время в секундах (как `date` у Telegram) или строка ISO 8601.
- Правила (юзкейс): `chat_id` — целое, не 0; `message_id` — целое > 0; `username` ≤ 64, `first_name` и `last_name` ≤ 256,
  `text` ≤ 4096 символов; `sent_at` — настоящая дата. `@` в начале username убирается, пустые строки → `null`.
- Ответ: `201 {"created":true,"message":{…}}`. Повтор того же `(chat_id, message_id)` ничего не перезаписывает:
  `200 {"created":false,"message":{…}}` — в `message` присланные данные, а не сохранённая строка.

### FR-3. Последние сообщения чата (UC-8 listMessages) — `GET /functions/v1/messages?chat_id=…&limit=…`

- `chat_id` обязателен; `limit` — от 1 до 100, по умолчанию 20.
- Ответ: `200 {"messages":[{chat_id, message_id, username, first_name, last_name, text, sent_at, created_at}]}`,
  новые сначала. Даты — ISO 8601 в UTC.

### FR-4. Ошибки

| Ситуация | Ответ |
|---|---|
| Нет или чужой `Authorization` | `401 {"error":"unauthorized"}` |
| Неверное поле (формат или правило) | `400 {"error":"bad_request","field":"limit","message":"limit: целое число от 1 до 100"}` |
| Не JSON / не объект | `400`, `field: "body"` |
| Нет `SUPABASE_URL` или `SUPABASE_SERVICE_ROLE_KEY` | `500 {"error":"configuration"}` + строка `✖ Ошибка конфигурации` в лог |
| PostgREST или база недоступны, таймаут, SDK вернул `{ error }` | `503 {"error":"database"}`; подробности — только в лог |
| Непредвиденная ошибка | `500 {"error":"internal"}` + лог |

## 7. Решения дизайн-ревью

| № | Вопрос | Решение |
|---|---|---|
| M-1 | Где логика доступа к данным | **На стороне сервиса**, в адаптере `src/adapters/messageSupabaseClient.ts`. Хранимые функции и процедуры в базе не используем: логика на двух языках, её хуже видно на ревью и сложнее тестировать. В базе — только схема и ограничения (миграции) |
| M-2 | Как разделены слои | Edge Function — только HTTP и формат (snake_case, Unix-время → `Date`, код ошибки → статус). Юзкейсы UC-7/UC-8 — правила. Адаптер — запросы через SDK. Сборка — `src/messageService.ts` |
| M-3 | Пакет | `npm:@supabase/supabase-js` с точной версией (не моложе суток — так требует Deno). `createClient` вызывает только `functions/messages/index.ts`; адаптер импортирует из пакета лишь типы (`import type`), получает готовый клиент и тестируется на Node с подделкой |
| M-4 | SQL-инъекции | SQL в коде нет: значения уходят данными HTTP-запроса, PostgREST собирает из них параметризованный SQL |
| M-5 | Дубли | `upsert(…, { onConflict: 'chat_id,message_id', ignoreDuplicates: true })` = `on conflict do nothing`: повторный POST безопасен |
| M-6 | Доступ | `Bearer WEBHOOK_SECRET`, как у `set-webhook`: отдельного ключа пока нет |
| M-7 | Соединения | Своих соединений с базой у функции нет — пулом управляет PostgREST. Один клиент `supabase-js` на инстанс; таймаут запроса — 8 с (`abortSignal`), как у внешних API |
| M-8 | Права в базе | Ключ `service_role` обходит RLS и даёт доступ ко всем таблицам через PostgREST. Ограничить: ключ только на сервере, весь доступ — в одном адаптере. Более узкая роль — в «Planned evolution» |
| M-9 | Ответы бота | Юзкейсы UC-7/UC-8 не используют presenter'ы и Telegram: возвращают модель или кидают `AppError` |
| M-10 | Бот и база | `telegram-webhook` пока не сохраняет входящие сообщения: функция `messages` — отдельный API |
| M-11 | Способ доступа к базе | **SDK `supabase-js` поверх PostgREST** (способ 3) — стандарт экосистемы Supabase и курса. Раньше был прямой драйвер `pg` (способ 1); смена затронула только адаптер, сборку и конфиг — юзкейсы и HTTP не менялись |
| M-12 | Опечатки в таблицах и колонках | Типы схемы: `supabase gen types typescript --local > supabase/src/shared/database.types.ts` (повторять после каждой миграции), `createClient<Database>`; `npm run check` ловит неверное имя до запуска |

## 8. Нефункциональные требования

- Таймаут соединения с базой и запроса — 8 с; повторов нет.
- Секреты не попадают в ответы; логгер маскирует `SUPABASE_SERVICE_ROLE_KEY`.
- Локально нужен сервис PostgREST: `deno task dev:stack:start` его запускает (он не в списке `-x`).
- Работает и локально (`deno task dev:functions`, база в Docker), и в облаке — без изменения кода.

## 9. Критерии приёмки

| # | Проверка | Ожидается |
|---|---|---|
| AC-1 | `POST` без `Authorization` | `401` |
| AC-2 | `POST` с верными данными | `201`, строка появилась в `telegram_messages` |
| AC-3 | Тот же `POST` ещё раз | `200`, `created:false`, строк не прибавилось |
| AC-4 | `GET ?chat_id=…` | `200`, сообщения чата, новые сначала, не больше 20 |
| AC-5 | `GET ?chat_id=…&limit=500` | `400`, `field: "limit"` |
| AC-6 | `POST` с `text` длиннее 4096 | `400`, `field: "text"` |
| AC-7 | База остановлена | `503 {"error":"database"}`, подробности только в логе |

## 10. Выкатка

1. Таблица: локально — `supabase migration up --local`, в облаке — `supabase db push`.
2. Типы схемы после изменения таблицы: `supabase gen types typescript --local > supabase/src/shared/database.types.ts`, затем `npm run check`.
3. Функция: `npm run deploy` (вместе с остальными, `verify_jwt` из `config.toml`).
4. Проверка — AC-1…AC-4 через `curl` (примеры — в [README](../../README.md#функция-messages-postgres-через-supabase-js)).

**Локальный стек и версия PostgREST.** CLI берёт версию PostgREST из `supabase/.temp/rest-version` (её записывает
`supabase link` по облачному проекту). Если Docker-образа с такой версией нет (`postgrest:v17.1: not found`),
файл можно переименовать: CLI возьмёт свою версию по умолчанию. Файл локальный, в `.gitignore`.
