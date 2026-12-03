import os
from datetime import datetime
from sqlalchemy import func, cast, Date
from database import SessionLocal, engine
from db_models import Base, User, Workout, Exercise
from sqlalchemy import func, cast, Date, text
from auth import hash_password
# ==============================================================================================
# БЛОК РАБОТЫ С БАЗОЙ ДАННЫХ (PostgreSQL 17 + SQLAlchemy)
# ==============================================================================================

def _format_dt(dt: datetime) -> str:
    """Переводит дату из PostgreSQL в привычный для интерфейса формат ДД-ММ-ГГГГ ЧЧ:ММ:СС."""
    return dt.strftime("%d-%m-%Y %H:%M:%S") if dt else ""


def get_today_workouts_from_db(user_id: int) -> list:
    """Забирает тренировки за сегодня строго для активного пользователя из PostgreSQL."""
    today_date = datetime.now().date()
    with SessionLocal() as db:
        rows = (
            db.query(Workout)
            .filter(Workout.user_id == user_id, cast(Workout.created_at, Date) == today_date)
            .order_by(Workout.id.desc())
            .all()
        )
        return [(w.id, _format_dt(w.created_at), w.exercise_name, w.sets, w.reps, w.weight) for w in rows]


def get_unique_exercises(user_id: int = 1) -> list:
    """Извлекает список уникальных названий упражнений конкретного пользователя."""
    with SessionLocal() as db:
        rows = (
            db.query(Workout.exercise_name)
            .filter(Workout.user_id == user_id, Workout.exercise_name.isnot(None), Workout.exercise_name != "")
            .distinct()
            .order_by(Workout.exercise_name.asc())
            .all()
        )
        return [row[0] for row in rows]


def get_workouts_by_date_from_db(search_string: str, user_id: int = 1) -> list:
    """Поиск по архиву (понимает и точки 12.11.2026, и дефисы 12-11-2026)."""
    clean_search = search_string.replace(".", "-").strip()
    with SessionLocal() as db:
        rows = (
            db.query(Workout)
            .filter(Workout.user_id == user_id)
            .order_by(Workout.id.desc())
            .all()
        )
        result = []
        for w in rows:
            dt_str = _format_dt(w.created_at)
            if dt_str.startswith(clean_search):
                result.append((w.id, dt_str, w.exercise_name, w.sets, w.reps, w.weight))
        return result


