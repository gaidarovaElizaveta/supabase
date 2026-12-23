# C4 · Deployment — production (Supabase)

Бот работает в проекте Supabase как четыре Edge Functions. HTTPS терминирует Supabase, секреты лежат в Supabase Secrets,
webhook регистрируется один раз вызовом функции `set-webhook`, сообщения хранятся в Postgres проекта. Адреса функций —
`https://<project-ref>.supabase.co/functions/v1/{telegram-webhook,set-webhook,health,messages}`.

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
    end
    rest["`**PostgREST**
/rest/v1`"]
    db[("`**Postgres**
база проекта · telegram_messages
схема — supabase db push`")]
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

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef container fill:#438dd5,stroke:#3c7fc0,color:#ffffff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#ffffff
  classDef containerDb fill:#438dd5,stroke:#ef6c00,stroke-width:4px,color:#ffffff
  class dev,client person
  class fnWebhook,fnSet,fnHealth,secrets container
  class fnMessages,rest,db containerDb
  class telegram,gw,apis external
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
| Health check | `GET health` → `200 {"status":"ok"}` — без секретов и внешних вызовов; проверяется браузером или `curl` |
| Ошибка конфигурации | нет обязательного секрета → в логе функции строка `✖ Ошибка конфигурации: …`, на каждый запрос `500 {"error":"configuration"}` |
| Холодный старт | инстанс функции запускается по запросу; кеш справочника валют и дедупликация `update_id` живут в памяти инстанса |

Назад: [Deployment — машина разработчика](4-1-deployment-local.md) · Дальше: [Динамика — /weather](5-dynamic-weather.md)
