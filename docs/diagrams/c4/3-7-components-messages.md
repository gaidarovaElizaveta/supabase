# C4 · Уровень 3 — Компоненты: UC-7, UC-8 «Сообщения в базе» (функция `messages`)

Какие компоненты участвуют в записи и чтении сообщений. В отличие от команд бота, здесь нет Telegram и presenter'ов:
Edge Function `messages` разбирает HTTP и сама собирает JSON-ответ, юзкейсы возвращают модель или кидают `AppError`.
В базу адаптер ходит через SDK `supabase-js`: тот шлёт HTTP-запрос в PostgREST, а PostgREST выполняет SQL
(способ 3 из урока «Три способа подключиться к Postgres из Edge-функции»).
Сплошные стрелки — правило зависимостей (Edge Function → application → adapters, все могут использовать shared).
ТЗ — [05-messages](../../specs/05-messages.md), сценарии — [UC-7](../../use-cases/6-messages-save.md),
[UC-8](../../use-cases/7-messages-list.md), [отказы](../../use-cases/8-messages-failure.md).

```mermaid
---
title: "01-bot · C4 уровень 3 · UC-7 saveMessage, UC-8 listMessages"
---
flowchart TB
  client(["`**Клиент API**`"])

  subgraph app["Edge Function messages · Deno"]
    direction TB
    entry["`**functions/messages/index.ts**
createClient‹Database›(SUPABASE_URL,
SUPABASE_SERVICE_ROLE_KEY) — npm:@supabase/supabase-js,
собирает сервис и обработчик`"]
    http["`**_shared/messages.ts**
только HTTP: Bearer → метод → JSON
snake_case ↔ модель, Unix-время → Date,
ValidationError → 400, ExternalServiceError → 503`"]
    root["`**src/messageService.ts**
composition root:
createMessageService({ client })`"]
    subgraph application["Application · supabase/src/application"]
      direction LR
      save["`**saveMessage.ts**
UC-7 · ID, длины, дата,
username без @, пустое → null`"]
      list["`**listMessages.ts**
UC-8 · chatId ≠ 0,
limit 1–100, по умолчанию 20`"]
    end
    subgraph adapters["Adapters · supabase/src/adapters"]
      repo["`**messageSupabaseClient.ts**
.from().upsert() / .select().eq().order()
SQL нет; типы — shared/database.types.ts;
{ error } или сбой → DATABASE_UNAVAILABLE`"]
    end
  end
  subgraph supa["Стек Supabase"]
    direction TB
    kong["`**Kong**
/rest/v1/*`"]
    rest["`**PostgREST**
HTTP → SQL`"]
    db[("`**Postgres**
telegram_messages`")]
  end

  client -- "`POST / GET /functions/v1/messages
[HTTPS, Bearer WEBHOOK_SECRET]`" --> http
  entry -- "client" --> root
  entry -- "сервис" --> http
  root -. "собирает" .-> save
  root -. "собирает" .-> list
  root -. "собирает" .-> repo
  http -- "saveMessage(input)" --> save
  http -- "listMessages({ chatId, limit })" --> list
  save -- "MessageWriter.create(m)" --> repo
  list -- "MessageReader.latest(chatId, limit)" --> repo
  repo -- "`HTTP /rest/v1/telegram_messages
[apikey service_role]`" --> kong
  kong --> rest
  rest -- "SQL" --> db

  classDef componentDb fill:#85bbf0,stroke:#ef6c00,stroke-width:4px,color:#000000
  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef store fill:#438dd5,stroke:#ef6c00,stroke-width:4px,color:#ffffff
  classDef container fill:#438dd5,stroke:#ef6c00,stroke-width:4px,color:#ffffff
  class entry,http,root,save,list,repo componentDb
  class client person
  class db store
  class kong,rest container
  style app fill:#ffffff,stroke:#444444,stroke-dasharray:6 4,color:#444444
  style application fill:#f3f8fd,stroke:#5d82a8,color:#2b4a6b
  style adapters fill:#f3f8fd,stroke:#5d82a8,color:#2b4a6b
  style supa fill:#ffffff,stroke:#444444,stroke-dasharray:6 4,color:#444444
```

🖼 Картинка: [svg/3-7-components-messages.svg](svg/3-7-components-messages.svg)

| Компонент | Знает | Не знает |
|---|---|---|
| `functions/messages/index.ts` | Пакет `supabase-js` (`createClient`), переменные окружения | Таблицу, правила, формат ответа |
| `_shared/messages.ts` | HTTP: заголовки, JSON, snake_case, Unix-время, статусы | Таблицу, SDK, правила (длины, пределы) |
| `saveMessage.ts`, `listMessages.ts` | Правила данных; интерфейсы `MessageWriter` / `MessageReader` | HTTP, SDK, базу |
| `messageSupabaseClient.ts` | Таблицу и колонки, методы SDK, `{ data, error }` | HTTP-запрос клиента API, бизнес-правила |

| Решение | Как |
|---|---|
| M-1, M-11 | Логика доступа к данным — на стороне сервиса, в адаптере; хранимых функций нет. Способ доступа — SDK поверх PostgREST |
| M-3 | Пакет `supabase-js` импортирует только точка входа; адаптер импортирует из него лишь типы и получает готовый клиент |
| M-12 | `supabase gen types typescript` → `database.types.ts`; `deno check` ловит опечатку в таблице или колонке до запуска |
| M-5 | `upsert(…, { ignoreDuplicates: true })` — дубль `(chat_id, message_id)` не перезаписывается |

Назад: [UC-6](3-6-components-dog.md) · Дальше: [Deployment — машина разработчика](4-1-deployment-local.md)
