# UC-5 «Получить шутку» · Сценарии отказа

У JokeAPI два вида отказа, и пользователь должен их различать:
**шуток не нашлось** (неизвестная категория или в ней нет безопасных шуток) и **сервис недоступен**.
Оба приходят как HTTP-ошибка, поэтому их разделяет `jokeApiClient`.

```mermaid
sequenceDiagram
    autonumber
    actor U as Пользователь
    participant TG as Telegram Bot API
    participant C as commandController
    participant UC as getJoke<br/>(UC-5)
    participant JC as jokeApiClient
    participant J as JokeAPI
    participant P as jokePresenter

    U->>TG: /joke foo
    TG->>C: update (webhook проверен функцией telegram-webhook,<br/>200 она отдаст после обработки)
    C->>UC: getJoke({ category: "foo" })
    UC->>JC: getRandom("foo")
    JC->>J: GET /joke/foo?safe-mode

    alt Шуток не нашлось: HTTP 400, error: true, code 106
        J-->>JC: 400 { error: true, code: 106 }
        JC-->>UC: throw NotFoundError
        UC->>P: error(err) — через presentErrors
        P-->>UC: ❌ текст + подсказка формата
        UC-->>C: Reply { text }
        C->>TG: sendMessage
        TG-->>U: ❌ Не нашёл шуток в категории «foo».<br/>Формат: /joke или /joke [категория]
    else Сервис недоступен: таймаут 8 с, сеть, 5xx, не JSON, неизвестный формат
        J--xJC: нет ответа / 5xx / мусор
        JC-->>UC: throw ExternalServiceError
        UC->>UC: logger.warn (детали только в лог)
        UC->>P: error(err)
        P-->>UC: ⚠️ текст
        UC-->>C: Reply { text }
        C->>TG: sendMessage
        TG-->>U: ⚠️ Сервис шуток сейчас недоступен, попробуй позже.
    end

    Note over C,UC: Ошибка не выходит за пределы обработки этого update:<br/>бот продолжает отвечать на другие команды (NFR-2, AC-8)
```

🖼 Картинка: [svg/3-joke-failure.svg](svg/3-joke-failure.svg)

| Ответ JokeAPI | Тип ошибки | Ответ пользователю | Критерий |
|---|---|---|---|
| `400`, `error: true`, `code: 106` (категории нет, например `foo`, или нет безопасных шуток, например `Dark`) | `NotFoundError` | ❌ Не нашёл шуток в категории «…» + подсказка формата | AC-6 |
| Категория с не-буквами (`../x`, `a?b`) — до JokeAPI не доходит | `NotFoundError` | то же | защита URL |
| Таймаут, сетевая ошибка, `5xx`, `error: true` с другим `code`, тело не JSON, нет `joke` / `setup` / `delivery` | `ExternalServiceError` | ⚠️ Сервис шуток сейчас недоступен, попробуй позже. | AC-8 |

Назад: [UC-5 — успех](2-joke-success.md) · Дальше: [UC-6 — успех](4-dog-success.md)
