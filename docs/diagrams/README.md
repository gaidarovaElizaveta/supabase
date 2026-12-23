# Диаграммы 01-bot

В каждой папке лежат `.md` с блоком Mermaid (это источник) и готовые картинки в `svg/`.

```
docs/
  diagrams/c4/   архитектура по модели C4: контекст, контейнеры, компоненты по юзкейсам, deployment, динамика
  use-cases/     юзкейсы: кто что делает и как идут сценарии успеха и отказа
```

Зелёной рамкой на диаграммах отмечено новое по ТЗ [03-joke](../specs/03-joke.md) и [04-dog](../specs/04-dog.md)
(`/joke`, `/dog`), оранжевой — по ТЗ [05-messages](../specs/05-messages.md) (функция `messages` и база Postgres),
чтобы было видно, что добавилось.

## C4 — архитектура

| Диаграмма | Что показывает |
|---|---|
| [1. Контекст](c4/1-context.md) | Пользователь, клиент API, бот и внешние системы: Telegram, WeatherAPI, Frankfurter, JokeAPI, Dog CEO |
| [2. Контейнеры](c4/2-containers.md) | Пользователь, разработчик, клиент API; Edge Functions `telegram-webhook`, `set-webhook`, `health`, `messages`, база Postgres и Supabase Secrets в проекте Supabase. Общий код и CLI — не контейнеры (уровень 3 и deployment) |
| [3.1 Компоненты: /start](c4/3-1-components-start.md) | UC-1 showHelp: Edge Function `telegram-webhook` → presentation → application |
| [3.2 Компоненты: /weather](c4/3-2-components-weather.md) | UC-2 getCurrentWeather → weatherApiClient |
| [3.3 Компоненты: /convert](c4/3-3-components-convert.md) | UC-3 convertCurrency → frankfurterClient, справочник валют |
| [3.4 Компоненты: /convert без аргументов](c4/3-4-components-currencies.md) | UC-4 listCurrencies |
| [3.5 Компоненты: /joke](c4/3-5-components-joke.md) | UC-5 getJoke → jokeApiClient |
| [3.6 Компоненты: /dog](c4/3-6-components-dog.md) | UC-6 getRandomDogPhoto → dogCeoClient, `sendPhoto` |
| [3.7 Компоненты: функция messages](c4/3-7-components-messages.md) | UC-7 saveMessage, UC-8 listMessages: Edge Function (HTTP) → `messageService` → юзкейсы → `messageSupabaseClient` (supabase-js) → Kong → PostgREST → Postgres |
| [4.1 Deployment: машина разработчика](c4/4-1-deployment-local.md) | `deno task dev:start`: минимальный стек Supabase в Docker (Postgres с `telegram_messages`, PostgREST, Kong, Edge Runtime), туннель cloudflared, отдельный dev-бот, pgAdmin |
| [4.2 Deployment: продакшен](c4/4-2-deployment-production.md) | Проект Supabase: Edge Runtime, четыре функции, PostgREST, Postgres, Secrets, `set-webhook`, `health`, `supabase db push` |
| [5. Динамика: /weather](c4/5-dynamic-weather.md) | Путь одного запроса через Edge Function и все слои, включая проверки webhook; `200` после обработки |

На диаграммах компонентов пунктирная стрелка юзкейс → presenter — временное исключение из правила зависимостей
(см. [AGENTS.md](../../AGENTS.md)). Уровень «код» не рисуем отдельно: это сам `supabase/src/`.

## Use cases — юзкейсы и сценарии

| Диаграмма | Что показывает |
|---|---|
| [Диаграмма юзкейсов](../use-cases/1-use-cases.md) | UC-1…UC-8: пользователь, клиент API, команды, внешние системы и Postgres |
| [UC-5 /joke — успех](../use-cases/2-joke-success.md) | Шутка из категории: от сообщения до ответа |
| [UC-5 /joke — отказ](../use-cases/3-joke-failure.md) | Шуток не нашлось · JokeAPI недоступен |
| [UC-6 /dog — успех](../use-cases/4-dog-success.md) | Фото картинкой через `sendPhoto` по URL |
| [UC-6 /dog — отказ](../use-cases/5-dog-failure.md) | Dog CEO недоступен · Telegram не отправил фото |
| [UC-7 сохранить сообщение](../use-cases/6-messages-save.md) | `POST /messages`: формат → правила → `insert … on conflict`; новое (201) или дубль (200) |
| [UC-8 последние сообщения](../use-cases/7-messages-list.md) | `GET /messages?chat_id=&limit=`: правила → `select` → JSON |
| [UC-7, UC-8 — отказы](../use-cases/8-messages-failure.md) | 401 · 400 формат · 400 правило · 503 база недоступна · 500 нет конфигурации |

## Как смотреть

- **SVG** — в папках `c4/svg/` и `../use-cases/svg/`: открываются в браузере, Finder (пробел — Quick Look), Figma, VS Code.
- **GitHub** рисует Mermaid прямо в `.md`-файлах.
- **Онлайн**: блок ```` ```mermaid ```` можно вставить в https://mermaid.live и отредактировать.

## Как обновить

Источник правды — блок ```` ```mermaid ```` в `.md`. После правки перегенерируйте SVG всех групп:

```bash
npm run docs:diagrams
```

Скрипт [scripts/render-diagrams.ts](../../scripts/render-diagrams.ts) обходит подпапки `docs/diagrams/` и `docs/use-cases/`, берёт `.md`, имя которых начинается с цифры,
и кладёт `.svg` в `svg/` рядом. Рендерит через установленный Google Chrome (путь можно задать в `CHROME_PATH`) и Mermaid с CDN.
Новых npm-зависимостей нет. Новая группа — это новая подпапка в `docs/diagrams/`.

## Обозначения

| Фигура | Значение |
|---|---|
| Тёмно-синий овал | Пользователь (Person / Actor) |
| Синий блок | Наша система (тёмный) / контейнер (средний) / компонент (светлый) |
| Серый блок | Внешняя система, которой мы не управляем |
| Овал внутри рамки «01-bot» | Юзкейс |
| Зелёная рамка | Новое по ТЗ `/joke` и `/dog` |
| Оранжевая рамка | Новое по ТЗ `messages`: функция, база, клиент API |
| Цилиндр | Хранилище данных: база Postgres или Supabase Secrets (переменные окружения функций) |
| Пунктирная рамка | Граница: система, машина, контейнер или слой |
| Пунктирная стрелка юзкейс → presenter | Временное исключение из правила зависимостей |
| `alt` на диаграмме последовательности | Взаимоисключающие ветки сценария |

Спецификации (функциональность, архитектура, безопасность канала Telegram ↔ бот) — в [../specs](../specs/README.md).
