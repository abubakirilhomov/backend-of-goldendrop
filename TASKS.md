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

### Фаза 10
- ✅ **TASK-810 [Малик]:** Интерактивная OpenAPI / Swagger документация (`/api/docs`, `/api/openapi.json`)
- ✅ **TASK-811 [Малик]:** Таблица лидеров (`GET /api/leaderboard`)
- ✅ **TASK-812 [Малик]:** Система уведомлений (`GET /api/notifications`, `PATCH /api/notifications/read`)
- ✅ **TASK-813 [Малик]:** Health-метрики (`GET /api/health/details`) и скрипт бэкапа SQLite (`npm run backup`)

---

> Все задачи Малика (Фазы 8–10, `TASK-801`–`TASK-813`) выполнены и протестированы!
