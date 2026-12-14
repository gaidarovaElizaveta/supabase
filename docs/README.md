# Документация 01-bot

| Папка | Что внутри |
|---|---|
| [specs/](specs/README.md) | Спецификации: что бот делает, как устроен (Supabase Edge Functions), как защищён |
| [use-cases/](use-cases/1-use-cases.md) | Юзкейсы UC-1…UC-6 и сценарии успеха/отказа для `/joke` и `/dog` |
| [diagrams/](diagrams/README.md) | C4: контекст, контейнеры, компоненты по юзкейсам, deployment (машина разработчика и Supabase); Mermaid в `.md` + `.svg` |

SVG перегенерируются командой `npm run docs:diagrams` из `diagrams/*/*.md` и `use-cases/*.md`. Правила проекта для людей и агентов — [AGENTS.md](../AGENTS.md).
