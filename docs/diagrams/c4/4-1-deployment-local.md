# C4 · Deployment — машина разработчика (локальный стек)

Локально бот работает в Docker: Supabase CLI поднимает минимальный стек (Postgres, шлюз Kong, Edge Runtime
с функциями и hot reload). Postgres хранит таблицу `telegram_messages` для функции `messages`; таблица создаётся
миграцией `supabase migration up --local`. Функция ходит в неё через PostgREST (`/rest/v1` за Kong) с помощью `supabase-js`. Telegram достаёт до ноутбука через быстрый туннель cloudflared. Локально отвечает
**отдельный dev-бот** со своим токеном из `supabase/functions/.env.local` — webhook основного бота смотрит
в облако ([production](4-2-deployment-production.md)) и локально не меняется.

Всё запускается одной командой `deno task dev:start` (`scripts/dev/start.ts`), останавливается — `deno task dev:stop`.

```mermaid
---
title: "01-bot · Deployment · машина разработчика (локальный стек)"
---
flowchart TB
  devbot["`**Telegram Bot API · dev-бот**
[Software System, внешняя]
отдельный токен, свой webhook`"]
  cf["`**Cloudflare Quick Tunnel**
[внешняя]
https://‹случайное-имя›.trycloudflare.com`"]

  subgraph mac["Ноутбук разработчика · macOS"]
    direction TB
    task["`**deno task dev:start**
scripts/dev/start.ts
проверки → стек → туннель → webhook → функции`"]
    env[("`**supabase/functions/.env.local**
токен и секрет dev-бота;
в .gitignore, образец .env.example`")]
    state[("`**.dev/**
PID и адрес туннеля, лог;
в .gitignore`")]
    tunnel["`**cloudflared**
[процесс в фоне]
→ 127.0.0.1:54321`"]

    subgraph docker["Docker Desktop · стек Supabase CLI (минимальный)"]
      direction TB
      kong["`**Kong**
[Container: API gateway]
127.0.0.1:54321, маршруты
/functions/v1/* и /rest/v1/*`"]
      edge["`**Edge Runtime**
[Container: Deno]
telegram-webhook, set-webhook, health, messages;
hot reload, env из .env.local`"]
      rest["`**PostgREST**
[Container]
REST API базы`"]
      db[("`**Postgres**
[Container]
127.0.0.1:54322 · telegram_messages,
message_log (из supabase/migrations)`")]
    end
    pgadmin["`**pgAdmin / psql**
[инструмент разработчика]
просмотр таблиц`"]
    vite["`**Админка: npm run dev**
[Vite, репозиторий bot-frontend]
http://localhost:5173
VITE_API_BASE_URL = 127.0.0.1:54321/functions/v1`"]
    curl["`**curl**
POST / GET /functions/v1/messages
с Bearer WEBHOOK_SECRET`"]
    off["`Выключены (-x в dev:stack:start):
auth, realtime, storage, imgproxy,
studio, pg-meta, mailpit, analytics, vector, pooler`"]
  end

  task -- "supabase start -x …" --> docker
  task -- "запускает / переиспользует" --> tunnel
  task -. "PID, адрес" .-> state
  task -. "читает" .-> env
  task -- "`getWebhookInfo; setWebhook —
только если адрес туннеля изменился
[HTTPS]`" --> devbot
  task -- "supabase functions serve --env-file .env.local" --> edge

  devbot -- "`Update
[HTTPS + X-Telegram-Bot-Api-Secret-Token]`" --> cf
  cf --> tunnel
  tunnel -- "HTTP" --> kong
  kong -- "/functions/v1/telegram-webhook" --> edge
  edge -- "`sendMessage / sendPhoto
[HTTPS, токен dev-бота]`" --> devbot
  task -. "supabase migration up --local" .-> db
  curl -- "HTTP 127.0.0.1:54321" --> kong
  kong -- "/functions/v1/messages" --> edge
  edge -- "`messages: supabase-js
[SUPABASE_URL = http://kong:8000]`" --> kong
  kong -- "/rest/v1/*" --> rest
  rest -- "SQL" --> db
  pgadmin -- "127.0.0.1:54322, postgres" --> db
  vite -. "`браузер: GET /functions/v1/admin-*
(функций ещё нет)`" .-> kong

  classDef container fill:#438dd5,stroke:#3c7fc0,color:#ffffff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#ffffff
  classDef muted fill:#f5f5f5,stroke:#bbbbbb,color:#888888,stroke-dasharray:4 3
  classDef containerDb fill:#438dd5,stroke:#ef6c00,stroke-width:4px,color:#ffffff
  classDef tool fill:#ffffff,stroke:#ef6c00,stroke-width:2px,color:#333333
  class task,env,state,tunnel,kong,edge container
  class db,rest containerDb
  class pgadmin,curl tool
  classDef toolAdmin fill:#ffffff,stroke:#7b1fa2,stroke-width:2px,stroke-dasharray:6 3,color:#333333
  class vite toolAdmin
  class devbot,cf external
  class off muted
  style mac fill:#ffffff,stroke:#444444,stroke-dasharray:6 4,color:#444444
  style docker fill:#f3f8fd,stroke:#5d82a8,color:#2b4a6b
```

🖼 Картинка: [svg/4-1-deployment-local.svg](svg/4-1-deployment-local.svg)

| Узел | Что запущено | Конфигурация |
|---|---|---|
| `deno task dev:start` | Проверяет Docker и `.env.local`, затем `dev:stack:start` → туннель → webhook → `dev:functions` | `deno.json`, `scripts/dev/*.ts` |
| Docker: Kong | Шлюз Supabase на `127.0.0.1:54321`, единственный вход в стек; тот же путь `/functions/v1/…`, что и в облаке | `supabase start -x …` в `deno.json` |
| Docker: Edge Runtime | Все функции из `supabase/config.toml`, перезагрузка при изменении кода | `supabase functions serve --env-file supabase/functions/.env.local` |
| Docker: PostgREST | REST API базы для `supabase-js`; Kong передаёт ему `/rest/v1/…`. Версию CLI берёт из `supabase/.temp/rest-version`, если файл есть | включён: его нет в списке `-x` |
| Docker: Postgres | Таблицы `telegram_messages` (функция `messages`) и `message_log` (журнал для админки); снаружи — `127.0.0.1:54322` (pgAdmin, `psql`, пользователь и пароль `postgres`) | `supabase migration up --local` применяет `supabase/migrations/*.sql` |
| Админка (Vite) | Отдельный репозиторий `bot-frontend`: `npm run dev` на `localhost:5173`, ходит в Kong напрямую, без туннеля (браузер на той же машине). Пока функций админки нет, её проверяют на мок-сервере по контракту | `bot-frontend/.env.local`: `VITE_API_BASE_URL=http://127.0.0.1:54321/functions/v1` |
| cloudflared | Быстрый туннель без аккаунта, живёт в фоне между запусками `dev:start` | PID и адрес в `.dev/`; остановка — `deno task dev:stop` |
| dev-бот | Webhook указывает на `https://‹туннель›/functions/v1/telegram-webhook` с секретом из `.env.local` | Перерегистрируется только при смене адреса туннеля (`dev:webhook --force` — всегда) |

Деплой в облако и секреты прода — с той же машины через Supabase CLI (`npm run deploy`,
`supabase secrets set --env-file supabase/functions/.env`), см. [production](4-2-deployment-production.md).
Тесты (`npm test`) Docker не требуют.

Назад: [Компоненты UC-7, UC-8](3-7-components-messages.md) · Дальше: [Deployment — production](4-2-deployment-production.md)
