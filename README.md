# 🏋️ Workout Vault (v3.5.0 — Cloud PWA & Hybrid AI Coach)

**Workout Vault** — полнофункциональное многопользовательское веб-приложение (PWA) для управления силовыми тренировками, контроля веса, планирования питания и защиты суставов, построенное по принципу **API-first**.

Проект прошёл полную эволюцию от локального десктопного прототипа (Tkinter + SQLite) до облачного продакшена в **Amvera Cloud** на **FastAPI + PostgreSQL 17.5** с авторизацией по JWT, изоляцией данных по `user_id`, кастомным HTML5 Canvas-терминалом и гибридным ИИ-тренером на базе **GigaChat-Pro**.

---

## 🏗️ Архитектура системы (Hybrid AI & 512 MB RAM Optimization)

В основе бэкенда лежит **гибридная маршрутизация запросов**, спроектированная с учётом жёсткого лимита оперативной памяти контейнера (**512 МБ RAM**) и оптимизации расходов на платные токены LLM:

```mermaid
flowchart TD
    Client["📱 Frontend PWA (HTML5 / Vanilla JS / Canvas)<br/>JWT в заголовке Authorization"] -->|JSON + HTTPS| API["⚡ FastAPI Backend (Amvera Container, 512 MB RAM)<br/>Pydantic (валидация) + Depends (JWT & DB Session)"]
    
    API --> Router{"🧠 Гибридный диспетчер<br/>(coach_parser.py)"}
    
    Router -->|"1. Простые команды за миллисекунды<br/>(вес, целевой вес, подходы)"| Parser["⚙️ Локальный Regex-парсер<br/>(без затрат токенов LLM)"]
    Router -->|"2. Сложные диалоги, планы,<br/>анализ прогресса"| LLM["🤖 Внешний сервер GigaChat-Pro<br/>(REST API + таймауты 8/15 сек)"]
    
    Parser -->|SQLAlchemy ORM| DB[("🐘 PostgreSQL 17.5<br/>(Изоляция данных по user_id)")]
    LLM -->|JSON-ответ| API
    API -->|Сохранение истории и планов| DB
    DB -->|Данные пользователя| API
    API -->|JSON-ответ| Client
```

---

## 🚀 Ключевые возможности (Core Features)

* **Гибридный ИИ-тренер и отказоустойчивость (`ai_coach.py`, `coach_parser.py`):**
  * Типовые команды (*«Мой вес 67.3»*, *«Поставь целевой вес 71»*, запись выполненных подходов) перехватываются локальными регулярными парсерами за миллисекунды и пишутся напрямую в PostgreSQL — это экономит платные токены API GigaChat и разгружает контейнер.
  * Для сложных запросов используется **GigaChat-Pro** с динамическим контекстом профиля из БД, двухшаговым планировщиком тренировок в календарь и защитой через таймауты (`8` и `15` сек) и `try...except`.
* **Промышленная безопасность и мультиаккаунт (`auth.py`, `api.py`):**
  * Регистрация по инвайт-коду (`INVITE_CODE`), JWT-аутентификация (`/auth/login`, `/auth/me`) и криптографическое хеширование паролей (`Passlib + Bcrypt`).
  * Внедрение зависимостей **FastAPI `Depends`** (`get_current_user`, `get_db`) и полная изоляция тренировочных дневников, графиков веса, планов питания и чата по внешнему ключу `user_id`.
* **«Умная корзина упражнений» и защита суставов (`exercises_data.py`):**
  * Расширенный каталог из **747+ упражнений**, структурированных по 9 мышечным группам с описанием техники, биомеханики и медицинскими фильтрами защиты суставов (`protect_lower_back`, `protect_knees`, `protect_elbows`).
* **Адаптивный PWA-клиент и «биржевой терминал» веса (`frontend/`):**
  * Интерактивный график динамики веса на **HTML5 Canvas** с поддержкой масштабирования, свайпов и фазовой аналитики («сушка → разворот → мягкий набор»).
  * Конструктор меню под 5 ступеней цели с учётом сменного графика, 3D-карта участника `CLUB PASS`, голосовой ввод и `Cache-Control: no-store` middleware для мгновенного обновления PWA.
* **Надёжность данных и Cloud CI/CD:**
  * Управляемая СУБД **PostgreSQL 17.5** со связями `1:N` и индексами по `user_id` и дате, автоматический деплой в **Amvera Cloud** при пуше в GitHub и резервное копирование (`backup_db.py`).
