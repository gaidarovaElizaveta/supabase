# C4 · Уровень 3 — Компоненты: UC-5 «Получить шутку» (`/joke [категория]`)

Какие компоненты участвуют в одном юзкейсе: Edge Function `telegram-webhook` разбирает HTTP-запрос,
дальше работает общий код бота из `supabase/src`. Сплошные стрелки — правило зависимостей
(presentation → application → adapters), пунктир — временное исключение application → presenter (см. [AGENTS.md](../../../AGENTS.md)).

```mermaid
---
title: "01-bot · C4 уровень 3 · UC-5 getJoke"
---
flowchart TB
  telegram["`**Telegram Bot API**`"]

  subgraph app["Edge Function telegram-webhook · Deno"]
    direction TB
    http["`**functions/telegram-webhook**
и _shared/telegramWebhook.ts
secret token → JSON → update_id
после обработки → 200`"]
    subgraph presentation["Presentation · supabase/src/presentation"]
      direction LR
      controller["`**telegram/commandController**
и parseCommand
joke → больше одного слова? jokePresenter.badRequest()
иначе getJoke({ category })`"]
      presenter["`**presenters/jokePresenter**
joke(j), badRequest(), error(err)`"]
    end
    subgraph application["Application · supabase/src/application"]
      usecase["`**getJoke.ts**
UC-5 · пусто → Any, только [A-Za-z]{1,20}`"]
    end
    subgraph adapters["Adapters · supabase/src/adapters"]
      direction LR
      adapter["`**jokeApiClient**
DTO → Joke; 400/106 → JOKE_NOT_FOUND`"]
      tgClient["`**telegramClient**
sendMessage, sendPhoto`"]
    end
  end
  ext["`**JokeAPI**`"]

  telegram -- "POST /functions/v1/telegram-webhook" --> http
  http -- "await handleUpdate(update)" --> controller
  controller -- "вызов юзкейса" --> usecase
  usecase -. "`временное исключение:
текст ответа`" .-> presenter
  usecase -- "данные" --> adapter
  adapter -- "`GET /joke/Категория?safe-mode
[HTTPS/JSON]`" --> ext
  controller -. "badRequest()" .-> presenter
  usecase -- "Reply { text }" --> controller
  controller -- "sendMessage" --> tgClient
  tgClient -- "HTTPS, bot token" --> telegram

  classDef component fill:#85bbf0,stroke:#5d82a8,color:#000000
  classDef componentNew fill:#85bbf0,stroke:#2e7d32,stroke-width:4px,color:#000000
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#ffffff
  classDef externalNew fill:#8a8a8a,stroke:#2e7d32,stroke-width:4px,color:#ffffff
  class http,controller,tgClient component
  class presenter,usecase,adapter componentNew
  class telegram external
  class ext externalNew
  style app fill:#ffffff,stroke:#444444,stroke-dasharray:6 4,color:#444444
  style presentation fill:#f3f8fd,stroke:#5d82a8,color:#2b4a6b
  style application fill:#f3f8fd,stroke:#5d82a8,color:#2b4a6b
  style adapters fill:#f3f8fd,stroke:#5d82a8,color:#2b4a6b
```

🖼 Картинка: [svg/3-5-components-joke.svg](svg/3-5-components-joke.svg)

| Что | Как |
|---|---|
| D-6, D-7 | категория в URL только из латиницы; «лишние слова» проверяет presentation |
| Ошибки | JOKE_NOT_FOUND (❌ + подсказка), JOKE_UNAVAILABLE (⚠️) |

Назад: [UC-4](3-4-components-currencies.md) · Дальше: [UC-6](3-6-components-dog.md)
