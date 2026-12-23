# UC-7, UC-8 «Сообщения в базе» · Сценарии отказа

Где может сломаться запрос к функции `messages` и что получит клиент. Технические подробности (текст ошибки
PostgREST или сети) клиенту не отдаются — только в лог (Dashboard → Edge Functions → messages → Logs).

```mermaid
sequenceDiagram
    autonumber
    actor K as Клиент API
    participant F as Edge Function messages
    participant UC as saveMessage / listMessages<br/>(UC-7 / UC-8)
    participant A as messageSupabaseClient<br/>(supabase-js)
    participant PR as PostgREST → Postgres
    participant L as Лог функции

    K->>F: GET или POST /functions/v1/messages

    alt нет Authorization или чужой секрет
        F->>L: warn: неверный Authorization
        F-->>K: 401 {"error":"unauthorized"}
    else неверный формат: не JSON, chat_id строкой, sent_at «вчера»
        F-->>K: 400 {"error":"bad_request","field":"sent_at","message":"…"}
    else нарушено правило: limit 500, text длиннее 4096
        F->>UC: вызов юзкейса
        UC--xF: ValidationError MESSAGE_FIELD_INVALID { field, max }
        F-->>K: 400 {"error":"bad_request","field":"text","message":"text: строка не длиннее 4096 символов"}
    else база недоступна: PostgREST или Postgres остановлен, таймаут 8 с, ошибка запроса
        F->>UC: вызов юзкейса
        UC->>A: create / latest
        A->>PR: HTTP-запрос
        PR--xA: { error } или сбой сети
        A--xUC: ExternalServiceError DATABASE_UNAVAILABLE
        UC--xF: та же ошибка
        F->>L: error: база недоступна (ключ замаскирован)
        F-->>K: 503 {"error":"database"}
    else нет SUPABASE_URL или SUPABASE_SERVICE_ROLE_KEY
        F-->>K: 500 {"error":"configuration"}
    end
```

🖼 Картинка: [svg/8-messages-failure.svg](svg/8-messages-failure.svg)

| Отказ | Где ловим | Ответ | Критерий |
|---|---|---|---|
| Нет или чужой `Authorization` | Edge Function | `401` | AC-1 |
| Тело не JSON / не объект, поле не того типа, `sent_at` не дата | Edge Function (формат) | `400` с `field` | FR-4 |
| `chat_id` = 0, `message_id` ≤ 0, длины, `limit` вне 1–100 | юзкейс → `ValidationError` | `400` с `field` и пределом | AC-5, AC-6 |
| PostgREST или Postgres недоступен, таймаут, SDK вернул `{ error }` | адаптер → `ExternalServiceError` | `503`, подробности в лог | AC-7 |
| Нет `SUPABASE_URL` или `SUPABASE_SERVICE_ROLE_KEY` | при старте функции | `500 configuration` + строка в лог | FR-4 |
| Непредвиденная ошибка (баг) | Edge Function | `500 internal` + лог | FR-4 |

Назад: [UC-8 — последние сообщения](7-messages-list.md) · [Юзкейсы](1-use-cases.md)
