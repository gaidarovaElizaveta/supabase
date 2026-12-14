# Спецификации

| Документ | О чём |
|---|---|
| [functional.md](functional.md) | Функциональность: команды, юзкейсы UC-1…UC-6, правила ввода, сообщения об ошибках, внешние сервисы |
| [architecture.md](architecture.md) | Архитектура: Edge Functions Supabase, три слоя, composition root, где что лежит в коде |
| [security.md](security.md) | Безопасность канала Telegram ↔ бот: secret token, `verify_jwt = false`, защита `set-webhook`, уровни защиты, ротация секрета |

## ТЗ на новые команды (черновики)

| Документ | О чём |
|---|---|
| [03-joke.md](03-joke.md) | Команда `/joke` — случайная шутка через JokeAPI |
| [04-dog.md](04-dog.md) | Команда `/dog` — случайное фото собаки через Dog CEO API |

Юзкейсы и сценарии по этим ТЗ — [../use-cases](../use-cases/1-use-cases.md).

Диаграммы к спецификациям — в [../diagrams](../diagrams/README.md).