def init_db():
    """Инициализация таблиц PostgreSQL, базовых профилей и синхронизация счётчиков ID."""
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        # 1. Сначала добавляем новые колонки анкеты в существующую таблицу users
        alter_queries = [
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name VARCHAR(100);",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS gender VARCHAR(10);",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS age INTEGER;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS height_cm FLOAT;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS weight_kg FLOAT;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS goal VARCHAR(30) DEFAULT 'recomp';",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS work_schedule VARCHAR(20) DEFAULT '2/2';",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS injury_notes VARCHAR(255);",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_onboarded BOOLEAN DEFAULT FALSE;"
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date VARCHAR(20);",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS target_weight_kg FLOAT;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS work_type VARCHAR(20) DEFAULT 'mixed';",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS workouts_per_week INTEGER DEFAULT 3;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(500);",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS support_style VARCHAR(30) DEFAULT 'engineering';",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS protect_lower_back BOOLEAN DEFAULT TRUE;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS protect_knees BOOLEAN DEFAULT TRUE;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS protect_elbows BOOLEAN DEFAULT TRUE;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS experience_years FLOAT DEFAULT 1.0;",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS manual_daily_burn INTEGER;",

        ]
        for q in alter_queries:
            db.execute(text(q))
        # 4. Наполняем "Умную корзину упражнений" стартовым золотым фондом (если таблица пуста)
        if db.query(Exercise).count() == 0:
            starter_exercises = [
                Exercise(
                    name="Гоблет-приседания с гантелью (Goblet Squat)",
                    muscle_group="legs",
                    equipment="Гантель",
                    technique_tips="Держи гантель у груди, локти направлены вниз. Садись между пяток с ровной спиной, пятки не отрывай.",
                    common_mistakes="Завал корпуса вперёд, сведение коленей внутрь, отрыв пяток от пола.",
                    safe_for_lower_back=True,
                    safe_for_knees=True,
                    safe_for_elbows=True
                ),
                Exercise(
                    name="Жим гантелей на наклонной скамье (30°)",
                    muscle_group="chest",
                    equipment="Гантели + скамья",
                    technique_tips="Сведи лопатки, прижми таз к скамье. Опускай гантели до лёгкого растяжения грудных, локти под 45° к корпусу.",
                    common_mistakes="Разведение локтей под 90° (перегружает плечи), сильный прогиб в пояснице.",
                    safe_for_lower_back=True,
                    safe_for_knees=True,
                    safe_for_elbows=True
                ),
                Exercise(
                    name="Тяга гантели одной рукой в упоре о скамью",
                    muscle_group="back",
                    equipment="Гантель + скамья",
                    technique_tips="Спина параллельна полу, поясница зафиксирована. Тяни гантель к поясу за счёт отведения локтя назад, не скручивая корпус.",
                    common_mistakes="Тяга бицепсом к груди вместо широчайшей, округление поясницы.",
                    safe_for_lower_back=True,
                    safe_for_knees=True,
                    safe_for_elbows=True
                ),
                Exercise(
                    name="Махи гантелями в стороны (средняя дельта)",
                    muscle_group="shoulders",
                    equipment="Гантели",
                    technique_tips="Лёгкий наклон корпуса вперёд, локти слегка согнуты и смотрят в стороны-назад. Поднимай до уровня плеч без рывка.",
                    common_mistakes="Подъём трапециями, задирание кистей выше локтей, читинг поясницей.",
                    safe_for_lower_back=True,
                    safe_for_knees=True,
                    safe_for_elbows=True
                ),
                Exercise(
                    name="Румынская тяга с гантелями (RDL)",
                    muscle_group="legs",
                    equipment="Гантели",
                    technique_tips="Колени чуть согнуты и зафиксированы. Отводи таз назад с идеально прямой спиной до растяжения бицепса бедра.",
                    common_mistakes="Округление поясницы в нижней точке, опускание гантелей слишком низко за счёт спины.",
                    safe_for_lower_back=False,
                    safe_for_knees=True,
                    safe_for_elbows=True
                ),
                Exercise(
                    name="Скручивания на полу с контролем поясницы",
                    muscle_group="core",
                    equipment="Собственный вес",
                    technique_tips="Поясница плотно прижата к полу. Скручивай грудной отдел к тазу на выдохе без рывков шеей.",
                    common_mistakes="Тяга головы руками, отрыв поясницы от пола.",
                    safe_for_lower_back=True,
                    safe_for_knees=True,
                    safe_for_elbows=True
                ),
                Exercise(
                    name="Французский жим с гантелями лёжа (нейтральный хват)",
                    muscle_group="arms",
                    equipment="Гантели + скамья",
                    technique_tips="Локти зафиксированы и смотрят вверх, ладони друг к другу. Опускай гантели по бокам головы плавно без отбива.",
                    common_mistakes="Разъезжание локтей в стороны, слишком большой вес (удар по локтевым связкам).",
                    safe_for_lower_back=True,
                    safe_for_knees=True,
                    safe_for_elbows=False
                ),
            ]
            db.add_all(starter_exercises)
            db.commit()

        try:
            from import_catalog import run_import
            run_import()
        except Exception as e:
            print(f"[CATALOG SYNC]: {e}")



        # 2. Настраиваем реальные bcrypt-пароли для основных аккаунтов (id=1 и id=2)
        alex_pass = os.getenv("ALEX_PASSWORD", "alex2026")
        wife_pass = os.getenv("WIFE_PASSWORD", "wife2026")

        alex = db.query(User).filter(User.id == 1).first()
        if not alex:
            db.add(User(id=1, username="Александр", password_hash=hash_password(alex_pass)))
        elif os.getenv("ALEX_PASSWORD"):
            alex.password_hash = hash_password(alex_pass)

        wife = db.query(User).filter(User.id == 2).first()
        if not wife:
            db.add(User(id=2, username="Супруга", password_hash=hash_password(wife_pass)))
        elif os.getenv("WIFE_PASSWORD"):
            wife.password_hash = hash_password(wife_pass)

        # Удаляем тестовый аккаунт, если он был создан при проверке Swagger
        test_user = db.query(User).filter(User.username == "test_atlete").first()
        if test_user:
            db.delete(test_user)

        db.commit()





