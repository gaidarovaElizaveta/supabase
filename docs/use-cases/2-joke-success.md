# UC-5 «Получить шутку» · Сценарий успеха

`/joke programming` — пользователь получает шутку из выбранной категории.
Проверки webhook (secret token, JSON, лимит, дедупликация) те же, что и в [динамике /weather](../diagrams/c4/5-dynamic-weather.md), поэтому здесь они показаны одним шагом.
Функция `telegram-webhook` отвечает Telegram `200` только после обработки команды.

```mermaid
sequenceDiagram
    autonumber
    actor U as Пользователь
    participant TG as Telegram Bot API
    participant A as Edge Function<br/>telegram-webhook
    participant C as commandController
    participant UC as getJoke<br/>(UC-5, application/getJoke.ts)
    participant JC as jokeApiClient
    participant J as JokeAPI
    participant P as jokePresenter

    U->>TG: /joke programming
    TG->>A: POST /functions/v1/telegram-webhook
    A->>A: secret token ✓, JSON ✓, update_id новый
    A->>C: await handleUpdate(update)
    C->>C: команда joke → UC-5,<br/>аргументов ≤ 1
    C->>UC: getJoke({ category: "programming" })
    UC->>UC: категория — только латинские буквы,<br/>пусто → Any
    UC->>JC: getRandom("programming")
    JC->>J: GET /joke/programming?safe-mode
    J-->>JC: 200, error: false, type: twopart
    JC-->>UC: Joke { setup, delivery }
    UC->>P: joke(joke)
    P-->>UC: 😄 завязка + пустая строка + развязка
    UC-->>C: Reply { text }
    C->>TG: sendMessage (reply)
    TG-->>U: 😄 Hey, wanna hear a joke?<br/><br/>Parsing HTML with regex.
    C-->>A: готово
    A-->>TG: 200 ok (после обработки)
```

🖼 Картинка: [svg/2-joke-success.svg](svg/2-joke-success.svg)

| Шаг | Правило | Откуда |
|---|---|---|
| 5 | `/joke a b` → «🤔 Не понял запрос.» + подсказка формата (сценарий не идёт дальше) | ТЗ FR-2.5, AC-7 |
| 7 | Регистр категории не важен: JokeAPI сам приводит его (проверено: `programming` → `Programming`) | FR-2.1, AC-3 |
| 9 | Всегда `safe-mode` | FR-2.3 |
| 12–14 | `single` → текст; `twopart` → завязка, пустая строка, развязка. Текст не переводится и экранируется | FR-2.4, AC-4, AC-5 |

Назад: [Юзкейсы](1-use-cases.md) · Дальше: [UC-5 — отказ](3-joke-failure.md)
