# C4 · Deployment — машина разработчика

Бот локально не обслуживает Telegram: на ноутбуке — репозиторий, тесты и Supabase CLI, которым функции
выкатываются в облако и задаются секреты. Публичный адрес и туннель не нужны: webhook всегда указывает
на облачную функцию `telegram-webhook` ([production](4-2-deployment-production.md)).

```mermaid
---
title: "01-bot · Deployment · машина разработчика"
---
flowchart TB
  subgraph mac["Ноутбук разработчика · macOS"]
    direction TB
    repo["`**Репозиторий 01-bot**
supabase/src, supabase/functions,
supabase/config.toml`"]
    subgraph node1["Процесс Node.js ≥ 23.6 · npm test"]
      tests["`**supabase/tests/*.test.ts**
node --test, типы TS отбрасывает Node;
включая architecture.test.ts`"]
    end
    subgraph cli1["Supabase CLI"]
      deploy["`**supabase functions deploy --use-api**
отправляет исходники,
сборка на стороне Supabase`"]
      secretsCmd["`**supabase secrets set**
--env-file supabase/functions/.env`"]
    end
    files[("`**supabase/functions/.env**
секреты, в .gitignore;
образец .env.example`")]
  end

  subgraph cloud["Supabase · облако"]
    mgmt["`**Management API**
api.supabase.com`"]
    project["`**Проект 01-bot**
Edge Functions + Secrets`"]
  end

  telegram["`**Telegram Bot API**
[Software System, внешняя]`"]

  tests -- "импортирует" --> repo
  deploy -- "читает функции и config.toml" --> repo
  secretsCmd -. "читает" .-> files
  deploy -- "`deploy
[HTTPS, access token CLI]`" --> mgmt
  secretsCmd -- "`secrets set
[HTTPS, access token CLI]`" --> mgmt
  mgmt -- "обновляет" --> project
  telegram -- "`webhook — только в облако
[HTTPS + secret token]`" --> project

  classDef container fill:#438dd5,stroke:#3c7fc0,color:#ffffff
  classDef external fill:#8a8a8a,stroke:#6b6b6b,color:#ffffff
  class repo,tests,deploy,secretsCmd,files,project container
  class telegram,mgmt external
  style mac fill:#ffffff,stroke:#444444,stroke-dasharray:6 4,color:#444444
  style cloud fill:#ffffff,stroke:#444444,stroke-dasharray:6 4,color:#444444
  style node1 fill:#f3f8fd,stroke:#5d82a8,color:#2b4a6b
  style cli1 fill:#f3f8fd,stroke:#5d82a8,color:#2b4a6b
```

🖼 Картинка: [svg/4-1-deployment-local.svg](svg/4-1-deployment-local.svg)

| Узел | Что запущено | Конфигурация |
|---|---|---|
| Ноутбук | `npm test` — все тесты, в том числе проверка слоёв; Docker не нужен | секреты тестам не нужны |
| Supabase CLI | `supabase functions deploy --use-api`, `supabase secrets set --env-file supabase/functions/.env` | `supabase/config.toml` (`verify_jwt = false`); `.env` — в `.gitignore` |
| Management API | принимает исходники и секреты, собирает функции на своей стороне | доступ по токену, с которым вошёл CLI |

Локальный запуск функций `supabase functions serve` возможен, но требует Docker; основной путь — тесты локально,
проверка вживую — в облаке.

Назад: [Компоненты UC-6](3-6-components-dog.md) · Дальше: [Deployment — production](4-2-deployment-production.md)
