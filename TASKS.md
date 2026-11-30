# 📋 Задачи для бэкенда (Малик)

> **Репозиторий:** `backend-of-goldendrop` (`http://localhost:3001/api`)
> **Документация API:** `API.md`
> **Исполнитель:** Малик (с AI-агентом)
> **Общий трекер команды:** `GOLDEN-DROP/docs/task.md` (Фаза 10)

---

## ✅ Принятые задачи

### Фаза 8
- ✅ **TASK-801 [Малик]:** Мгновенная продажа скина (`POST /api/inventory/:id/sell`)
- ✅ **TASK-802 [Малик]:** Реалтайм-стрим лайв-дропов (`GET /api/drops/stream`) и реальный `onlineUsers`
- ✅ **TASK-803 [Малик]:** Промокоды (`POST /api/promo/redeem`) и ежедневный бонус (`POST /api/user/daily-bonus`)
- ✅ **TASK-804 [Малик]:** Контракт обмена скинов (`POST /api/inventory/trade-up`)
- ✅ **TASK-805 [Малик]:** Rate limiting и интеграционные автотесты

### Фаза 9
- ✅ **TASK-806 [Малик]:** Фикс `--experimental-sqlite` в `package.json` (`npm test` — 10/10 pass)
- ✅ **TASK-807 [Малик]:** Апгрейдер скинов (`GET /api/upgrade/targets`, `POST /api/upgrade`)
- ✅ **TASK-808 [Малик]:** Кейс-баттлы (`GET/POST /api/battles`, `join`, `start`)
- ✅ **TASK-809 [Малик]:** Админ-панель (`requireAdmin`, `/api/admin/cases`, `/api/admin/promo`, `/api/admin/users/:id/balance`)

---

## 📋 Текущие задачи (Фаза 10)

### TASK-810 [Малик]: Интерактивная OpenAPI / Swagger документация (`/api/docs`)
- **Статус:** 📋 BACKLOG
- **Приоритет:** 🔴 HIGH
- **Исполнитель:** Малик (с AI-агентом)
- **Прогресс:**
  - [ ] Добавить OpenAPI 3.0 спецификацию для всех эндпоинтов (Auth, Cases, Inventory, Market, Upgrade, Battles, Promo, User, Admin, Drops)
  - [ ] Подключить `/api/docs` (Swagger UI или лёгкий HTML/CDN viewer) и `/api/openapi.json`
  - [ ] Проверить авторизацию через Bearer-токен прямо в UI документации

---

### TASK-811 [Малик]: Таблица лидеров (`GET /api/leaderboard`)
- **Статус:** 📋 BACKLOG
- **Приоритет:** 🟡 MEDIUM
- **Исполнитель:** Малик (с AI-агентом)
- **Прогресс:**
  - [ ] Реализовать `GET /api/leaderboard?sort=inventory_value|cases_opened|best_drop&limit=20`
  - [ ] Возвращать публичный профиль игроков (без email/чувствительных данных), ранг и метрики
  - [ ] Обновить `API.md` и добавить тест в `tests/api.test.js`

---

### TASK-812 [Малик]: Система уведомлений (`/api/notifications`)
- **Статус:** 📋 BACKLOG
- **Приоритет:** 🟡 MEDIUM
- **Исполнитель:** Малик (с AI-агентом)
- **Прогресс:**
  - [ ] Добавить таблицу `notifications` в SQLite (`id`, `user_id`, `type`, `title`, `message`, `is_read`, `created_at`)
  - [ ] Создавать уведомления при продаже скина на маркетплейсе (`market_sell`), победе в кейс-баттле (`battle_win`) и активации промокода
  - [ ] Реализовать `GET /api/notifications` (с `unreadCount`) и `PATCH /api/notifications/read`
  - [ ] Обновить `API.md` и добавить тест в `tests/api.test.js`

---

### TASK-813 [Малик]: Health-метрики и бэкап SQLite
- **Статус:** 📋 BACKLOG
- **Приоритет:** 🟢 LOW
- **Исполнитель:** Малик (с AI-агентом)
- **Прогресс:**
  - [ ] Добавить `GET /api/health/details` (uptime, кол-во пользователей, кейсов, лотов, размер БД)
  - [ ] Добавить скрипт `"backup": "node ..."` в `package.json` для безопасного снапшота `goldendrop.db`
  - [ ] Обновить `API.md`
