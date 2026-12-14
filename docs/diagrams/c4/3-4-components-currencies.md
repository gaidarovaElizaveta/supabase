# C4 · Уровень 3 — Компоненты: UC-4 «Список валют» (`/convert без аргументов`)

Какие компоненты участвуют в одном юзкейсе: Edge Function `telegram-webhook` разбирает HTTP-запрос,
дальше работает общий код бота из `supabase/src`. Сплошные стрелки — правило зависимостей
(presentation → application → adapters), пунктир — временное исключение application → presenter (см. [AGENTS.md](../../../AGENTS.md)).

```mermaid
---
title: "01-bot · C4 уровень 3 · UC-4 listCurrencies"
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
convert без аргументов → listCurrencies()`"]
      presenter["`**presenters/convertPresenter**
currencyList(codes), error(err)`"]
    end
    subgraph application["Application · supabase/src/application"]
      usecase["`**listCurrencies.ts**
UC-4 · коды по алфавиту
и currencyCatalog (общий с UC-3)`"]
    end
    subgraph adapters["Adapters · supabase/src/adapters"]
      direction LR
      adapter["`**frankfurterClient**
currencies`"]
      tgClient["`**telegramClient**
sendMessage, sendPhoto`"]
    end
  end
  ext["`**Frankfurter**`"]

  telegram -- "POST /functions/v1/telegram-webhook" --> http
  http -- "await handleUpdate(update)" --> controller
  controller -- "вызов юзкейса" --> usecase
  usecase -. "`временное исключение:
текст ответа`" .-> presenter
  usecase -- "данные" --> adapter
  adapter -- "`GET currencies
[HTTPS/JSON]`" --> ext
  usecase -- "Reply { text }" --> controller
  controller -- "sendMessage" --> tgClient
  tgClient -- "HTTPS, bot token" --> telegram

  classDef component fill:#85bbf0,stroke:#5d82a8,color:#000000
  classDef componentNew fill:#85bbf0,stroke:#2e7d32,stroke-width:4px,color:#000000
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#ffffff
  classDef externalNew fill:#8a8a8a,stroke:#2e7d32,stroke-width:4px,color:#ffffff
  class http,controller,tgClient component
  class presenter,usecase,adapter component
  class telegram external
  class ext external
  style app fill:#ffffff,stroke:#444444,stroke-dasharray:6 4,color:#444444
  style presentation fill:#f3f8fd,stroke:#5d82a8,color:#2b4a6b
  style application fill:#f3f8fd,stroke:#5d82a8,color:#2b4a6b
  style adapters fill:#f3f8fd,stroke:#5d82a8,color:#2b4a6b
```

🖼 Картинка: [svg/3-4-components-currencies.svg](svg/3-4-components-currencies.svg)

| Что | Как |
|---|---|
| Кеш | справочник общий с UC-3, 12 часов в памяти инстанса функции (после холодного старта запрашивается заново) |

Назад: [UC-3](3-3-components-convert.md) · Дальше: [UC-5](3-5-components-joke.md)
