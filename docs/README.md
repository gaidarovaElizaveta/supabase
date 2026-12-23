# Документация 01-bot

| Папка | Что внутри |
|---|---|
| [specs/](specs/README.md) | Спецификации: что бот делает, как устроен (Supabase Edge Functions, Postgres), как защищён; ТЗ на `/joke`, `/dog` и функцию `messages` |
| [use-cases/](use-cases/1-use-cases.md) | Юзкейсы UC-1…UC-8 и сценарии успеха/отказа для `/joke`, `/dog` и функции `messages` |
| [diagrams/](diagrams/README.md) | C4: контекст, контейнеры, компоненты по юзкейсам, deployment (машина разработчика и Supabase); Mermaid в `.md` + `.svg` |

SVG перегенерируются командой `npm run docs:diagrams` из `diagrams/*/*.md` и `use-cases/*.md`. Правила проекта для людей и агентов — [AGENTS.md](../AGENTS.md).
