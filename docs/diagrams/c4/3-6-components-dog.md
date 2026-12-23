# C4 · Уровень 3 — Компоненты: UC-6 «Получить фото собаки» (`/dog`)

Какие компоненты участвуют в одном юзкейсе: Edge Function `telegram-webhook` разбирает HTTP-запрос,
дальше работает общий код бота из `supabase/src`. Сплошные стрелки — правило зависимостей
(presentation → application → adapters), пунктир — временное исключение application → presenter (см. [AGENTS.md](../../../AGENTS.md)).

```mermaid
---
title: "01-bot · C4 уровень 3 · UC-6 getRandomDogPhoto"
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
dog → getRandomDogPhoto()
аргументы игнорируются`"]
      presenter["`**presenters/dogPresenter**
error(), sendFailed()`"]
    end
    subgraph application["Application · supabase/src/application"]
      usecase["`**getRandomDogPhoto.ts**
UC-6 · только ссылки images.dog.ceo`"]
    end
    subgraph adapters["Adapters · supabase/src/adapters"]
      direction LR
      adapter["`**dogCeoClient**
status success → URL`"]
      tgClient["`**telegramClient**
sendMessage, sendPhoto`"]
    end
  end
  ext["`**Dog CEO**`"]

  telegram -- "POST /functions/v1/telegram-webhook" --> http
  http -- "await handleUpdate(update)" --> controller
  controller -- "вызов юзкейса" --> usecase
  usecase -. "`временное исключение:
текст ответа`" .-> presenter
  usecase -- "данные" --> adapter
  adapter -- "`GET /breeds/image/random
[HTTPS/JSON]`" --> ext
  controller -. "sendFailed()" .-> presenter
  usecase -- "Reply { photo }" --> controller
  controller -- "`sendPhoto(url) → при ошибке
sendMessage(dogPresenter.sendFailed())`" --> tgClient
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

🖼 Картинка: [svg/3-6-components-dog.svg](svg/3-6-components-dog.svg)

| Что | Как |
|---|---|
| D-1, D-3 | фото отправляет presentation; ошибку sendPhoto ловит контроллер |
| D-4 | ссылки не с images.dog.ceo → DOG_UNAVAILABLE |

Назад: [UC-5](3-5-components-joke.md) · Дальше: [UC-7, UC-8 — функция messages](3-7-components-messages.md)
