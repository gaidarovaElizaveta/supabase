# UC-7 «Сохранить сообщение» · Сценарий успеха

`POST /functions/v1/messages` — клиент API присылает сообщение чата, функция записывает его в `telegram_messages`.
Повтор того же `(chat_id, message_id)` безопасен: строка не перезаписывается, ответ `200 created:false`.
В базу функция ходит через SDK `supabase-js` и PostgREST (способ 3), а не прямым соединением.
ТЗ — [05-messages](../specs/05-messages.md).

```mermaid
sequenceDiagram
    autonumber
    actor K as Клиент API<br/>(curl, скрипт)
    participant F as Edge Function messages<br/>(_shared/messages.ts)
    participant UC as saveMessage<br/>(UC-7, application/saveMessage.ts)
    participant A as messageSupabaseClient<br/>(adapters, supabase-js)
    participant PR as PostgREST<br/>(через Kong /rest/v1)
    participant DB as Postgres<br/>telegram_messages

    K->>F: POST /functions/v1/messages<br/>Authorization: Bearer WEBHOOK_SECRET<br/>{chat_id, message_id, …, sent_at: 1766300000}
    F->>F: метод ✓, секрет ✓ (постоянное время)<br/>application/json ✓, тело ≤ 256 КБ, JSON ✓
    F->>F: формат: snake_case → chatId…,<br/>Unix-время → Date
    F->>UC: saveMessage({ chatId, messageId, username: "@ivan", …, sentAt })
    UC->>UC: правила: ID, длины, дата,<br/>"@ivan" → "ivan", "" → null
    UC->>A: create(message)
    A->>PR: from("telegram_messages").upsert(row,<br/>{ onConflict: "chat_id,message_id", ignoreDuplicates: true })<br/>.select("message_id") → HTTP POST, ключ service_role
    PR->>DB: insert … on conflict (chat_id, message_id)<br/>do nothing returning message_id

    alt новое сообщение
        DB-->>PR: 1 строка
        PR-->>A: { data: [строка], error: null }
        A-->>UC: true
        UC-->>F: { created: true, message }
        F-->>K: 201 {"created":true,"message":{…}}
    else такое уже есть
        DB-->>PR: 0 строк
        PR-->>A: { data: [], error: null }
        A-->>UC: false
        UC-->>F: { created: false, message }
        F-->>K: 200 {"created":false,"message":{…}}
    end
```

🖼 Картинка: [svg/6-messages-save.svg](svg/6-messages-save.svg)

| Шаг | Правило | Где |
|---|---|---|
| 2 | Секрет проверяется до чтения тела | Edge Function, FR-1 |
| 3 | Только формат: типы полей, `sent_at` из Unix-времени или ISO 8601 | Edge Function |
| 5 | `chat_id` ≠ 0, `message_id` > 0, `text` ≤ 4096, имя ≤ 256, username ≤ 64 | юзкейс, FR-2 |
| 7 | Запрос собирается методами SDK; значения уходят данными HTTP-запроса, SQL из них безопасно собирает PostgREST | адаптер, M-4 |
| 7 | Имена таблицы и колонок проверяются типами схемы (`deno check`) | адаптер, M-12 |
| 8 | Дубль не перезаписывается | PostgREST, M-5, AC-3 |

Назад: [Юзкейсы](1-use-cases.md) · Дальше: [UC-8 — последние сообщения](7-messages-list.md)
