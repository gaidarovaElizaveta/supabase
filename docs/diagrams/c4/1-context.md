# C4 · Уровень 1 — Контекст системы

Кто пользуется ботом, какие задачи (юзкейсы) он решает и с какими внешними системами связан.
Бот работает в облаке Supabase как Edge Functions; как он размещён и как выкатывается —
на [deployment-диаграммах](4-1-deployment-local.md);
юзкейсы — в [docs/use-cases](../../use-cases/1-use-cases.md).

```mermaid
---
title: "01-bot · C4 уровень 1 · Контекст системы"
---
flowchart TB
  user(["`**Пользователь**
[Person]
Хочет узнать погоду, пересчитать валюту,
прочитать шутку, увидеть фото собаки`"])

  telegram["`**Telegram**
[Software System, внешняя]
Мессенджер и Bot API:
доставляет сообщения боту,
принимает ответы и фото`"]

  bot["`**01-bot**
[Software System, Supabase Edge Functions]
UC-1 справка · /start
UC-2 погода · /weather
UC-3 конвертация · /convert
UC-4 список валют · /convert
UC-5 шутка · /joke
UC-6 фото собаки · /dog`"]

  weather["`**WeatherAPI.com**
[Software System, внешняя]
Текущая погода по городу,
доступ по ключу API`"]

  fx["`**Frankfurter**
[Software System, внешняя]
Курсы валют ЕЦБ,
без ключа`"]

  joke["`**JokeAPI**
[Software System, внешняя]
Случайные шутки, safe-mode,
без ключа`"]

  dog["`**Dog CEO**
[Software System, внешняя]
Ссылки на случайные фото собак
и сами картинки, без ключа`"]

  user -- "`Отправляет команды,
читает ответы
[Telegram-клиент]`" --> telegram
  telegram -- "`Доставляет обновления
[HTTPS webhook + secret token]`" --> bot
  bot -- "`Отправляет ответы
[HTTPS, Bot API, bot token]`" --> telegram
  bot -- "`UC-2: погода
[HTTPS/JSON, ключ API]`" --> weather
  bot -- "`UC-3, UC-4: курсы и валюты
[HTTPS/JSON]`" --> fx
  bot -- "`UC-5: случайная шутка
[HTTPS/JSON]`" --> joke
  bot -- "`UC-6: ссылка на фото
[HTTPS/JSON]`" --> dog
  telegram -- "`UC-6: скачивает фото по ссылке
[HTTPS]`" --> dog

  classDef person fill:#08427b,stroke:#052e56,color:#ffffff
  classDef system fill:#1168bd,stroke:#0b4884,color:#ffffff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#ffffff
  classDef externalNew fill:#8a8a8a,stroke:#2e7d32,stroke-width:4px,color:#ffffff
  class user person
  class bot system
  class telegram,weather,fx external
  class joke,dog externalNew
```

🖼 Картинка: [svg/1-context.svg](svg/1-context.svg)

| Элемент | Тип | Ответственность |
|---|---|---|
| Пользователь | Person | Пишет команды в Telegram |
| **01-bot** | Наша система | Юзкейсы UC-1…UC-6; работает на Supabase Edge Functions (Deno) |
| Telegram | Внешняя система | Доставляет обновления на webhook, принимает `sendMessage` и `sendPhoto`; для `sendPhoto` сам скачивает картинку по URL |
| WeatherAPI.com | Внешняя система | Погода по городу |
| Frankfurter | Внешняя система | Курсы ЕЦБ (обновляются раз в рабочий день, RUB нет) |
| **JokeAPI** | Внешняя система | Шутки на английском, `safe-mode`, ~120 запросов в минуту |
| **Dog CEO** | Внешняя система | API отдаёт ссылку, картинка лежит на `images.dog.ceo` |

Зелёная рамка — добавлено вместе с `/joke` и `/dog`.

Дальше: [Уровень 2 — Контейнеры](2-containers.md)
