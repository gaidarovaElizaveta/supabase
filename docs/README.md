# Документация 01-bot

| Папка | Что внутри |
|---|---|
| [specs/](specs/README.md) | Спецификации: что бот делает, как устроен (Supabase Edge Functions, Postgres, админка на Render), как защищён; ТЗ на `/joke`, `/dog`, функцию `messages`, журнал переписки и админку |
| [api/](api/admin-api.md) | Контракт HTTP API админки: `admin-chats`, `admin-messages`, пагинация, ошибки, CORS — по нему пишутся Edge-функции и фронтенд |
| [use-cases/](use-cases/1-use-cases.md) | Юзкейсы UC-1…UC-10 и сценарии успеха/отказа для `/joke`, `/dog` и функции `messages` |
| [diagrams/](diagrams/README.md) | C4: контекст, контейнеры (включая админку на Render), компоненты по юзкейсам, deployment (машина разработчика, Supabase, Render); ER-диаграмма базы; Mermaid в `.md` + `.svg` |

SVG перегенерируются командой `npm run docs:diagrams` из `diagrams/*/*.md` и `use-cases/*.md`.
Фронтенд админки — отдельный репозиторий `bot-frontend` со своей документацией (`docs/architecture.md`). Правила проекта для людей и агентов — [AGENTS.md](../AGENTS.md).
