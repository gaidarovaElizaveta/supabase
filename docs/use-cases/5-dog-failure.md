# UC-6 «Получить фото собаки» · Сценарии отказа

Отказать может любой из двух сервисов: **Dog CEO** не дал ссылку или **Telegram** не смог отправить картинку
(например, не скачал её с `images.dog.ceo`). Для пользователя это разные сообщения.

```mermaid
sequenceDiagram
    autonumber
    actor U as Пользователь
    participant TG as Telegram Bot API
    participant C as commandController
    participant UC as getRandomDogPhoto<br/>(UC-6)
    participant DC as dogCeoClient
    participant D as Dog CEO
    participant P as dogPresenter

    U->>TG: /dog
    TG->>C: update (webhook проверен функцией telegram-webhook,<br/>200 она отдаст после обработки)
    C->>UC: getRandomDogPhoto()
    UC->>DC: getRandomImage()
    DC->>D: GET /api/breeds/image/random

    alt Dog CEO отказал: таймаут 8 с, сеть, не 2xx, status ≠ success, чужой URL
        D--xDC: нет ответа / ошибка
        DC-->>UC: throw ExternalServiceError
        UC->>UC: logger.warn
        UC->>P: error(err)
        P-->>UC: ⚠️ текст
        UC-->>C: Reply { text }
        C->>TG: sendMessage
        TG-->>U: ⚠️ Сервис с фото собак сейчас недоступен, попробуй позже.
    else Dog CEO ответил, но Telegram не отправил фото
        D-->>DC: 200 { status: success, message: URL }
        DC-->>UC: URL
        UC-->>C: Reply { photo: url }
        C->>TG: sendPhoto(chat, url)
        TG--xC: 400 «failed to get HTTP URL content» / таймаут
        C->>C: logger.warn
        C->>P: sendFailed()
        P-->>C: ⚠️ текст
        C->>TG: sendMessage
        TG-->>U: ⚠️ Не получилось отправить фото, попробуй ещё раз.
    end

    Note over C,TG: Если Telegram недоступен целиком, запасной sendMessage тоже упадёт:<br/>ошибка только в лог, бот продолжает работать (NFR-2)
```

🖼 Картинка: [svg/5-dog-failure.svg](svg/5-dog-failure.svg)

| Отказ | Где ловим | Ответ пользователю | Критерий |
|---|---|---|---|
| Dog CEO: таймаут, сеть, `5xx`, не JSON, `status` ≠ `success`, `message` — не https-ссылка на `images.dog.ceo` | `dogCeoClient` / `getRandomDogPhoto` → `ExternalServiceError` | ⚠️ Сервис с фото собак сейчас недоступен, попробуй позже. | AC-5 |
| Telegram: `sendPhoto` вернул ошибку | `commandController` (отправка — забота представления) | ⚠️ Не получилось отправить фото, попробуй ещё раз. | AC-6 |
| Telegram недоступен совсем | `commandController` | — (некому отправить), только лог | NFR-2 |

Назад: [UC-6 — успех](4-dog-success.md) · Дальше: [UC-7 — сохранить сообщение](6-messages-save.md) · [Юзкейсы](1-use-cases.md)
