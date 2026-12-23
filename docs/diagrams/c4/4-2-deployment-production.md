# C4 · Deployment — production (Supabase)

Бот работает в проекте Supabase как четыре Edge Functions. HTTPS терминирует Supabase, секреты лежат в Supabase Secrets,
webhook регистрируется один раз вызовом функции `set-webhook`, сообщения хранятся в Postgres проекта. Адреса функций —
`https://<project-ref>.supabase.co/functions/v1/{telegram-webhook,set-webhook,health,messages}`.

Админка — отдельный узел на **Render** (Static Site из репозитория `bot-frontend`, ветка `week4`, настройки в его `render.yaml`).
Render только раздаёт собранные файлы; браузер владельца ходит с них напрямую в Supabase, в функции `admin-chats` и `admin-messages`.
Фиолетовое — новое для админки; пунктирная рамка — в коде или в облаке этого ещё нет: функций админки нет в коде,
сайт на Render ещё не создан.

```mermaid
---
title: "01-bot · Deployment · production (Supabase)"
---
flowchart TB
  telegram["`**Telegram Bot API**
[Software System, внешняя]`"]

  dev(["`**Разработчик**
[Person]
curl, браузер`"])

  client(["`**Клиент API**
[Person / скрипт]`"])

  owner(["`**Владелец бота**
[Person]
браузер`"])

  subgraph render["Render · Static Site · план"]
    site["`**bot-admin**
[Container: SPA, файлы dist/]
сборка: npm ci && npm run build
VITE_API_BASE_URL = …/functions/v1
X-Robots-Tag: noindex`"]
  end

  subgraph supa["Supabase · проект project-ref · регион проекта"]
    direction TB
    gw["`**Supabase edge**
project-ref.supabase.co (HTTPS)
TLS, verify_jwt = false`"]
    subgraph runtime["Supabase Edge Runtime · Deno"]
      direction LR
      fnWebhook["`**telegram-webhook**
[Container]
/functions/v1/telegram-webhook`"]
      fnSet["`**set-webhook**
[Container]
/functions/v1/set-webhook`"]
      fnHealth["`**health**
[Container]
/functions/v1/health`"]
      fnMessages["`**messages**
[Container, supabase-js]
/functions/v1/messages`"]
      fnAdmin["`**admin-chats · admin-messages**
[Container, supabase-js, CORS]
/functions/v1/admin-*`"]
    end
    rest["`**PostgREST**
/rest/v1`"]
    db[("`**Postgres**
база проекта · telegram_messages,
message_log · схема — supabase db push`")]
    secrets[("`**Secrets**
TELEGRAM_TOKEN, WEATHER_API_KEY,
WEBHOOK_SECRET; SUPABASE_URL,
SUPABASE_SERVICE_ROLE_KEY`")]
  end

  apis["`**WeatherAPI · Frankfurter
JokeAPI · Dog CEO**
[внешние]`"]

  telegram -- "`POST telegram-webhook
[HTTPS + secret token]`" --> gw
  dev -- "`один раз: POST set-webhook
[HTTPS, Bearer WEBHOOK_SECRET]`" --> gw
  dev -- "`GET health`" --> gw
  gw --> fnWebhook
  gw --> fnSet
  gw --> fnHealth
  client -- "`POST, GET messages
[HTTPS, Bearer WEBHOOK_SECRET]`" --> gw
  gw --> fnMessages
  fnMessages -- "Deno.env" --> secrets
  fnMessages -- "`supabase-js → /rest/v1
[ключ service_role]`" --> rest
  rest -- "SQL" --> db
  fnWebhook -- "Deno.env" --> secrets
  fnSet -- "Deno.env" --> secrets
  fnWebhook -- "`sendMessage, sendPhoto
[HTTPS, bot token]`" --> telegram
  fnSet -- "`getWebhookInfo, setWebhook,
setMyCommands [HTTPS, bot token]`" --> telegram
  fnWebhook -- "HTTPS" --> apis
  owner -- "`открывает сайт
