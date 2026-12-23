# C4 · Уровень 2 — Контейнеры

Из каких отдельно запускаемых частей состоит система и как они общаются. Контейнер — то, что работает
или хранит данные само по себе: здесь это четыре Edge Functions, база Postgres и хранилище секретов в проекте Supabase.
Оранжевой рамкой отмечено новое по [ТЗ 05-messages](../../specs/05-messages.md): функция `messages` и база.

Чего на этой диаграмме нет и почему:
- **Общий код бота** (`supabase/src`) — не контейнер: он не запускается сам по себе, а при деплое упаковывается
  внутрь каждой функции. Его устройство — на уровне 3 ([компоненты](3-1-components-start.md)).
- **Supabase CLI** — инструмент на компьютере разработчика, а не часть системы. Он показан на
  [локальной deployment-диаграмме](4-1-deployment-local.md); как функции живут в облаке — на [production](4-2-deployment-production.md).

```mermaid
---
title: "01-bot · C4 уровень 2 · Контейнеры"
---
flowchart TB
  user(["`**Пользователь**
[Person]
Пишет боту команды в Telegram`"])

  dev(["`**Разработчик**
[Person]
Регистрирует webhook,
проверяет, что бот жив`"])

  client(["`**Клиент API**
[Person / скрипт]
Сохраняет и читает
сообщения чатов`"])

  telegram["`**Telegram**
[Software System, внешняя]
Доставляет сообщения боту,
принимает ответы и фото`"]

  subgraph system["01-bot · проект Supabase"]
    direction TB
    webhook["`**telegram-webhook**
[Container: Edge Function, Deno]
Проверяет secret token, разбирает Update,
выполняет юзкейсы UC-1…UC-6,
отправляет ответ и только потом отвечает 200`"]

    setwh["`**set-webhook**
[Container: Edge Function, Deno]
Регистрирует webhook и меню команд.
Доступ по Bearer WEBHOOK_SECRET`"]

    health["`**health**
[Container: Edge Function, Deno]
GET → 200 status ok.
Без секретов и внешних вызовов`"]

    messages["`**messages**
[Container: Edge Function, Deno + supabase-js]
UC-7 запись, UC-8 чтение сообщений.
Доступ по Bearer WEBHOOK_SECRET`"]

    rest["`**PostgREST**
[Container: REST API базы, за Kong /rest/v1]
HTTP-запросы → SQL`"]

    db[("`**Postgres**
[Container: база проекта Supabase]
telegram_messages; схема —
supabase/migrations, RLS включён`")]

    secrets[("`**Supabase Secrets**
[Container: переменные окружения функций]
TELEGRAM_TOKEN, WEATHER_API_KEY,
WEBHOOK_SECRET; SUPABASE_URL и
SUPABASE_SERVICE_ROLE_KEY задаёт Supabase`")]
  end

  weather["`**WeatherAPI.com**`"]
  fx["`**Frankfurter**`"]
  joke["`**JokeAPI**`"]
  dog["`**Dog CEO**
dog.ceo/api + images.dog.ceo`"]

  user -- "`команды /start, /weather…
[Telegram-клиент]`" --> telegram
  telegram -- "`POST telegram-webhook
[HTTPS + secret token]`" --> webhook
  webhook -- "`sendMessage, sendPhoto, getMe
[HTTPS, bot token]`" --> telegram
  webhook -- "`UC-2: current.json
[HTTPS/JSON]`" --> weather
  webhook -- "`UC-3, UC-4: latest, currencies
[HTTPS/JSON]`" --> fx
  webhook -- "`UC-5: /joke/Категория?safe-mode
[HTTPS/JSON]`" --> joke
  webhook -- "`UC-6: /breeds/image/random
[HTTPS/JSON]`" --> dog
  telegram -- "`UC-6: скачивает фото
[HTTPS]`" --> dog

  dev -- "`POST set-webhook, один раз
[HTTPS, Bearer WEBHOOK_SECRET]`" --> setwh
  dev -- "`GET health
