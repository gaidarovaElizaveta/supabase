# UC-6 «Получить фото собаки» · Сценарий успеха

`/dog` — пользователь получает в чат фото картинкой, а не ссылкой.
Бот не скачивает картинку сам: он передаёт её URL в `sendPhoto`, и Telegram загружает файл со своей стороны.

```mermaid
sequenceDiagram
    autonumber
    actor U as Пользователь
    participant TG as Telegram Bot API
    participant A as Edge Function<br/>telegram-webhook
    participant C as commandController
    participant UC as getRandomDogPhoto<br/>(UC-6, application/getRandomDogPhoto.ts)
    participant DC as dogCeoClient
    participant D as Dog CEO
    participant IMG as images.dog.ceo

    U->>TG: /dog
    TG->>A: POST /functions/v1/telegram-webhook
    A->>A: secret token ✓, JSON ✓, update_id новый
    A->>C: await handleUpdate(update)
    C->>C: команда dog → UC-6,<br/>аргументы игнорируются
    C->>UC: getRandomDogPhoto()
    UC->>DC: getRandomImage()
    DC->>D: GET /api/breeds/image/random
    D-->>DC: 200 { status: success, message: URL }
    DC-->>UC: URL картинки
    UC->>UC: URL — https и хост images.dog.ceo
    UC-->>C: Reply { photo: url }
    C->>TG: sendPhoto(chat, url), без подписи
    TG->>IMG: GET картинки
    IMG-->>TG: JPEG
    TG-->>U: 🖼 фото собаки
    C-->>A: готово
    A-->>TG: 200 ok (после обработки)
```

🖼 Картинка: [svg/4-dog-success.svg](svg/4-dog-success.svg)

| Шаг | Правило | Откуда |
|---|---|---|
| 5 | `/dog пожалуйста` — лишние слова игнорируются | ТЗ FR-2, AC-4 |
| 11 | Отправляем только https-ссылки на `images.dog.ceo`: если ответ сервиса подменён, чужую ссылку бот в чат не передаст | защита от подмены ответа |
| 13 | `sendPhoto` с URL: картинка видна в чате, подписи нет | FR-2.1, FR-2.2, AC-1 |
| 8 | Каждый запрос — новый вызов API, ничего не кешируется | FR-2.3, AC-2 |

Назад: [UC-5 — отказ](3-joke-failure.md) · Дальше: [UC-6 — отказ](5-dog-failure.md)
