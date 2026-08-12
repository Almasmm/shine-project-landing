# Maison Restaurant Group — ERP & Event Platform

Полноценная full-stack система управления ресторанной группой: премиальный публичный сайт
с онлайн-заявками на мероприятия + единая административная система (ERP) для владельца
сети ресторанов.

**Стек:** Laravel 13 (PHP 8.3, REST API, Sanctum) · MySQL 8 · React 19 (Vite, TanStack Query,
Tailwind CSS 4, Recharts, Radix UI).

> Все рестораны, компании и данные в проекте — вымышленные демо-данные.

## Возможности

**Публичный сайт** (`/`)
- Лендинг ресторанной группы, каталог из 6 demo-ресторанов, страницы ресторанов (`/restaurants/{slug}`)
- Multi-step заявка на мероприятие: ресторан → дата → время (реальная проверка занятости через API,
  overlap-контроль подтвержденных событий по залам) → гости/формат → контакты → подтверждение
- Контактная форма (сохраняется в БД, видна в админке)

**Dashboard** (`/dashboard`)
- Обзор группы: KPI (выручка, расходы, прибыль, cash flow, средний чек) с сравнением периодов,
  график «Выручка и прибыль», Restaurant Performance с сортировкой и метками «Лучший результат» /
  «Требует внимания»
- Глобальные фильтры: селектор ресторана («Все рестораны» / конкретный) и период
  (сегодня / вчера / 7 / 30 дней / месяц / год / произвольный диапазон)
- Продажи: заказы по часам, по ресторанам, способы оплаты, топ блюд, категории
- Финансы: доходы/расходы (CRUD), P&L, Cash Flow (по видам деятельности), счета с балансами,
  дебиторская/кредиторская задолженность со статусами и регистрацией оплат
- Склад: остатки по складам, статусы IN_STOCK/LOW/OUT, история движений, инвентаризационные
  корректировки; центральный склад + перемещения между складами со статусами
- Закупки: заказы поставщикам; приемка увеличивает остатки, пересчитывает средневзвешенную цену
  и создает задолженность поставщику (в одной DB-транзакции)
- Поставщики: объемы закупок, долги, последние поставки
- Меню и Food Cost: технологические карты, автоматический расчет себестоимости из средних
  закупочных цен, маржа и Food Cost % по каждому блюду
- Списания: уменьшают остатки, создают движения, аналитика по причинам и ресторанам
- Сотрудники и зарплаты: ведомости по месяцам, премии/штрафы/авансы, выплата создает
  финансовую операцию
- Events CRM: все заявки с сайта, статусы NEW → CONTACTED → NEGOTIATION → CONFIRMED →
  COMPLETED/CANCELLED, календарь (месяц/неделя), проверка конфликтов при подтверждении
- Отчеты: сравнение ресторанов по 7 метрикам, стоимость запасов, сводные таблицы
- Настройки: компания, пользователи и роли, обращения с сайта, журнал аудита
- Уведомления, глобальный поиск по 7 сущностям

**Роли и безопасность**
- OWNER / ADMIN / ACCOUNTANT / RESTAURANT_MANAGER / WAREHOUSE_MANAGER
- Авторизация проверяется на backend (Gates + скоуп ресторанов); менеджер ресторана не может
  получить данные чужого ресторана даже прямым запросом к API
- Sanctum tokens, rate limiting, Form Request валидация, soft delete + журнал аудита
  для финансовых записей

## Требования

- PHP 8.3+ (расширения: pdo_mysql, mbstring, openssl, fileinfo, curl)
- Composer 2
- MySQL 8+
- Node.js 20+

## Установка

### 1. База данных

```sql
CREATE DATABASE restaurant_erp CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### 2. Backend (Laravel)

```bash
cd backend
composer install
cp .env.example .env          # проверьте DB_* параметры
php artisan key:generate
php artisan migrate --seed    # ~30 сек: 12 месяцев истории, ~85 000 заказов
php artisan storage:link
php artisan serve             # http://localhost:8000
```

Очереди и планировщик для демо не обязательны; при необходимости:
`php artisan queue:work` и `php artisan schedule:work`.

### 3. Frontend (React)

```bash
cd frontend
npm install
cp .env.example .env          # VITE_API_URL=http://localhost:8000/api
npm run dev                   # http://localhost:5173
```

## Демо-доступы

| Роль | Email | Пароль |
|---|---|---|
| Владелец | `owner@maison.kz` | `password` |
| Бухгалтер | `accountant@maison.kz` | `password` |
| Менеджер ресторана (Aurum) | `manager@maison.kz` | `password` |
| Заведующий складом | `warehouse@maison.kz` | `password` |

## API

Базовый URL: `http://localhost:8000/api`.

- Публичные: `GET /public/restaurants`, `GET /public/restaurants/{slug}`,
  `GET /public/restaurants/{slug}/availability?date=&duration=&event_space_id=`,
  `POST /public/bookings`, `POST /public/contact`
- Auth: `POST /login`, `POST /logout`, `GET /me`, `POST /forgot-password`, `POST /reset-password`
- Защищенные (Bearer token): `/dashboard/*`, `/reports/*`, `/transactions`, `/accounts`, `/debts`,
  `/inventory/*`, `/purchases`, `/transfers`, `/suppliers`, `/write-offs`, `/menu/*`, `/employees`,
  `/payroll`, `/events`, `/restaurants`, `/users`, `/notifications`, `/search`, `/media` и др.
  Полный список: `php artisan route:list`.

Все списки поддерживают пагинацию, а также фильтры `restaurant_id`, `preset`/`date_from`/`date_to`,
`status`, `search` и др. там, где это применимо.

## Тесты

```bash
cd backend
php artisan test
```

Покрыто: аутентификация, авторизация и изоляция ресторанов, создание заявок и overlap-детект,
валидация вместимости, приемка закупок (остатки, средняя цена, задолженность), списания
(включая откат при нехватке остатков), перемещения, расчет Food Cost, попадание расходов в P&L.

## Архитектура

```
backend/               Laravel 13 API
  app/Models           33 Eloquent-модели
  app/Services         InventoryService, ReportService, AvailabilityService
  app/Http/Controllers/Api  22 контроллера
  database/migrations  9 доменных миграций (36 таблиц)
  database/seeders     Core / Supply / People / History (12 месяцев данных)
frontend/              React SPA
  src/pages/public     лендинг, рестораны, booking, контакты
  src/pages/dashboard  20 страниц ERP
  src/components       UI-кит + dashboard-компоненты
  src/context          Auth, глобальные фильтры
```

Деньги хранятся в `DECIMAL`, критические операции (приемка, перемещение, списание, выплаты)
выполняются в `DB::transaction`. Изображения demo-контента — Unsplash (hotlink разрешен
лицензией); production-загрузка своих изображений — через `POST /api/media` (Laravel Storage,
готово к S3-совместимому хранилищу).

Основная валюта — KZT (₸), интерфейс — русский; архитектура готова к локализации RU/KZ/EN.