[HTTPS]`" --> health
  setwh -- "`getWebhookInfo, setWebhook, setMyCommands
[HTTPS, bot token]`" --> telegram

  webhook -- "читает при старте" --> secrets
  setwh -- "читает при старте" --> secrets
  client -- "`POST, GET messages
[HTTPS/JSON, Bearer WEBHOOK_SECRET]`" --> messages
  messages -- "`upsert, select через supabase-js
[HTTP /rest/v1, ключ service_role]`" --> rest
  rest -- "SQL" --> db
  messages -- "читает при старте" --> secrets

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef container fill:#438dd5,stroke:#3c7fc0,color:#ffffff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#ffffff
  classDef externalNew fill:#8a8a8a,stroke:#2e7d32,stroke-width:4px,color:#ffffff
  classDef containerDb fill:#438dd5,stroke:#ef6c00,stroke-width:4px,color:#ffffff
  class user,dev,client person
  class webhook,setwh,health,secrets container
  class messages,rest,db containerDb
  class telegram,weather,fx external
  class joke,dog externalNew
  style system fill:#ffffff,stroke:#444444,stroke-width:1px,stroke-dasharray:6 4,color:#444444
```

🖼 Картинка: [svg/2-containers.svg](svg/2-containers.svg)

| Контейнер | Технология | Ответственность |
|---|---|---|
| **telegram-webhook** | Edge Function (Deno, Supabase Edge Runtime) | Принимает обновления Telegram, проверяет secret token, вызывает общий код бота и только потом отвечает `200`. Внутри — вся логика бота (уровень 3) |
| **set-webhook** | Edge Function | `getWebhookInfo` → `setWebhook` (адрес `telegram-webhook`, `secret_token`, `allowed_updates: ["message"]`) → `setMyCommands`. Защищена заголовком `Authorization: Bearer <WEBHOOK_SECRET>`; повторный вызов безопасен |
| **health** | Edge Function | `GET` → `200 {"status":"ok"}`; секреты не читает, во внешние сервисы не ходит |
| **messages** | Edge Function + SDK `npm:@supabase/supabase-js` | `POST` — записать сообщение (UC-7), `GET ?chat_id=&limit=` — последние сообщения чата (UC-8). Доступ по `Authorization: Bearer <WEBHOOK_SECRET>`; к базе ходит через PostgREST, запросы — в адаптере общего кода, см. [компоненты](3-7-components-messages.md) |
| **PostgREST** | сервис стека Supabase | Готовый REST API к таблицам: принимает HTTP `/rest/v1/<таблица>` (через шлюз Kong) и сам выполняет SQL в базе. Свой пул соединений |
| **Postgres** | база проекта Supabase | Таблица `telegram_messages`, ключ `(chat_id, message_id)`. Схема — миграции `supabase/migrations/`; RLS включён без политик: с публичным anon-ключом таблица закрыта, функция ходит с ключом `service_role` (обходит RLS) |
| **Supabase Secrets** | переменные окружения функций | Задаются `supabase secrets set --env-file supabase/functions/.env`. Без обязательной переменной функция отвечает `500 {"error":"configuration"}` |

Общий код из `supabase/src` упакован в каждую функцию. `telegram-webhook` и `set-webhook` собирают бота одним
вызовом `createBot(config, logger)`, но используют разные его части — обработку Update и регистрацию webhook.
`messages` собирает свою часть — `createMessageService({ client })`: юзкейсы UC-7, UC-8 и адаптер на `supabase-js`.

`verify_jwt = false` у всех функций зафиксирован в [`supabase/config.toml`](../../../supabase/config.toml):
Telegram не умеет присылать JWT Supabase, поэтому подлинность проверяет сама функция — по secret token
(`telegram-webhook`) или по `Bearer WEBHOOK_SECRET` (`set-webhook`, `messages`).

Назад: [Уровень 1](1-context.md) · Дальше: [Уровень 3 — Компоненты по юзкейсам](3-1-components-start.md)
