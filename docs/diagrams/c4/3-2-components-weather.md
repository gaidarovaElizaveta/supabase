# C4 · Уровень 3 — Компоненты: UC-2 «Узнать погоду» (`/weather <город>`)

Какие компоненты участвуют в одном юзкейсе: Edge Function `telegram-webhook` разбирает HTTP-запрос,
дальше работает общий код бота из `supabase/src`. Сплошные стрелки — правило зависимостей
(presentation → application → adapters), пунктир — временное исключение application → presenter (см. [AGENTS.md](../../../AGENTS.md)).

```mermaid
---
title: "01-bot · C4 уровень 3 · UC-2 getCurrentWeather"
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
weather → getCurrentWeather({ city })
слова города склеены через пробел`"]
      presenter["`**presenters/weatherPresenter**
weather(w), error(err)`"]
    end
    subgraph application["Application · supabase/src/application"]
      usecase["`**getCurrentWeather.ts**
UC-2 · город не пустой, ≤ 100 символов`"]
    end
    subgraph adapters["Adapters · supabase/src/adapters"]
      direction LR
      adapter["`**weatherApiClient**
DTO → Weather; 1006 → CITY_NOT_FOUND`"]
      tgClient["`**telegramClient**
sendMessage, sendPhoto`"]
    end
  end
  ext["`**WeatherAPI.com**`"]

  telegram -- "POST /functions/v1/telegram-webhook" --> http
  http -- "await handleUpdate(update)" --> controller
  controller -- "вызов юзкейса" --> usecase
  usecase -. "`временное исключение:
текст ответа`" .-> presenter
  usecase -- "данные" --> adapter
  adapter -- "`GET current.json?lang=ru
[HTTPS, ключ API]`" --> ext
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

🖼 Картинка: [svg/3-2-components-weather.svg](svg/3-2-components-weather.svg)

| Что | Как |
|---|---|
| Ошибки | CITY_REQUIRED, CITY_TOO_LONG, CITY_NOT_FOUND, WEATHER_UNAVAILABLE → тексты в weatherPresenter |

Назад: [UC-1](3-1-components-start.md) · Дальше: [UC-3](3-3-components-convert.md)
