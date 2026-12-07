# Модуль «Безопасность» (UI: Настройки)

Учётки, роли и видимость разделов CRM (`allowedModules`); настройка Feedback API / email.

## Права

- `ModuleKey`: `security` (права не переименовывали)
- UI: `/settings/security` (редирект с `/settings` и старого `/security`)
- Вкладки: «Учётки» | «Замечания / API»
- Обычно только роль владельца
- Пункт сайдбара: «Настройки»

## Роли

Ровно 4 роли; учёток (людей) может быть много — у каждой одна роль. Прорабов и менеджеров — сколько нужно.

| Роль | Смысл |
|------|--------|
| `owner` | Полный контур: клиенты, договоры, безопасность, замечания… Минимум один; последнего нельзя удалить/снять |
| `developer` | Обновления / контроль, без PII клиентов |
| `manager` | Свои клиенты (`createdBy`) |
| `foreman` | Контроль объекта по назначению (`foremanUserId`); старт `/control` |

Модули: пресет роли при смене роли; уже сохранённые `allowedModules` на учётке не затираются при открытии.

Демо-сиды: `owner`/`owner123` (Даниил), `developer`/`developer123`, `foreman`/`foreman123`, `manager`/`manager123`.

## Данные

| Что | Где |
|-----|-----|
| Пользователи (seed) | `data/users.json` |
| Пользователи (runtime) | localStorage `samostroy:v1:users_v4` (не Postgres) |
| Права / шаблоны | `data/permissions.json` |
| Сессия | localStorage `samostroy:session` |
| Feedback API URL/token | localStorage / env (см. feedback.md) |

## Связанный код

- `src/components/security/SecurityPage.tsx`
- `src/contexts/AuthContext.tsx`