def save_workout_to_db(workout, user_id: int) -> bool:
    """Намертво вшивает тренировку в PostgreSQL с жесткой привязкой к user_id."""
    try:
        dt_obj = datetime.strptime(workout.created_at, "%d-%m-%Y %H:%M:%S")
    except ValueError:
        dt_obj = datetime.now()

    with SessionLocal() as db:
        try:
            new_record = Workout(
                user_id=user_id,
                created_at=dt_obj,
                exercise_name=workout.exercise_name,
                sets=workout.sets,
                reps=workout.reps,
                weight=workout.weight
            )
            db.add(new_record)
            db.commit()
            print(f"[БЭКЕНД PG]: Запись '{workout.exercise_name}' сохранена в PostgreSQL для user_id={user_id}")
            return True
        except Exception as e:
            db.rollback()
            print(f"[БЭКЕНД ОШИБКА]: Не удалось сохранить тренировку: {e}")
            return False


def get_all_record_from_last_day(user_id: int = 1):
    """Достает тренировки за самый последний активный день по самой свежей записи (ID)."""
    with SessionLocal() as db:
        last_workout = (
            db.query(Workout)
            .filter(Workout.user_id == user_id)
            .order_by(Workout.id.desc())
            .first()
        )
        if not last_workout:
            return []

        last_date = last_workout.created_at.date()
        rows = (
            db.query(Workout)
            .filter(Workout.user_id == user_id, cast(Workout.created_at, Date) == last_date)
            .order_by(Workout.id.asc())
            .all()
        )
        return [(w.id, _format_dt(w.created_at), w.exercise_name, w.sets, w.reps, w.weight) for w in rows]


def update_workout_in_db(workout_id: int, exercise: str, sets: int, reps: int, weight: float) -> bool:
    """Перезаписывает существующую строку в PostgreSQL по ID."""
    with SessionLocal() as db:
        try:
            record = db.query(Workout).filter(Workout.id == workout_id).first()
            if not record:
                return False
            record.exercise_name = exercise.strip()
            record.sets = sets
            record.reps = reps
            record.weight = weight
            db.commit()
            print(f"[БЭКЕНД PG]: Запись с ID {workout_id} обновлена в PostgreSQL.")
            return True
        except Exception as e:
            db.rollback()
            print(f"[БЭКЕНД ОШИБКА]: Не удалось обновить запись в PostgreSQL: {e}")
            return False


def get_max_records(user_id: int = 1):
    """Вытаскивает максимальный вес по каждому упражнению строго для текущего пользователя."""
    with SessionLocal() as db:
        try:
            rows = (
                db.query(Workout.exercise_name, func.max(Workout.weight))
                .filter(Workout.user_id == user_id, Workout.weight.isnot(None), Workout.weight > 0)
                .group_by(Workout.exercise_name)
                .order_by(func.max(Workout.weight).desc())
                .all()
            )
            return [(row[0], row[1]) for row in rows]
        except Exception as e:
            print(f"[БЭКЕНД ОШИБКА]: Не удалось получить рекорды: {e}")
            return []


# ==============================================================================================
# БЛОК ЛОГИКИ И ВАЛИДАЦИИ (БЕЗ ИЗМЕНЕНИЙ)
# ==============================================================================================

class WorkoutRecord:
    def __init__(self, exercise: str, sets: int, reps: int, weight: float = None, custom_date: str = None):
        self.exercise_name = exercise.strip()
        self.sets = sets
        self.reps = reps
        self.weight = weight

        if custom_date:
            current_time = datetime.now().strftime("%H:%M:%S")
            self.created_at = f"{custom_date} {current_time}"
        else:
            self.created_at = datetime.now().strftime("%d-%m-%Y %H:%M:%S")

    def to_summary_string(self) -> str:
        weight_info = f"({self.weight} кг)" if self.weight is not None else ""
        return f"{self.exercise_name}: {self.sets}x{self.reps}{weight_info}"


def validate_workout_data(ex: str, sets_str: str, reps_str: str, weight_str: str, custom_date: str = None):
    ex = ex.strip()
    sets_str = sets_str.strip()
    reps_str = reps_str.strip()
    weight_str = weight_str.strip()

    if not ex or not sets_str or not reps_str:
        return False, "Нужно заполнить упражнение, подходы и повторения"

    try:
        sets = int(sets_str)
        reps = int(reps_str)
    except ValueError:
        return False, "Подходы и повторения должны быть целыми числами"

    if sets <= 0 or reps <= 0:
        return False, "Количество подходов и повторений должно быть больше 0"

    weight = None
    if weight_str:
        try:
            weight = float(weight_str.replace(",", "."))
        except ValueError:
            return False, "Вес должен быть числом"

    workout_obj = WorkoutRecord(exercise=ex, sets=sets, reps=reps, weight=weight, custom_date=custom_date)
    return True, workout_obj