[HTTPS]`" --> site
  owner -- "`GET admin-*, со страницы сайта
[HTTPS/JSON, CORS]`" --> gw
  gw --> fnAdmin
  fnAdmin -- "`select message_log
[ключ service_role]`" --> rest

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef container fill:#438dd5,stroke:#3c7fc0,color:#ffffff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#ffffff
  classDef containerDb fill:#438dd5,stroke:#ef6c00,stroke-width:4px,color:#ffffff
  classDef containerPlanned fill:#a9c8e8,stroke:#7b1fa2,stroke-width:3px,stroke-dasharray:8 4,color:#1a1a1a
  classDef personAdmin fill:#08427b,stroke:#7b1fa2,stroke-width:4px,color:#ffffff
  class dev,client person
  class owner personAdmin
  class site,fnAdmin containerPlanned
  class fnWebhook,fnSet,fnHealth,secrets container
  class fnMessages,rest,db containerDb
  class telegram,gw,apis external
  style render fill:#ffffff,stroke:#7b1fa2,stroke-dasharray:6 4,color:#4a148c
  style supa fill:#ffffff,stroke:#444444,stroke-dasharray:6 4,color:#444444
  style runtime fill:#f3f8fd,stroke:#5d82a8,color:#2b4a6b
```

🖼 Картинка: [svg/4-2-deployment-production.svg](svg/4-2-deployment-production.svg)

| Что | Как |
|---|---|
| Деплой | вручную с машины разработчика: `supabase functions deploy --use-api` — исходники собирает Supabase, Docker не нужен. Автодеплоя по push нет |
| База | схема — миграции `supabase/migrations/`, в облако — `supabase db push` (до деплоя `messages`). Функция ходит в базу через PostgREST проекта; `SUPABASE_URL` и `SUPABASE_SERVICE_ROLE_KEY` Supabase передаёт функциям сам |
| Секреты | `supabase secrets set --env-file supabase/functions/.env`; `SUPABASE_URL` Supabase передаёт функциям сам. В репозитории секретов нет |
| `verify_jwt` | `false` у всех функций, зафиксирован в [`supabase/config.toml`](../../../supabase/config.toml): Telegram не присылает JWT, подлинность проверяют сами функции |
| Webhook | `POST set-webhook` с `Authorization: Bearer <WEBHOOK_SECRET>` → `setWebhook(<адрес telegram-webhook>, WEBHOOK_SECRET)`, `allowed_updates: ["message"]`, без сброса очереди. Ответ `{ok, url, previous_url, changed}`; повторный вызов безопасен |
| Сообщения | `POST` / `GET messages` с `Authorization: Bearer <WEBHOOK_SECRET>`; сбой базы → `503 {"error":"database"}`, подробности — в логах функции. Таймаут запроса к PostgREST — 8 с |
| Админка (Render) | Static Site из `bot-frontend`: Blueprint по `render.yaml` или вручную; Build `npm ci && npm run build`, Publish `dist`, переменная `VITE_API_BASE_URL=https://<project-ref>.supabase.co/functions/v1` (вшивается при сборке — после смены адреса нужен пересбор). Автодеплой по push в ветку `week4`. **Сайт ещё не создан** |
| API админки | `admin-chats`, `admin-messages`: деплоятся тем же `npm run deploy`, `verify_jwt = false`, CORS `*`. **В коде ещё нет**; контракт — [admin-api.md](../../api/admin-api.md). Авторизации пока нет — открытый вопрос контракта |
| Health check | `GET health` → `200 {"status":"ok"}` — без секретов и внешних вызовов; проверяется браузером или `curl` |
| Ошибка конфигурации | нет обязательного секрета → в логе функции строка `✖ Ошибка конфигурации: …`, на каждый запрос `500 {"error":"configuration"}` |
| Холодный старт | инстанс функции запускается по запросу; кеш справочника валют и дедупликация `update_id` живут в памяти инстанса |

Назад: [Deployment — машина разработчика](4-1-deployment-local.md) · Дальше: [Динамика — /weather](5-dynamic-weather.md)
