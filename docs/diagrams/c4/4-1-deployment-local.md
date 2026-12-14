# C4 · Deployment — машина разработчика (локальный стек)

Локально бот работает в Docker: Supabase CLI поднимает минимальный стек (Postgres, шлюз Kong, Edge Runtime
с функциями и hot reload). Telegram достаёт до ноутбука через быстрый туннель cloudflared. Локально отвечает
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
127.0.0.1:54321, маршрут /functions/v1/*`"]
      edge["`**Edge Runtime**
[Container: Deno]
telegram-webhook, set-webhook, health;
hot reload, env из .env.local`"]
      db[("`**Postgres**
[Container]
боту пока не нужен, обязателен для стека`")]
    end
    off["`Выключены (-x в dev:stack:start):
auth, rest, realtime, storage, imgproxy,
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

  classDef container fill:#438dd5,stroke:#3c7fc0,color:#ffffff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#ffffff
  classDef muted fill:#f5f5f5,stroke:#bbbbbb,color:#888888,stroke-dasharray:4 3
  class task,env,state,tunnel,kong,edge,db container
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
| Docker: Postgres | Обязательная часть стека; таблиц у бота пока нет | — |
| cloudflared | Быстрый туннель без аккаунта, живёт в фоне между запусками `dev:start` | PID и адрес в `.dev/`; остановка — `deno task dev:stop` |
| dev-бот | Webhook указывает на `https://‹туннель›/functions/v1/telegram-webhook` с секретом из `.env.local` | Перерегистрируется только при смене адреса туннеля (`dev:webhook --force` — всегда) |

Деплой в облако и секреты прода — с той же машины через Supabase CLI (`npm run deploy`,
`supabase secrets set --env-file supabase/functions/.env`), см. [production](4-2-deployment-production.md).
Тесты (`npm test`) Docker не требуют.

Назад: [Компоненты UC-6](3-6-components-dog.md) · Дальше: [Deployment — production](4-2-deployment-production.md)
