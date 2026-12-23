# Спецификации

| Документ | О чём |
|---|---|
| [functional.md](functional.md) | Функциональность: команды, юзкейсы UC-1…UC-8, правила ввода, сообщения об ошибках, внешние сервисы |
| [architecture.md](architecture.md) | Архитектура: Edge Functions Supabase, слои, composition root, база Postgres, где что лежит в коде |
| [security.md](security.md) | Безопасность канала Telegram ↔ бот: secret token, `verify_jwt = false`, защита `set-webhook` и `messages`, база, уровни защиты, ротация секрета |

## ТЗ на доработки (черновики)

| Документ | О чём |
|---|---|
| [03-joke.md](03-joke.md) | Команда `/joke` — случайная шутка через JokeAPI |
| [04-dog.md](04-dog.md) | Команда `/dog` — случайное фото собаки через Dog CEO API |
| [05-messages.md](05-messages.md) | Edge Function `messages` — запись и чтение сообщений чатов в Postgres через `supabase-js` и PostgREST |

Юзкейсы и сценарии по этим ТЗ — [../use-cases](../use-cases/1-use-cases.md).

Диаграммы к спецификациям — в [../diagrams](../diagrams/README.md).
