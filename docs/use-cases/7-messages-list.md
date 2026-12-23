# UC-8 «Последние сообщения чата» · Сценарий успеха

`GET /functions/v1/messages?chat_id=…&limit=…` — клиент API получает историю чата, новые сообщения сначала.
ТЗ — [05-messages](../specs/05-messages.md).

```mermaid
sequenceDiagram
    autonumber
    actor K as Клиент API<br/>(curl, скрипт)
    participant F as Edge Function messages<br/>(_shared/messages.ts)
    participant UC as listMessages<br/>(UC-8, application/listMessages.ts)
    participant A as messageSupabaseClient<br/>(adapters, supabase-js)
    participant PR as PostgREST<br/>(через Kong /rest/v1)
    participant DB as Postgres<br/>telegram_messages

    K->>F: GET /functions/v1/messages?chat_id=-100123&limit=5<br/>Authorization: Bearer WEBHOOK_SECRET
    F->>F: метод ✓, секрет ✓
    F->>F: формат: chat_id и limit — целые числа из строки запроса
    F->>UC: listMessages({ chatId: -100123, limit: 5 })
    UC->>UC: chatId ≠ 0, limit 1–100<br/>(нет limit → 20)
    UC->>A: latest(-100123, 5)
    A->>A: собирает запрос (query builder):<br/>.from().select().eq("chat_id", …)<br/>.order("sent_at", desc).limit(5)
    A->>PR: await → GET /rest/v1/telegram_messages?<br/>chat_id=eq.-100123&order=sent_at.desc,…&limit=5
    PR->>DB: select … where chat_id = … order by sent_at desc limit 5
    DB-->>PR: строки
    PR-->>A: { data: [JSON], error: null }
    A-->>UC: StoredChatMessage[]
    UC-->>F: сообщения
    F->>F: модель → JSON в snake_case, даты ISO 8601
    F-->>K: 200 {"messages":[{chat_id, message_id, …, sent_at, created_at}]}
```

🖼 Картинка: [svg/7-messages-list.svg](svg/7-messages-list.svg)

| Шаг | Правило | Где |
|---|---|---|
| 3 | `chat_id=abc` → `400` ещё до юзкейса | Edge Function |
| 5 | `limit=500` → `400`, `field: "limit"` | юзкейс, FR-3, AC-5 |
| 7 | Пока нет `await`, запрос только собирается; уходит он одним HTTP-запросом | адаптер |
| 9 | Индекс `(chat_id, sent_at desc)` — выборка без полного прохода по таблице | миграция |

Назад: [UC-7 — сохранить сообщение](6-messages-save.md) · Дальше: [UC-7, UC-8 — отказы](8-messages-failure.md)
