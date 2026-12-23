# Юзкейсы · Диаграмма вариантов использования

Что пользователь может сделать с ботом и какие внешние системы участвуют в каждом юзкейсе.
Зелёным выделены юзкейсы из ТЗ [03-joke](../specs/03-joke.md) и [04-dog](../specs/04-dog.md),
оранжевым — новые юзкейсы функции `messages` из ТЗ [05-messages](../specs/05-messages.md): их выполняет не бот в чате,
а клиент API (разработчик, скрипт), и данные лежат в Postgres проекта.
Фиолетовым — журнал переписки и админка из ТЗ [05-message-log](../specs/05-message-log.md) и
[06-admin-chat-history](../specs/06-admin-chat-history.md); пунктир — в коде бэкенда ещё нет (таблица `message_log` есть,
фронтенд админки есть в репозитории `bot-frontend`, а записи в журнал и функций `admin-*` пока нет).

```mermaid
---
title: "01-bot · Диаграмма вариантов использования"
---
flowchart LR
  user(["`**Пользователь**
[Actor]`"])
  owner(["`**Владелец бота**
[Actor]
браузер, админка на Render`"])
  client(["`**Клиент API**
[Actor]
разработчик, скрипт;
Bearer WEBHOOK_SECRET`"])

  subgraph bot["01-bot"]
    direction TB
    uc1(["UC-1 Показать справку · /start"])
    uc2(["UC-2 Узнать погоду · /weather город"])
    uc3(["UC-3 Конвертировать сумму · /convert 100 USD EUR"])
    uc4(["UC-4 Список валют · /convert"])
    uc5(["UC-5 Получить шутку · /joke [категория]"])
    uc6(["UC-6 Получить фото собаки · /dog"])
    hint(["Подсказка формата"])
    uc7(["UC-7 Сохранить сообщение · POST /messages"])
    uc8(["UC-8 Последние сообщения чата · GET /messages"])
    uc9(["UC-9 Записать переписку в журнал · вход и ответ бота"])
    uc10(["UC-10 Посмотреть историю переписки · админка"])
  end

  weather["`**WeatherAPI.com**
[Actor, внешняя система]`"]
  fx["`**Frankfurter**
[Actor, внешняя система]`"]
  joke["`**JokeAPI**
[Actor, внешняя система]`"]
  dog["`**Dog CEO**
[Actor, внешняя система]`"]
  telegram["`**Telegram**
[Actor, внешняя система]
доставляет ответы и фото`"]
  db[("`**Postgres**
база проекта Supabase,
telegram_messages, message_log`")]

  user --- uc1
  user --- uc2
  user --- uc3
  user --- uc4
  user --- uc5
  user --- uc6
  client --- uc7
  client --- uc8
  owner --- uc10
  user -. "каждое сообщение и ответ" .- uc9

  hint -. "«extend»: неверный формат или категория" .-> uc5

  uc2 --- weather
  uc3 --- fx
  uc4 --- fx
  uc5 --- joke
  uc6 --- dog
  uc6 -- "sendPhoto по URL" --- telegram
  uc7 -- "insert" --- db
  uc8 -- "select" --- db
  uc9 -. "insert в message_log" .- db
  uc10 -. "select из message_log" .- db

  classDef actor fill:#08427b,stroke:#052e56,color:#ffffff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#ffffff
  classDef uc fill:#dbe9f7,stroke:#5d82a8,color:#000000
  classDef ucNew fill:#d5f0d5,stroke:#2e7d32,stroke-width:2px,color:#000000
  classDef ucDb fill:#ffe9d1,stroke:#ef6c00,stroke-width:2px,color:#000000
  classDef store fill:#438dd5,stroke:#ef6c00,stroke-width:3px,color:#ffffff
  classDef ucAdmin fill:#f1e4f7,stroke:#7b1fa2,stroke-width:2px,stroke-dasharray:6 3,color:#000000
  class user,client,owner actor
  class uc9,uc10 ucAdmin
  class weather,fx,joke,dog,telegram external
  class uc1,uc2,uc3,uc4 uc
  class uc5,uc6,hint ucNew
  class uc7,uc8 ucDb
  class db store
  style bot fill:#ffffff,stroke:#444444,stroke-dasharray:6 4,color:#444444
```

🖼 Картинка: [svg/1-use-cases.svg](svg/1-use-cases.svg)

| Юзкейс | Команда / запрос | Основной поток | Внешний сервис | Отказ сервиса → ответ |
|---|---|---|---|---|
| UC-1 Показать справку | `/start`, `/help` | Приветствие и список команд | — | — |
| UC-2 Узнать погоду | `/weather <город>` | Погода сейчас | WeatherAPI.com | «Сервис погоды сейчас недоступен…» |
| UC-3 Конвертировать сумму | `/convert <сумма> <из> [в]` | Сумма по курсу ЕЦБ | Frankfurter | «Сервис курсов валют сейчас недоступен…» |
| UC-4 Список валют | `/convert` | Формат и коды валют | Frankfurter | то же |
| **UC-5 Получить шутку** | `/joke [категория]` | Шутка из одной или двух частей | JokeAPI | «Сервис шуток сейчас недоступен, попробуй позже.» |
| **UC-6 Получить фото собаки** | `/dog` | Фото картинкой, без подписи | Dog CEO, Telegram | «Сервис с фото собак сейчас недоступен…» / «Не получилось отправить фото…» |
| **UC-7 Сохранить сообщение** | `POST /functions/v1/messages` | Запись в `telegram_messages`, повтор не перезаписывает | Postgres проекта | `503 {"error":"database"}` |
| **UC-8 Последние сообщения чата** | `GET /functions/v1/messages?chat_id=…` | До 100 сообщений, новые сначала | Postgres проекта | то же |

Сценарии юзкейсов:

| Юзкейс | Успех | Отказ |
|---|---|---|
| UC-5 `/joke` | [2-joke-success](2-joke-success.md) | [3-joke-failure](3-joke-failure.md) |
| UC-6 `/dog` | [4-dog-success](4-dog-success.md) | [5-dog-failure](5-dog-failure.md) |
| UC-7 `POST /messages` | [6-messages-save](6-messages-save.md) | [8-messages-failure](8-messages-failure.md) |
| UC-8 `GET /messages` | [7-messages-list](7-messages-list.md) | [8-messages-failure](8-messages-failure.md) |

Назад: [Оглавление](../README.md)