---

## 🛠️ Технологический стек

* **Backend:** Python 3.12, FastAPI, Uvicorn, SQLAlchemy, Pydantic
* **Database:** PostgreSQL 17.5 (реляционная модель `1:N`, индексация по `user_id` и дате)
* **AI & Parsing:** GigaChat REST API (`GigaChat-Pro`), Regex Hybrid Parser, Stateful Session Buffer
* **Security:** PyJWT, Passlib (`bcrypt`), FastAPI Dependency Injection (`Depends`), Invite-Only Onboarding
* **Frontend (PWA):** HTML5, CSS3, Vanilla JavaScript (ES6+), HTML5 Canvas, Web Speech API, Service Worker
* **Infrastructure & DevOps:** Docker, Docker Compose, Amvera Cloud (CI/CD auto-deploy), Git / GitHub

---

## ⚙️ Быстрый старт (Quick Start)

1. **Клонировать репозиторий:**
   ```bash
   git clone https://github.com/AlexanderSofrin/WorkoutApp.git
   cd WorkoutApp
   ```

2. **Настроить переменные окружения (`.env`):**
   ```env
   DATABASE_URL=postgresql://user:password@localhost:5432/workoutvault
   JWT_SECRET_KEY=your_super_secret_key
   INVITE_CODE=your_secret_invite_code
   GIGACHAT_AUTH_KEY=your_gigachat_base64_key
   ```

3. **Запустить инфраструктуру (локально через Uvicorn или Docker Compose):**
   ```bash
   pip install -r requirements.txt
   uvicorn main:app --reload
   ```
   *Веб-приложение (PWA): `http://localhost:8000/app`*  
   *Интерактивная документация Swagger UI: `http://localhost:8000/docs`*

---

## 🗺️ Дорожная карта (Roadmap)

* [x] **Этап 1:** Базовая архитектура FastAPI, JWT-авторизация и роуты онбординга.
* [x] **Этап 2:** Контейнеризация БД PostgreSQL 17 и API, переход на многопользовательскую модель `1:N`.
* [x] **Этап 3:** «Умная корзина упражнений» на 747+ позиций с фильтрами защиты суставов.
* [x] **Этап 4:** Движок рекомендаций и гибридный ИИ-тренер на базе **GigaChat-Pro** + локальный парсер.
* [x] **Этап 5:** Единая база данных, 9 мышечных плиток и система автобэкапов (`backup_db.py`).
* [x] **Этап 6:** Модуль расчёта питания и КБЖУ под сменный график и «Зелёный коридор» веса.
* [x] **Этап 7:** Личный кабинет атлета (3D Club Pass, антропометрия, интерактивный терминал веса на HTML5 Canvas).
* [x] **Этап 8:** Адаптивный мобильный PWA-клиент и облачный продакшен-деплой в **Amvera Cloud**.

---

## 📸 Интерфейс приложения (PWA)

| Профиль и Club Pass | Биржевой терминал веса (Canvas) | ИИ-тренерская (GigaChat-Pro) |
| :---: | :---: | :---: |
| <img src="docs/club_pass.jpg" width="240" alt="Club Pass"> | <img src="docs/weight_terminal.jpg" width="240" alt="Weight Terminal"> | <img src="docs/ai_coach.jpg" width="240" alt="AI Coach"> |

| Календарь и тоннаж | Конструктор питания и КБЖУ |
| :---: | :---: |
| <img src="docs/calendar.jpg" width="240" alt="Calendar"> | <img src="docs/nutrition.jpg" width="240" alt="Nutrition"> |
---

## 🛡️ Надёжность и стабильность в продакшене (Release Highlights)

* **Идемпотентность и защита от дублей:** на уровне схемы PostgreSQL (`UniqueConstraint`) и ORM (`IntegrityError` + `rollback`) исключена повторная запись одинаковых подходов и замеров при нестабильном мобильном интернете.
* **Нормализация входных данных:** гибридный парсер автоматически приводит произвольные форматы дат пользователя к единому стандарту `ISO 8601` (`YYYY-MM-DD`) до записи в базу данных.
* **Безопасная распаковка ответов LLM:** реализована многоуровневая проверка и очистка JSON-структур от `GigaChat-Pro` с защитой от утечки служебных полей в пользовательский чат.
