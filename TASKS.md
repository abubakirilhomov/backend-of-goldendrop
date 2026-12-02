# 📋 Задачи для бэкенда (Малик)

> **Репозиторий:** `backend-of-goldendrop` (`http://localhost:3001/api`)
> **Документация API:** `API.md` | **Swagger:** `http://localhost:3001/api/docs`
> **Исполнитель:** Малик (с AI-агентом)
> **Общий трекер команды:** `GOLDEN-DROP/docs/task.md` (Фаза 12)

---

## ✅ Принятые задачи

- **Фаза 8 (`TASK-801`–`TASK-805`):** Quick Sell, SSE-стрим дропов, промокоды, дейли-бонус, Trade-Up, rate limit, автотесты
- **Фаза 9 (`TASK-806`–`TASK-809`):** фикс `--experimental-sqlite`, Skin Upgrader, Case Battles, Admin API
- **Фаза 10 (`TASK-810`–`TASK-813`):** OpenAPI `/api/docs`, Leaderboard, Notifications, Health/Backup
- **Фаза 11 (`TASK-814`–`TASK-817`):** JWT Refresh Rotation + Logout, Achievements, Referrals, Provably Fair (15/15 тестов)

---

## 📋 Текущие задачи (Фаза 12)

### TASK-818 [Малик]: WebSocket / SSE для Case Battles в реальном времени
- **Статус:** 📋 BACKLOG
- **Приоритет:** 🔴 HIGH
- **Исполнитель:** Малик (с AI-агентом)
- **Прогресс:**
  - [ ] Добавить стрим событий комнат баттлов (`GET /api/battles/stream` или WebSocket): создание комнаты, вход игрока, раунды, итог
  - [ ] Обновить OpenAPI, `API.md` и добавить тест в `tests/api.test.js`

---

### TASK-819 [Малик]: Аудит-логи действий администратора (`/api/admin/audit-logs`)
- **Статус:** 📋 BACKLOG
- **Приоритет:** 🟡 MEDIUM
- **Исполнитель:** Малик (с AI-агентом)
- **Прогресс:**
  - [ ] Добавить таблицу `admin_audit_logs` в SQLite (`id`, `admin_id`, `action`, `target_id`, `payload`, `created_at`)
  - [ ] Логировать изменения кейсов, промокодов и корректировки баланса
  - [ ] Реализовать `GET /api/admin/audit-logs` с пагинацией и фильтром по `action`
  - [ ] Обновить OpenAPI, `API.md` и добавить тест в `tests/api.test.js`

---

### TASK-820 [Малик]: Docker-упаковка (`Dockerfile`, `docker-compose.yml`)
- **Статус:** 📋 BACKLOG
- **Приоритет:** 🟡 MEDIUM
- **Исполнитель:** Малик (с AI-агентом)
- **Прогресс:**
  - [ ] Добавить `Dockerfile` (Node 23 + том для `/app/data`) и `.dockerignore`
  - [ ] Добавить `docker-compose.yml` для запуска бэкенда с пробросом порта `3001`
  - [ ] Обновить `API.md` / `README.md` с инструкцией запуска в Docker
