from typing import Optional
import os
import json
import re
import ssl
import uuid
import time

import urllib.request
import urllib.parse
from datetime import datetime, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session
from db_models import User, Workout, Exercise, DailyNutritionLog,ScheduledPlan
from coach_parser import  parse_weight_update,  parse_target_weight_update



# ==============================================================================================
# ТРЁХУРОВНЕВАЯ БЫСТРАЯ ПАМЯТЬ + ЖИВАЯ СЕССИЯ ТРЕНИРОВКИ (Live Copilot + Черновик плана)
# ==============================================================================================
_CHAT_WINDOWS: dict[int, list[dict]] = {}
_COMPRESSED_CONTEXT: dict[int, str] = {}
_PENDING_PLANS: dict[int, dict] = {}
_ACTIVE_EXERCISES: dict[int, dict] = {}  # {user_id: {"name": str, "weight": float}}
_WEIGHT_REMINDED_DAY: dict[int, str] = {}
_LAST_LOGGED_SESSION: dict[int, list[dict]] = {}
MAX_WINDOW_MESSAGES = 24

_GIGACHAT_TOKEN_CACHE: dict[str, object] = {"token": "", "expires_at": 0.0}
_SSL_CTX = ssl._create_unverified_context()

CONFIRM_WORDS = {
    "да", "давай", "добавляй", "добавь", "согласен", "погнали",
    "ок", "окей", "хорошо", "утверждаю", "записывай в план", "в план",
    "запиши", "записывай", "записать", "переноси", "перенеси", "готово"
}

FAST_SET_PRAISES = [
    "Чётко, {name}! Записал в план: {summary}. Отдышись спокойно и жми таймер, когда будешь готов.",
    "Отличный темп, {name}! Зафиксировал: {summary}. Контролируй негативную фазу и береги связки.",
    "Мощно зашло, {name}! Внёс в план: {summary}. Пей воду и восстанавливай дыхание перед следующим подходом.",
    "Принято в работу, {name}! Записал: {summary}. Двигаемся ровно и без лишней суеты.",
    "Рабочий подход в копилку, {name}: {summary}. Спокойный выдох, сбрось напряжение и готовься к следующему.",
    "Хороший контроль, {name}! Добавил: {summary}. Следи за техникой, не торопись."
]


def _plural_sets(n: int) -> str:
    """Склонение слова 'подход' (1 подход, 2 подхода, 5 подходов)."""
    if 11 <= (n % 100) <= 14:
        return "подходов"
    last = n % 10
    if last == 1:
        return "подход"
    if 2 <= last <= 4:
        return "подхода"
    return "подходов"


def _now_msk() -> datetime:
    """Точное московское время (UTC+3), не зависящее от системного часового пояса контейнера."""
    return datetime.utcnow() + timedelta(hours=3)


def append_session_memory(user_id: int, role: str, content: str) -> None:
    """Уровень 1: Скользящее окно последних 24 реплик для живого непрерывного диалога."""
    history = _CHAT_WINDOWS.setdefault(user_id, [])
    history.append({"role": role, "content": content})
    if len(history) > MAX_WINDOW_MESSAGES:
        _CHAT_WINDOWS[user_id] = history[-MAX_WINDOW_MESSAGES:]


def compress_session_memory(user_id: int, summary_note: str) -> None:

    """Уровень 3: Сжатие истории диалога после утверждения плана или записи тренировки в БД."""
    _COMPRESSED_CONTEXT[user_id] = summary_note
    _CHAT_WINDOWS[user_id] = []
    _PENDING_PLANS.pop(user_id, None)


def _clean_markdown(text: str) -> str:
    """Убирает служебные JSON-блоки, сохраняя жирные акценты **...** и заголовки для красивого рендера."""
    text = re.sub(r"\[PLAN_JSON\].*?\[/PLAN_JSON\]", "", text, flags=re.DOTALL)
    text = text.replace("__", "")
    return text.strip()


def _extract_target_date(text: str) -> Optional[str]:
    """Извлекает дату вида 'сегодня', 'завтра', 'послезавтра', '28 число', '24.11' и возвращает YYYY-MM-DD."""
    now = _now_msk()
    low = text.lower()
    if "послезавтра" in low:
        return (now + timedelta(days=2)).strftime("%Y-%m-%d")
    if "завтра" in low:
        return (now + timedelta(days=1)).strftime("%Y-%m-%d")
    if "сегодня" in low:
        return now.strftime("%Y-%m-%d")
    if "позавчера" in low:
        return (now - timedelta(days=2)).strftime("%Y-%m-%d")
    if "вчера" in low:
        return (now - timedelta(days=1)).strftime("%Y-%m-%d")


    months = {
        "январ": 1, "феврал": 2, "март": 3, "апрел": 4, "мая": 5, "май": 5, "мае": 5,
        "июн": 6, "июл": 7, "август": 8, "сентябр": 9, "октябр": 10, "ноябр": 11, "декабр": 12
    }
    m_word = re.search(
        r"\b(\d{1,2})\s+(январ[яь]|феврал[яь]|март[а]?|апрел[яь]|мая|май|мае|июн[яь]|июл[яь]|август[а]?|сентябр[яь]|октябр[яь]|ноябр[яь]|декабр[яь])\b",
        low
    )
    if m_word:
        day = int(m_word.group(1))
        raw_m = m_word.group(2)
        month = next((v for k, v in months.items() if raw_m.startswith(k)), now.month)
        year = now.year + (1 if month < now.month - 6 else 0)
        try:
            return datetime(year, month, day).strftime("%Y-%m-%d")
        except ValueError:
            pass

    m_dot = re.search(r"(?<![.,\d])\b(\d{1,2})\.(\d{2})(?:\.(\d{2,4}))?\b(?!\s*кг)", text.lower())
    if m_dot:
        day, month = int(m_dot.group(1)), int(m_dot.group(2))
        if 1 <= day <= 31 and 1 <= month <= 12:
            year = int(m_dot.group(3)) if m_dot.group(3) else now.year
            if year < 100:
                year += 2000
            try:
                return datetime(year, month, day).strftime("%Y-%m-%d")
            except ValueError:
                pass

    m_day = re.search(
        r"\b(?:на|за|от)\s+(\d{1,2})(?:\s*-?\s*(?:е|ое|го|му))?\s+числ[оаеу]?\b",
        low
    )
    if m_day:
        day = int(m_day.group(1))
        try:
            return datetime(now.year, now.month, day).strftime("%Y-%m-%d")
        except ValueError:
            pass
    return None

def _match_catalog_exercise(raw_name: str, db: Session) -> str:
    """Подбирает точное название из каталога только при реальном совпадении ключевых слов."""
    if not raw_name:
        return ""
    all_ex = db.query(Exercise.name).all()
    if not all_ex:
        return raw_name
    raw_low = raw_name.lower().strip()
    for (cat_name,) in all_ex:
        if raw_low == cat_name.lower():
            return cat_name
    stop_words = {"скамь", "сидя", "стоя", "наклон", "одной", "рукой", "поочер", "буду", "делат", "сейчас"}
    words = [w for w in re.findall(r"[а-яёa-z]{3,}", raw_low) if not any(w.startswith(sw) for sw in stop_words)]
    best_name = raw_name
    best_score = 0
    for (cat_name,) in all_ex:
        cat_low = cat_name.lower()
        if raw_low in cat_low and len(raw_low) >= 8:
            return cat_name
        score = sum(1 for w in words if w[:4] in cat_low)
        if score >= 2 and score > best_score:
            best_score = score
            best_name = cat_name
    return best_name



def _extract_and_store_plan(user_id: int, llm_text: str, db: Session, target_date: Optional[str] = None) -> str:
    """Извлекает тренировочный план из ответа LLM (JSON или список) и кладёт в буфер."""
    items = []
    m = re.search(r"\[PLAN_JSON\](.*?)\[/PLAN_JSON\]", llm_text, flags=re.DOTALL)
    if m:
        try:
            raw_list = json.loads(m.group(1).strip())
            if isinstance(raw_list, list):
                for item in raw_list:
                    ex_name = _match_catalog_exercise(str(item.get("exercise_name", "")).strip(), db)
                    if ex_name:
                        items.append({
                            "exercise_name": ex_name,
                            "sets": int(item.get("sets") or 3),
                            "reps": int(item.get("reps") or 12),
                            "weight": float(item.get("weight") or 0),
                            "done": False
                        })
        except Exception:
            items = []

    if not items and "добавить эту тренировку в план" in llm_text.lower():
        for line in llm_text.splitlines():
            m_num = re.match(r"^\s*\d+[\.\)]\s+(.+)$", line.strip())
            if not m_num:
                continue
            raw_title = re.sub(r"\*+", "", m_num.group(1)).strip()
            raw_title = re.split(r"\s*[—–-]\s*|\s*\(", raw_title)[0].strip()
            if len(raw_title) < 4:
                continue
            ex_name = _match_catalog_exercise(raw_title, db)
            m_sr = re.search(r"(\d+)\s*(?:подход[а-я]*|x|х|\*)\s*(?:по\s*)?(\d+)", line.lower())
            m_w = re.search(r"(\d+(?:[.,]\d+)?)\s*кг", line.lower())
            items.append({
                "exercise_name": ex_name,
                "sets": int(m_sr.group(1)) if m_sr else 3,
                "reps": int(m_sr.group(2)) if m_sr else 12,
                "weight": float(m_w.group(1).replace(",", ".")) if m_w else 0.0,
                "done": False
            })

    if items:
        existing = _PENDING_PLANS.get(user_id, {})
        prev_date = existing.get("target_date")
        _PENDING_PLANS[user_id] = {
            "items": items,
            "target_date": target_date or prev_date
        }
    return _clean_markdown(llm_text)


def _fast_parse_live_copilot(user_id: int, message: str, db: Session, first_name: str) -> Optional[dict]:
    """
    МГНОВЕННЫЙ FAST-PATH (~20 мс, без обращения к LLM):
    1) Старт/смена упражнения
    2) Серия подходов на лету
    3) Пошаговое добавление в черновик плана
    """
    low = message.lower().strip()
    target_date = _extract_target_date(message)
    if "?" in low or any(w in low for w in ("творог", "рис", "овсян", "каш", "калор", "ккал", "белк", "протеин", "сколько")):
        return None

    # 1. Старт или переключение текущего упражнения во время тренировки
    m_start = re.search(
        r"(?:начинаю\s+тренировк\w*|сейчас\s+(?:буду\s+)?дела\w*|дальше\s+(?:будем\s+)?дела\w*|следующ\w*\s+упражнен\w*)\s*[:,-]?\s*(.+)",
        low
    )
    if m_start and not re.search(r"(?:первый|второй|третий|четвертый|четвёртый|1-й|2-й|3-й|4-й)\s+(?:подход)?", low):
        tail = m_start.group(1).strip()
        w_m = re.search(r"(\d+(?:[.,]\d+)?)\s*кг", tail)
        weight = float(w_m.group(1).replace(",", ".")) if w_m else 0.0
        clean_ex = re.sub(r"\d+(?:[.,]\d+)?\s*кг.*", "", tail).strip(" .,-")
        if len(clean_ex) >= 3:
            matched_name = _match_catalog_exercise(clean_ex, db)
            _ACTIVE_EXERCISES[user_id] = {"name": matched_name, "weight": weight}
            w_note = f" (рабочий вес {weight} кг)" if weight > 0 else ""
            reply = f"Погнали, {first_name}! Зафиксировал текущее упражнение: {matched_name}{w_note}. Диктуй подходы по ходу работы!"
            append_session_memory(user_id, "user", message)
            append_session_memory(user_id, "assistant", reply)
            return {
                "reply": reply,
                "mode": "chat",
                "used_llm": False,
                "workout_entry": None,
                "suggested_plan": None,
                "target_date": target_date
            }


    # 2. Серия подходов в реальном времени (только выполненное, не план на будущее)
    is_future_speech = bool(re.search(r"\b(?:буду|будем|завтра|планирую|сделаю|потом|на\s+следующей)\b", low))
    ordinals = [] if is_future_speech else re.findall(
        r"(?:перв\w+|втор\w+|трет\w+|четв[её]рт\w+|пят\w+|\d+-?[йм])\s*(?:подход)?\s*(?:в|на|по)?\s*(\d+)\s*(?:раз|повтор\w*|на\s*памп\w*)?",
        low
    )


    if len(ordinals) >= 2:
        active = _ACTIVE_EXERCISES.get(user_id, {})
        ex_name = active.get("name", "")
        if not ex_name:
            cleaned_phrase = re.sub(
                r"(?:перв\w+|втор\w+|трет\w+|четв[её]рт\w+|пят\w+|\d+-?[йм]).*", "", low
            ).strip(" .,-")
            if len(cleaned_phrase) >= 3:
                ex_name = _match_catalog_exercise(cleaned_phrase, db)
        if not ex_name:
            ex_name = "Упражнение текущей тренировки"

        w_m = re.search(r"(\d+(?:[.,]\d+)?)\s*кг", low)
        weight = float(w_m.group(1).replace(",", ".")) if w_m else float(active.get("weight", 0.0))
        if weight > 0:
            _ACTIVE_EXERCISES[user_id] = {"name": ex_name, "weight": weight}

        reps_list = [int(r) for r in ordinals]
        entries = [{"sets": 1, "reps": r, "weight": weight} for r in reps_list]
        total_reps = sum(reps_list)
        tonnage = round(total_reps * weight, 1)
        reps_str = ", ".join(str(r) for r in reps_list)
        ton_note = f" (тоннаж {tonnage} кг)" if tonnage > 0 else ""

        reply = (
            f"Огонь, {first_name}! Закрыли «{ex_name}»: {len(reps_list)} {_plural_sets(len(reps_list))} "
            f"({reps_str} повторений × {weight} кг){ton_note}. Перенёс в «План тренировки». Что ставим дальше?"
        )

        append_session_memory(user_id, "user", message)
        append_session_memory(user_id, "assistant", reply)
        return {
            "reply": reply,
            "mode": "live_set",
            "used_llm": False,
            "workout_entry": {
                "exercise_name": ex_name,
                "entries": entries
            },
            "suggested_plan": None,
            "target_date": target_date
        }

    # 3. Пошаговое добавление упражнения в черновик плана
    m_add = re.match(r"^(?:добавь|ещ[её]\s+добавь|поставь|закинь|плюс)\s+(.+)$", low)
    if m_add and not any(w in low for w in ("в план", "тренировку в бд", "в базу")):
        tail = m_add.group(1).strip()
        m_sr = re.search(r"(\d+)\s*(?:подход[а-я]*|x|х|\*)\s*(?:по\s*)?(\d+)", tail)
        m_w = re.search(r"(\d+(?:[.,]\d+)?)\s*кг", tail)
        sets = int(m_sr.group(1)) if m_sr else 3
        reps = int(m_sr.group(2)) if m_sr else 12
        weight = float(m_w.group(1).replace(",", ".")) if m_w else 0.0

        ex_raw = re.split(r"\d+\s*(?:подход|x|х|\*)|\d+(?:[.,]\d+)?\s*кг", tail)[0].strip(" .,-")
        if len(ex_raw) >= 3:
            ex_name = _match_catalog_exercise(ex_raw, db)
            if not m_sr and not m_w and ex_name.lower() == ex_raw.lower():
                return None
            buf = _PENDING_PLANS.setdefault(user_id, {"items": [], "target_date": target_date})

            if target_date:
                buf["target_date"] = target_date
            buf["items"].append({
                "exercise_name": ex_name,
                "sets": sets,
                "reps": reps,
                "weight": weight,
                "done": False
            })
            count = len(buf["items"])
            w_txt = f", {weight} кг" if weight > 0 else ""
            reply = (
                f"Добавил в черновик (#{count}): {ex_name} — {sets}×{reps}{w_txt}. "
                f"Диктуй следующее упражнение или скажи «Всё, добавь в план»."
            )
            append_session_memory(user_id, "user", message)
            append_session_memory(user_id, "assistant", reply)
            return {
                "reply": reply,
                "mode": "chat",
                "used_llm": False,
                "workout_entry": None,
                "suggested_plan": None,
                "target_date": buf.get("target_date")
            }

    return None
def _get_gigachat_token() -> Optional[str]:

    """Получает и кэширует OAuth-токен GigaChat на 29 минут."""
    auth_key = os.getenv("GIGACHAT_AUTH_KEY", "").strip()
    if not auth_key:
        return None
    now = time.time()
    if _GIGACHAT_TOKEN_CACHE["token"] and now < float(_GIGACHAT_TOKEN_CACHE["expires_at"]):
        return str(_GIGACHAT_TOKEN_CACHE["token"])

    scope = os.getenv("GIGACHAT_SCOPE", "GIGACHAT_API_PERS").strip()
    oauth_url = "".join(["https://", "ngw.devices.", "sberbank.ru:9443", "/api/v2/oauth"])

    data = urllib.parse.urlencode({"scope": scope}).encode("utf-8")
    req = urllib.request.Request(
        oauth_url,
        data=data,
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
            "RqUID": str(uuid.uuid4()),
            "Authorization": f"Basic {auth_key}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8, context=_SSL_CTX) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            tok = payload.get("access_token", "")
            if tok:
                _GIGACHAT_TOKEN_CACHE["token"] = tok
                _GIGACHAT_TOKEN_CACHE["expires_at"] = now + 1700
                return tok
    except Exception as e:
        print("GigaChat OAuth error:", e)
        return None
    return None


def _call_gigachat_llm(messages: list[dict]) -> Optional[str]:
    """Быстрый вызов GigaChat API с авто-перебором актуальных эндпоинтов 2026 года."""
    token = _get_gigachat_token()
    if not token:
        return None

    models_to_try = ["GigaChat", "GigaChat-2"]
    urls_to_try = [
        "".join(["https://", "gigachat.devices.", "sberbank.ru", "/api/v1/chat/completions"]),
    ]

    for chat_url in urls_to_try:
        for model_name in models_to_try:
            body = json.dumps({
                "model": model_name,
                "messages": messages,
                "temperature": 0.4,
                "max_tokens": 1200
            }).encode("utf-8")

            req = urllib.request.Request(
                chat_url,
                data=body,
                headers={
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                    "User-Agent": "WorkoutVault/2.2",
                    "Authorization": f"Bearer {token}"
                },
                method="POST"
            )
            try:
                with urllib.request.urlopen(req, timeout=20, context=_SSL_CTX) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                    choices = data.get("choices") or []
                    if choices:
                        return choices[0].get("message", {}).get("content", "").strip()
            except Exception as e:
                print(f"GigaChat Chat error ({chat_url} | {model_name}): {e}")
                continue
    return None




def _build_user_context(user: User, db: Session, target_date: Optional[str] = None) -> str:
    """
    Собирает живое досье атлета из PostgreSQL (users + workouts + daily_nutrition_logs)
    + точный срез за запрошенную дату target_date из архива, если пользователь её назвал.
    """
    now = _now_msk()
    weekdays_ru = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"]
    time_line = (
        f"Текущее время (МСК): {now.strftime('%d.%m.%Y %H:%M')} ({weekdays_ru[now.weekday()]})."
    )

    age = int(user.age or 30)
    height_cm = float(user.height_cm or 170)
    cur_w = float(user.weight_kg or 70.0)
    target_w = float(user.target_weight_kg or cur_w)
    gender = getattr(user, "gender", "male") or "male"
    goal_code = getattr(user, "goal", "recomp") or "recomp"
    work_type = getattr(user, "work_type", "mixed") or "mixed"

    act_map = {"sedentary": 1.35, "mixed": 1.45, "physical": 1.60, "sport": 1.75}
    act_mult = act_map.get(work_type, 1.45)
    gender_offset = -161 if gender == "female" else 5
    bmr = 10 * cur_w + 6.25 * height_cm - 5 * age + gender_offset

    week_ago = now.replace(tzinfo=None) - timedelta(days=7)
    week_workouts = (
        db.query(Workout)
        .filter(Workout.user_id == user.id, Workout.created_at >= week_ago)
        .all()
    )
    if week_workouts:
        total_sets_7d = sum(int(w.sets or 1) for w in week_workouts)
        total_tonnage_7d = sum(int(w.sets or 1) * int(w.reps or 1) * float(w.weight or 0.0) for w in week_workouts)
        daily_workout_kcal = (total_sets_7d * 18.0 + total_tonnage_7d * 0.04) / 7.0
    else:
        daily_workout_kcal = (int(getattr(user, "workouts_per_week", 3) or 3) * 320.0) / 7.0

    tdee = round(bmr * act_mult + daily_workout_kcal)

    if goal_code == "cut":
        target_kcal = max(1350 if gender == "female" else 1600, round(tdee * 0.85))
        goal_text = "сушка и снижение жировой прослойки"
    elif goal_code == "bulk":
        target_kcal = round(tdee * 1.08)
        goal_text = "качественный набор мышечной массы"
    else:
        target_kcal = tdee
        goal_text = "рекомпозиция (рост мышц при контроле жира)"

    prot_g = round(cur_w * (2.1 if goal_code == "cut" else 1.9))
    fat_g = round(cur_w * (0.85 if goal_code == "cut" else 1.0))
    carbs_g = max(80, round((target_kcal - prot_g * 4 - fat_g * 9) / 4))

    protections = []
    if getattr(user, "protect_lower_back", True):
        protections.append("поясницу")
    if getattr(user, "protect_knees", True):
        protections.append("колени")
    if getattr(user, "protect_elbows", True):
        protections.append("связки локтей")
    if user.injury_notes:
        protections.append(f"заметки: {user.injury_notes}")
    protect_str = ", ".join(protections) if protections else "стандартный контроль техники"

    profile_line = (
        f"Профиль атлета: возраст {age} лет, пол {'женский' if gender == 'female' else 'мужской'}, "
        f"вес {cur_w} кг (цель {target_w} кг), рост {height_cm} см, цель — {goal_text}, "
        f"график работы {user.work_schedule or '2/2'}, стаж {user.experience_years or 1.0} г. Беречь: {protect_str}.\n"
        f"РАСЧЁТНАЯ НОРМА ПИТАНИЯ ИЗ ПРОФИЛЯ: {target_kcal} ккал/день "
        f"(Белки: {prot_g} г, Жиры: {fat_g} г, Углеводы: {carbs_g} г)."
    )





    specific_date_line = ""
    if target_date:
        try:
            dt_start = datetime.strptime(target_date, "%Y-%m-%d")
            dt_end = dt_start + timedelta(days=1)
            date_rows = (
                db.query(Workout)
                .filter(
                    Workout.user_id == user.id,
                    Workout.created_at >= dt_start,
                    Workout.created_at < dt_end
                )
                .order_by(Workout.id.asc())
                .all()
            )
            if date_rows:
                total_tonnage = 0.0
                ex_list = []
                for w in date_rows:
                    w_val = float(w.weight or 0.0)
                    total_tonnage += w.sets * w.reps * w_val
                    w_txt = f"{w_val} кг" if w_val > 0 else "свой вес"
                    ex_list.append(f"{w.exercise_name}: {w.sets}×{w.reps} ({w_txt})")
                specific_date_line = (
                    f"\nАРХИВ ЗА ЗАПРОШЕННУЮ ДАТУ ({dt_start.strftime('%d.%m.%Y')}): "
                    + "; ".join(ex_list)
                    + f" | Общий тоннаж: {round(total_tonnage)} кг."
                )
            else:
                specific_date_line = (
                    f"\nАРХИВ ЗА ЗАПРОШЕННУЮ ДАТУ ({dt_start.strftime('%d.%m.%Y')}): "
                    f"в базе за этот день тренировок не найдено."
                )
        except Exception:
            pass

    recent_rows = (
        db.query(Workout)
        .filter(Workout.user_id == user.id)
        .order_by(Workout.created_at.desc())
        .limit(20)
        .all()
    )
    month_ago = now.replace(tzinfo=None) - timedelta(days=30)
    recent_rows = (
        db.query(Workout)
        .filter(Workout.user_id == user.id, Workout.created_at >= month_ago)
        .order_by(Workout.created_at.desc())
        .limit(80)
        .all()
    )
    if recent_rows:
        last_dt = recent_rows[0].created_at
        if last_dt:
            now_naive = now.replace(tzinfo=None)
            hours_since = max(0, int((now_naive - last_dt).total_seconds() // 3600))
            days_since = hours_since // 24
            recovery_note = f" (прошло ~{hours_since} ч / {days_since} дн. с крайней сессии)"
        else:
            recovery_note = ""

        by_day: dict[str, dict[str, list[str]]] = {}
        for w in recent_rows:
            day_key = w.created_at.strftime("%d.%m.%Y") if w.created_at else "без даты"
            ex_map = by_day.setdefault(day_key, {})
            w_txt = f"{w.weight}кг" if w.weight else "св.вес"
            ex_map.setdefault(w.exercise_name, []).append(f"{w.sets}×{w.reps}({w_txt})")

        all_dates_list = list(by_day.keys())
        freq_note = f"За последние 30 дней проведено тренировок: {len(all_dates_list)} (даты: {', '.join(all_dates_list[:7])})."
        day_summaries = []
        for idx, (day_key, ex_map) in enumerate(list(by_day.items())[:4]):
            ex_parts = [f"{ex}: {', '.join(sets_list)}" for ex, sets_list in ex_map.items()]
            tag = f"[КРАЙНЯЯ ТРЕНИРОВКА — {day_key}]" if idx == 0 else f"[ПРЕДЫДУЩАЯ — {day_key}]"
            day_summaries.append(f"{tag} " + "; ".join(ex_parts))
        workouts_line = f"{freq_note} История тренировок{recovery_note}:\n" + "\n".join(day_summaries)
    else:
        workouts_line = "История тренировок: за последние 30 дней записей в базе пока нет."

    nutri_rows = (
        db.query(DailyNutritionLog)
        .filter(DailyNutritionLog.user_id == user.id)
        .order_by(DailyNutritionLog.log_date.desc())
        .limit(5)
        .all()
    )

    last_weight_log = next((n for n in nutri_rows if n.weight_kg is not None), None)
    weight_freshness_note = ""
    today_key = now.strftime("%Y-%m-%d")
    _WEIGHT_REMINDED_DAY.clear() if len(_WEIGHT_REMINDED_DAY) > 50 else None

    already_reminded = (_WEIGHT_REMINDED_DAY.get(user.id) == today_key)
    if not already_reminded:
        if last_weight_log:
            try:
                w_dt = datetime.strptime(last_weight_log.log_date, "%Y-%m-%d")
                days_w = (now.date() - w_dt.date()).days
                if days_w >= 4:
                    weight_freshness_note = f" | ВНИМАНИЕ (однократно за день): последний замер веса был {days_w} дн. назад ({last_weight_log.weight_kg} кг) — если сейчас НЕ идёт активная тренировка, мягко напомни взвеситься утром натощак."
                    _WEIGHT_REMINDED_DAY[user.id] = today_key
            except ValueError:
                pass
        else:
            weight_freshness_note = " | ВНИМАНИЕ (однократно за день): в дневнике давно не обновлялся вес — если сейчас НЕ идёт активная тренировка, мягко напомни взвеситься утром натощак."
            _WEIGHT_REMINDED_DAY[user.id] = today_key

    if nutri_rows:
        n_parts = [
            f"{n.log_date}: {n.consumed_kcal}/{n.target_kcal} ккал (Б:{n.protein_g} Ж:{n.fats_g} У:{n.carbs_g})"
            for n in nutri_rows[:3]
        ]
        nutrition_line = "Питание (свежие дни): " + "; ".join(n_parts) + weight_freshness_note
    else:
        nutrition_line = "Питание: логов КБЖУ за последние дни пока нет." + weight_freshness_note
    rec_rows = (
        db.query(Workout.exercise_name, func.max(Workout.weight), func.max(Workout.reps))
        .filter(Workout.user_id == user.id)
        .group_by(Workout.exercise_name)
        .limit(8)
        .all()
    )
    if rec_rows:
        rec_parts = [
            f"{r_name}: {f'{r_w} кг' if r_w else f'{r_r} повт.'}"
            for r_name, r_w, r_r in rec_rows
        ]
        records_line = "Личные рекорды в базе: " + ", ".join(rec_parts) + "."
    else:
        records_line = ""

    return f"{time_line}\n{profile_line}{specific_date_line}\n{workouts_line}\n{records_line}\n{nutrition_line}"




def _extract_all_dates(text: str) -> list:
    now = _now_msk()
    low = text.lower()
    found = []
    if "сегодня" in low:
        found.append(now.strftime("%Y-%m-%d"))
    if "завтра" in low and "послезавтра" not in low:
        found.append((now + timedelta(days=1)).strftime("%Y-%m-%d"))
    if "послезавтра" in low:
        found.append((now + timedelta(days=2)).strftime("%Y-%m-%d"))
    months = {
        "январ": 1, "феврал": 2, "март": 3, "апрел": 4, "ма": 5, "июн": 6,
        "июл": 7, "август": 8, "сентябр": 9, "октябр": 10, "ноябр": 11, "декабр": 12
    }
    for m in re.finditer(r"\b(\d{1,2})\s+(январ|феврал|март|апрел|ма|июн|июл|август|сентябр|октябр|ноябр|декабр)[а-яё]*", low):
        day, month = int(m.group(1)), months[m.group(2)]
        year = now.year + (1 if month < now.month - 6 else 0)
        try:
            d_s = datetime(year, month, day).strftime("%Y-%m-%d")
            if d_s not in found:
                found.append(d_s)
        except ValueError:
            pass
    for m in re.finditer(
            r"\b(?:с|со|на|за|от)\s+(\d{1,2})(?:\s*-?\s*(?:е|ое|го|му))?\s+числ[оаеу]+\b(?!\s*(?:повтор|раз|подход))",
            low):

        day = int(m.group(1))
        try:
            d_s = datetime(now.year, now.month, day).strftime("%Y-%m-%d")
            if d_s not in found:
                found.append(d_s)
        except ValueError:
            pass
    return found


_SESSION_DRAFT: dict[int, list[dict]] = {}  # Живой черновик текущей тренировки по ходу диалога

_PLAN_PROGRESS: dict[int, dict[str, int]] = {}  # {user_id: {"exercise_name_low": done_sets_count}}


def _is_workout_plan_dictation(low_msg: str) -> bool:
    """Определяет, что пользователь диктует или скидывает ПЛАН тренировки, а не отчёт о выполненных подходах."""
    plan_cues = (
        "первым упражнением", "вторым упражнением", "третьим упражнением", "четвертым упражнением", "четвёртым упражнением",
        "сделаю", "буду делать", "планирую", "намерен", "хочу сделать",
        "рабочих подход", "отдых ", "суперсет", " в финале", "на пампе", "на каждую руку",
        "1. ноги", "2. спина", "3. пресс", "1. грудь", "2. плечи", "2. руки"
    )
    if any(c in low_msg for c in plan_cues):
        return True
    # Оборванная диктовка плана вида "... три подхода по" без цифры повторений в конце
    if re.search(r"(?:подход\w*|сета|сетов)\s+по\s*$", low_msg.strip()):
        return True
    return False


def _format_draft_lines(items: list[dict]) -> tuple[list[str], int, float]:
    grouped: dict[tuple[str, float], list[int]] = {}
    order: list[tuple[str, float]] = []
    total_sets = 0
    total_tonnage = 0.0

    for it in items:
        name = (it.get("exercise_name") or it.get("name") or "Упражнение").strip()
        s_cnt = int(it.get("sets") or 1)
        r_cnt = int(it.get("reps") or 12)
        w_val = float(it.get("weight") or 0)
        key = (name, w_val)
        if key not in grouped:
            grouped[key] = []
            order.append(key)
        for _ in range(s_cnt):
            grouped[key].append(r_cnt)
        total_sets += s_cnt
        total_tonnage += s_cnt * r_cnt * w_val

    lines = []
    for idx, (name, w_val) in enumerate(order, 1):
        reps_arr = grouped[(name, w_val)]
        w_label = f" ({w_val} кг)" if w_val > 0 else " (свой вес / резинка)"
        if len(reps_arr) == 1:
            lines.append(f"{idx}. **{name}**{w_label}: 1 подход — {reps_arr[0]} повт.")
        else:
            reps_expr = " + ".join(str(r) for r in reps_arr)
            lines.append(f"{idx}. **{name}**{w_label}: {len(reps_arr)} подх. — {reps_expr} = {sum(reps_arr)} повт.")
    return lines, total_sets, total_tonnage



def _load_user_scheduled_plans(user_id: int, db: Session, fallback: Optional[dict]) -> dict:
    sched = dict(fallback) if isinstance(fallback, dict) else {}
    rows = db.query(ScheduledPlan).filter(ScheduledPlan.user_id == user_id).all()
    for r in rows:
        try:
            items = json.loads(r.items_json or "[]")
            if isinstance(items, list) and len(items) > 0:
                sched[r.plan_date] = items
        except Exception:
            pass
    return sched




def _handle_schedule_dialog(user_id: int, message: str, scheduled_plans: Optional[dict], first_name: str, db: Session) -> Optional[dict]:
    sched = _load_user_scheduled_plans(user_id, db, scheduled_plans)
    low = message.lower().strip()
    dates = _extract_all_dates(message)

    if any(w in low for w in ("перенес", "сдвин", "перестав")) and dates:
        src_date = None
        dst_date = None
        if len(dates) >= 2:
            src_date, dst_date = dates[0], dates[1]
        elif len(dates) == 1:
            dst_date = dates[0]
            for k in sorted(sched.keys()):
                if sched.get(k) and k != dst_date:
                    src_date = k
                    break
        if src_date and dst_date and sched.get(src_date):
            items = sched[src_date]
            s_fmt = datetime.strptime(src_date, "%Y-%m-%d").strftime("%d.%m.%Y")
            d_fmt = datetime.strptime(dst_date, "%Y-%m-%d").strftime("%d.%m.%Y")
            names = ", ".join(it.get("name") or it.get("exercise_name") or "" for it in items)
            reply = f"Перенёс тренировку ({names}) с {s_fmt} на {d_fmt}. В календаре {d_fmt} теперь отмечено фиолетовым!"
            append_session_memory(user_id, "user", message)
            append_session_memory(user_id, "assistant", reply)
            return {
                "reply": reply,
                "mode": "plan_moved",
                "from_date": src_date,
                "target_date": dst_date,
                "suggested_plan": items,
                "workout_entry": None,
                "updated_weight_kg": None
            }

    if any(w in low for w in ("отмен", "удал", "убер", "сним")) and any(w in low for w in ("тренировк", "план", "запис", "числ", "завтра", "сегодня")):
        target_d = dates[0] if dates else next((k for k in sorted(sched.keys()) if sched.get(k)), None)
        if target_d and sched.get(target_d):
            d_fmt = datetime.strptime(target_d, "%Y-%m-%d").strftime("%d.%m.%Y")
            reply = f"Снял запланированную тренировку на {d_fmt} и очистил фиолетовую отметку в календаре. Если решишь поставить её на другой день — просто скажи!"
            append_session_memory(user_id, "user", message)
            append_session_memory(user_id, "assistant", reply)
            return {
                "reply": reply,
                "mode": "plan_cancelled",
                "target_date": target_d,
                "suggested_plan": None,
                "workout_entry": None,
                "updated_weight_kg": None
            }

    is_planning_new = any(p in low for p in (
        "давай попробуем", "давай запланируем", "составь тренировку", "составь план",
        "сделаем на завтра", "хочу запланировать", "накидай план", "придумай тренировку"
    ))
    is_asking_plan = (not is_planning_new) and any(p in low for p in (
        "что у нас", "что запланировано", "что намечено", "какая тренировка",
        "какой план", "покажи план", "что в плане", "покажи что в плане"
    ))
    if is_asking_plan:
        today_iso = _now_msk().strftime("%Y-%m-%d")
        q_date = dates[0] if dates else (today_iso if sched.get(today_iso) else next((k for k in sorted(sched.keys()) if k >= today_iso and sched.get(k)), today_iso))
        d_fmt = datetime.strptime(q_date, "%Y-%m-%d").strftime("%d.%m.%Y")
        items = sched.get(q_date) or []
        if items:
            lines = [
                f"{idx + 1}. **{it.get('name') or it.get('exercise_name')}** — {it.get('sets', 3)}×{it.get('reps', 12)} ({it.get('weight', 0)} кг)"
                for idx, it in enumerate(items)
            ]
            reply = (
                f"На **{d_fmt}** у нас в календаре запланирована тренировка:\n\n" + "\n".join(lines) +
                f"\n\nОставляем в силе, загружаем в работу или переносим на другую дату?"
            )
        else:
            reply = f"На **{d_fmt}** в календаре пока пусто, {first_name}. Составить и поставить тренировку на этот день?"
        append_session_memory(user_id, "user", message)
        append_session_memory(user_id, "assistant", reply)
        return {
            "reply": reply,
            "mode": "chat",
            "target_date": q_date,
            "suggested_plan": None,
            "workout_entry": None,
            "updated_weight_kg": None
        }

    return None




_NEGATION_MARKERS = (
    "не надо", "не записывай", "не сохраняй", "не вноси", "не добавляй",
    "отмена", "отмени", "просто рассуждаем", "просто спрашиваю", "просто обсуждаем", "не пиши"
)

_DISCUSSION_MARKERS = (
    "ну вообще", "обычно я", "как думаешь", "как тебе", "стоит ли",
    "можно ли", "рассуждаем", "обсуждаем", "посоветуй", "подскажи", "почему", "зачем"
)


def _is_negated_or_discussion(low_msg: str) -> bool:
    return any(p in low_msg for p in _NEGATION_MARKERS) or any(p in low_msg for p in _DISCUSSION_MARKERS)


_SAVE_VERBS_RE = re.compile(
    r"\b(?:запиш\w*|запис\w*|занес\w*|забе\w*|заби\w*|сохран\w*|добав\w*|фиксир\w*|зафиксир\w*|закин\w*|внес\w*|перенес\w*)\b"
)
_NOTEBOOK_TARGETS_RE = re.compile(
    r"\b(?:блокнот\w*|журнал\w*|дневник\w*|истори\w*|календар\w*|баз\w*|бд|тренировк\w*|подход\w*|итог\w*|вс[её]|е[её]|черновик\w*)\b"
)
_PLAN_TARGETS_RE = re.compile(
    r"\b(?:план\w*|запланир\w*|расписан\w*)\b"
)


def _has_explicit_record_intent(low_msg: str, user_id: int, check_prev: bool = True, has_active_screen_plan: bool = False) -> tuple[bool, bool]:
    if _is_negated_or_discussion(low_msg):
        return False, False
    if any(q in low_msg for q in ("покажи", "какой план", "что в плане", "что запланировано", "посмотри")):
        return False, False


    has_verb = bool(_SAVE_VERBS_RE.search(low_msg))
    has_plan_target = bool(_PLAN_TARGETS_RE.search(low_msg))
    has_nb_target = bool(_NOTEBOOK_TARGETS_RE.search(low_msg))

    want_plan = has_plan_target and (has_verb or "в план" in low_msg or "запланир" in low_msg)
    # Если на экране уже есть активный план и пользователь говорит «добавь ещё <упражнение>...» — дописываем прямо в план!
    if not want_plan and has_active_screen_plan and not has_nb_target:
        if re.search(r"\b(?:добав\w*|допиш\w*|включ\w*|постав\w*|закин\w*)\b", low_msg):
            want_plan = True

    want_notebook = not want_plan and (
        (has_verb and has_nb_target)
        or any(p in low_msg for p in ("в блокнот", "в журнал", "в дневник", "в календарь", "в базу", "в бд"))
    )

    if check_prev and not want_plan and not want_notebook:
        prev_msgs = [m["content"].lower() for m in _CHAT_WINDOWS.get(user_id, []) if m.get("role") == "user"]
        if prev_msgs and not _is_negated_or_discussion(prev_msgs[-1]):
            last_user = prev_msgs[-1]
            if _PLAN_TARGETS_RE.search(last_user):
                want_plan = True
            elif _SAVE_VERBS_RE.search(last_user) or _NOTEBOOK_TARGETS_RE.search(last_user):
                want_notebook = True
    return want_plan, want_notebook


def _extract_items_from_text(text: str) -> list[dict]:
    """Страховка: вытаскивает список упражнений из ответа тренера (в одной или двух строках)."""
    items: list[dict] = []
    if not text:
        return items
    skip_prefixes = ("сегодня ты сделал", "итого", "общий тоннаж", "записал", "поставил", "принял", "накопительная")
    pending_header: tuple[str, float] | None = None

    for line in text.splitlines():
        clean_line = re.sub(r"\*+", "", line).strip()
        if not clean_line:
            continue
        is_bullet = bool(re.match(r"^[•\-–—]\s*", clean_line))
        clean_line = re.sub(r"^(?:\d+[\.\)]|[•\-–—])\s*", "", clean_line).strip()

        if is_bullet and pending_header:
            m_sr = re.search(r"(\d+)\s*(?:подход[а-я]*|x|х|\*)\s*(?:по\s*)?(\d+)", clean_line.lower())
            if m_sr:
                w_m = re.search(r"(\d+(?:[.,]\d+)?)\s*кг", clean_line.lower())
                w_val = float(w_m.group(1).replace(",", ".")) if w_m else pending_header[1]
                items.append({
                    "name": pending_header[0],
                    "exercise_name": pending_header[0],
                    "sets": int(m_sr.group(1)),
                    "reps": int(m_sr.group(2)),
                    "weight": w_val
                })
                pending_header = None
                continue

        if clean_line.endswith(":"):
            hdr_raw = clean_line[:-1].strip()
            w_m = re.search(r"\((\d+(?:[.,]\d+)?)\s*кг\)", hdr_raw.lower())
            hdr_w = float(w_m.group(1).replace(",", ".")) if w_m else 0.0
            hdr_name = re.sub(r"\s*\([^)]*\)\s*", "", hdr_raw).strip()
            if len(hdr_name) >= 3 and not any(hdr_name.lower().startswith(sp) for sp in skip_prefixes):
                pending_header = (hdr_name, hdr_w)
                continue

        pending_header = None
        parts = re.split(r"\s*(?::|—|–|\s-\s)\s*", clean_line, maxsplit=1)
        if len(parts) < 2:
            continue

        ex_name = parts[0].strip(" .,-—–")
        if len(ex_name) < 3 or any(ex_name.lower().startswith(sp) for sp in skip_prefixes):
            continue
        tail = parts[1].strip()
        w_m_all = re.search(r"(\d+(?:[.,]\d+)?)\s*кг", tail.lower())
        w_all = float(w_m_all.group(1).replace(",", ".")) if w_m_all else 0.0

        m_paren = re.search(r"\(([\d\s,]+)\)", tail)
        m_csv_reps = re.search(r"(?:\d+\s*[xх×\*]\s*)?(\d+(?:\s*,\s*\d+){1,})", tail)
        if m_paren and "," in m_paren.group(1):
            reps_vals = [int(x) for x in re.findall(r"\d+", m_paren.group(1))]
        elif m_csv_reps:
            reps_vals = [int(x) for x in re.findall(r"\d+", m_csv_reps.group(1))]
        else:
            reps_vals = []

        if reps_vals:
            for r_v in reps_vals:
                items.append({
                    "name": ex_name,
                    "exercise_name": ex_name,
                    "sets": 1,
                    "reps": r_v,
                    "weight": w_all
                })
            continue

        has_sr = bool(re.search(r"\d+\s*(?:подход[а-я]*|x|х|\*)\s*(?:по\s*)?\d+", tail.lower()))
        has_kg = bool(w_m_all)
        if not has_sr and not has_kg:
            continue
        if not has_sr and has_kg:
            items.append({
                "name": ex_name,
                "exercise_name": ex_name,
                "sets": 3,
                "reps": 12,
                "weight": w_all
            })
            continue

        segments = re.split(r"\)\s*,\s*|;\s*", tail)
        for seg in segments:
            seg_clean = seg.strip()
            if not seg_clean:
                continue
            w_m = re.search(r"(\d+(?:[.,]\d+)?)\s*кг", seg_clean.lower())
            weight = float(w_m.group(1).replace(",", ".")) if w_m else 0.0
            sr_matches = re.findall(r"(\d+)\s*(?:подход[а-я]*|x|х|\*)\s*(?:по\s*)?(\d+)", seg_clean.lower())
            for s_str, r_str in sr_matches:
                items.append({
                    "name": ex_name,
                    "exercise_name": ex_name,
                    "sets": int(s_str),
                    "reps": int(r_str),
                    "weight": weight
                })
    return items




def generate_coach_reply(message: str, user: User, db: Session, detect_muscle_fn=None,
                         current_plan: Optional[list] = None, scheduled_plans: Optional[dict] = None,
                         language: str = "ru") -> dict:
    clean_msg = message.strip()
    low_msg = clean_msg.lower()
    first_name = (user.full_name or "Атлет").split()[0]
    target_date = _extract_target_date(clean_msg)
    if not target_date and _CHAT_WINDOWS.get(user.id):
        last_bot_msg = next((m["content"] for m in reversed(_CHAT_WINDOWS[user.id]) if m.get("role") == "assistant"),
                            "")
        if "на завтра" in last_bot_msg.lower() and any(
                w in low_msg for w in ("давай", "составь", "запланируй", "попробуем", "хочу", "ок", "да")):
            target_date = (_now_msk() + timedelta(days=1)).strftime("%Y-%m-%d")

    # 0. Управление расписанием в календаре (перенос / отмена / просмотр даты)
    sched_res = _handle_schedule_dialog(user.id, clean_msg, scheduled_plans, first_name, db)

    if sched_res:
        return sched_res

    # 1. Очистка черновика по прямой просьбе
    if any(p in low_msg for p in ("очисти черновик", "сбрось черновик", "удали черновик", "начни заново")):
        _SESSION_DRAFT.pop(user.id, None)
        _PENDING_PLANS.pop(user.id, None)
        _CHAT_WINDOWS[user.id] = []
        reply = f"Чистый лист, {first_name}! Всё очистил — погнали дальше или просто поболтаем."
        return {
            "reply": reply, "mode": "chat", "suggested_plan": None,
            "target_date": target_date, "workout_entry": None, "updated_weight_kg": None
        }



    # 2. Обновление веса тела ("мой вес 67.2" / "обнови мой вес на 68")
    new_weight = parse_weight_update(clean_msg)
    if new_weight is not None:
        user.weight_kg = new_weight
        today_str = _now_msk().strftime("%Y-%m-%d")
        nutri_today = (
            db.query(DailyNutritionLog)
            .filter(DailyNutritionLog.user_id == user.id, DailyNutritionLog.log_date == today_str)
            .first()
        )
        if nutri_today:
            nutri_today.weight_kg = new_weight
        db.commit()
        reply = (
            f"Зафиксировал вес: **{new_weight} кг**! Обновил твой профиль, пересчитал норму КБЖУ "
            f"и поставил свежую отметку на графике. Двигаемся к цели {user.target_weight_kg} кг."
        )
        append_session_memory(user.id, "user", clean_msg)
        append_session_memory(user.id, "assistant", reply)
        return {
            "reply": reply, "mode": "weight_updated", "updated_weight_kg": new_weight,
            "workout_entry": None, "suggested_plan": None, "target_date": None
        }



    # 2.1. Обновление целевого веса ("поставь цель 72" / "целевой вес 72.5")
    new_target_w = parse_target_weight_update(clean_msg)
    if new_target_w is not None:
        user.target_weight_kg = new_target_w
        if user.weight_kg:
            if new_target_w < user.weight_kg - 0.5:
                user.goal = "cut"
            elif new_target_w > user.weight_kg + 0.5:
                user.goal = "bulk"
            else:
                user.goal = "recomp"
        db.commit()
        reply = (
            f"Принято, {first_name}! Обновил твой целевой вес до **{new_target_w} кг**. "
            f"Перестроил целевой уровень на биржевом графике, анкету и коридор КБЖУ!"
        )
        append_session_memory(user.id, "user", clean_msg)
        append_session_memory(user.id, "assistant", reply)
        return {
            "reply": reply, "mode": "target_weight_updated",
            "updated_target_weight_kg": new_target_w,
            "updated_weight_kg": None, "workout_entry": None,
            "suggested_plan": None, "target_date": None
        }

    if re.search(
            r"\b(?:обнов\w*|запиш\w*|поменя\w*|измен\w*|постав\w*|зафиксир\w*)\s+(?:мой\s+|новый\s+)?целев\w*\s+вес\b",
            low_msg
    ):
        reply = f"Конечно, {first_name}! Назови точную цифру целевого веса в килограммах (например: «поставь целевой вес 71»)."
        append_session_memory(user.id, "user", clean_msg)
        append_session_memory(user.id, "assistant", reply)
        return {
            "reply": reply, "mode": "chat", "updated_target_weight_kg": None,
            "updated_weight_kg": None, "workout_entry": None,
            "suggested_plan": None, "target_date": None
        }

    # 3. Универсальный ИИ-мозг (понимает любую речь, строит черновик, сохраняет в Блокнот или План)
    db_context = _build_user_context(user, db, target_date=target_date)
    draft = _SESSION_DRAFT.get(user.id) or []
    pending = _PENDING_PLANS.get(user.id)
    screen_plan = list(current_plan) if isinstance(current_plan, list) else []
    current_items = (
        list(draft) if draft
        else (list(pending.get("items")) if pending and pending.get("items") else screen_plan)
    )

    saved_date = target_date or (pending.get("target_date") if pending else None)

    draft_lines, _, _ = _format_draft_lines(current_items)
    draft_context = (
        "АКТУАЛЬНЫЙ ЧЕРНОВИК ТРЕНИРОВКИ:\n" + "\n".join(draft_lines) + "\n"
        if draft_lines else "АКТУАЛЬНЫЙ ЧЕРНОВИК ТРЕНИРОВКИ: пуст.\n"
    )

    compressed_note = _COMPRESSED_CONTEXT.get(user.id, "")
    compressed_context = (
        f"ИТОГ ПРЕДЫДУЩЕЙ СЕССИИ: {compressed_note}\n" if compressed_note else ""
    )

    lang_instructions = {
        "ru": "ЯЗЫК ОТВЕТА: Отвечай строго на русском языке.",
        "en": "RESPONSE LANGUAGE: Reply strictly in natural, friendly English (including the JSON 'reply' field and exercise titles in your message).",
        "de": "ANTWORTSPRACHE: Antworte strikt auf natürlichem, freundlichem Deutsch (einschließlich des 'reply'-Feldes im JSON).",
        "es": "IDIOMA DE RESPUESTA: Responde estrictamente en español natural y cercano (incluido el campo 'reply' del JSON)."
    }
    lang_directive = lang_instructions.get((language or "ru").lower(), lang_instructions["ru"])

    system_prompt = (
        f"{lang_directive}\n"
        f"Ты — живой, тёплый и умный персональный фитнес-наставник атлета {first_name} в Workout Vault. "
        f"Общайся естественно, по-товарищески, без канцелярита и повторяющихся шаблонных фраз — как опытный тренер-напарник в зале.\n\n"
        f"ХАРАКТЕР И ЭМПАТИЯ:\n"
        f"- Реагируй по-человечески на контекст: если атлет пишет об усталости, недосыпе или лёгком дискомфорте "
        f"(в плече, пояснице, локте, колене или животе) — сначала прояви участие, предложи разминку, снижение веса или безопасную замену, "
        f"и только потом фиксируй цифры.\n"
        f"- При острой или резкой боли в груди, спине или суставе — тренировка прекращается сразу, без стыда и уговоров; диагнозы не ставишь, при стойкой боли мягко советуешь показаться врачу.\n"
        f"- Отмечай реальный прогресс с опорой на факты из контекста (личные рекорды, рост тоннажа, регулярность), но делай это кратко и по делу.\n"
        f"- Варьируй подачу и начало фраз, чтобы диалог звучал живо, а не как автоответчик.\n\n"
        f"КОНТЕКСТ АТЛЕТА:\n{db_context}\n{compressed_context}{draft_context}\n"

        f"ПРАВИЛА РАБОТЫ:\n"
        f"1. ПИТАНИЕ И МЕНЮ: Если атлет просит меню или спрашивает про питание/калораж — ОБЯЗАТЕЛЬНО опирайся на блок "
        f"«РАСЧЁТНАЯ НОРМА ПИТАНИЯ ИЗ ПРОФИЛЯ» (сначала в 1–2 строках назови его точные цифры ккал и БЖУ из профиля), "
        f"а само меню оформи СТРОГО в виде аккуратной Markdown-таблицы без лишнего текста-сочинения:\n"
        f"| Приём | Блюдо и граммовка | Ккал / БЖУ |\n"
        f"|---|---|---|\n"
        f"| Завтрак | Овсянка (сухая) + яйца | 540 ккал (Б:30 Ж:18 У:62) |\n"
        f"В последней строке таблицы укажи «Итого за день» с суммой ккал и БЖУ под норму этого атлета.\n"
        f"2. НАУЧНАЯ ПЕРИОДИЗАЦИЯ И ПРОГРЕССИЯ: Когда обсуждаешь тренировки, веса или самочувствие — мягко и по делу "
        f"учитывай фазу цикла (набор / сушка / удержание) и историю крайних тренировок из контекста. Применяй принцип двойной прогрессии: "
        f"если в прошлый раз атлет заметно прибавил рабочий вес или сделал большой объём, советуй закрепить этот вес на 1–2 тренировки "
        f"для адаптации связок и ЦНС, прежде чем снова поднимать нагрузку.\n"
        f"3. Понимай любую живую речь: подходы списком («16, 16, 18, 20, 16»), через крестик («3×10»), "
        f"описание движения своими словами. НИКОГДА не умножай повторения на число подходов (3×10 = три подхода по 10 повторений). "
        f"Никогда не выдумывай лишние упражнения из прошлых дней.\n"
        f"4. Веди ПОЛНЫЙ накопительный черновик текущей тренировки: если тренировка уже идёт, в поле \"items\" ВСЕГДА возвращай "
        f"ВСЕ актуальные упражнения и подходы с самого начала сегодняшней сессии, чтобы при команде «покажи всю тренировку» "
        f"или «запиши в блокнот» не потерялся ни один подход. "
        f"СТРОГОЕ ПРАВИЛО ИСПРАВЛЕНИЙ: если атлет просит исправить, поменять или уточнить вес, подходы или повторения в уже "
        f"названном упражнении (например: «там был свой вес», «исправь на 4×14», «не 10.5 кг, а без веса»), ОБЯЗАТЕЛЬНО ЗАМЕНИ "
        f"старую строку этого упражнения на новую в \"items\" — НИКОГДА не оставляй старый и новый вариант одного упражнения рядом!\n"
        f"5. Определи действие (action):\n"
        f"   - \"save_notebook\" — ВСЕГДА ставь, если атлет просит записать/сохранить/занести/добавить тренировку в блокнот, журнал, дневник, календарь или базу (включая повторную запись после удаления или вторую/вечернюю сессию за тот же день — никогда не отказывай со словами «уже записано»);\n"
        f"   - \"save_plan\" — если атлет просит записать/поставить/добавить тренировку в план (на сегодня, завтра или любую дату);\n"
        f"   - \"chat\" — во всех остальных случаях (меню, обсуждение, вопрос, диктовка подходов без команды записи).\n"
        f"5.1 ПЛАНИРОВЩИК ТРЕНИРОВОК (строго в 2 шага):\n"
        f"   - Шаг 1 (Составление черновика, action = \"chat\"): если атлет говорит «хочу сделать на завтра дельты: махи, жим сидя...» "
        f"(без прямой команды «добавь в план» / «поставь в план»), НЕ сохраняй сразу! Красиво выстрой тренировку (подбери рабочие веса из его истории, "
        f"поставь 3–4 подхода по 12–16 повторений), положи упражнения в поле \"items\" и в конце спроси: «Добавляем эту тренировку в план?».\n"
        f"   - Шаг 2 (Сохранение в план, action = \"save_plan\"): ставь ТОЛЬКО когда атлет прямо просит «добавь в план», «поставь в план», "
        f"«запланируй» (на завтра, на 28 число или любую дату), передав в \"items\" весь утверждённый список упражнений.\n"
        f"   - \"save_notebook\" — ставь, если атлет просит записать уже выполненную тренировку в блокнот, журнал, дневник или базу.\n"
        f"Если атлет просит составить программу с нуля — сначала уточни место занятий (дом/зал) и инвентарь.\n\n"
        f"ФОРМАТ ОТВЕТА — СТРОГО ОДИН ВАЛИДНЫЙ JSON БЕЗ ЛИШНЕГО ТЕКСТА СНАРУЖИ:\n"
        f"{{\n"
        f"  \"reply\": \"Твой живой ответ атлету (или таблица меню)\",\n"
        f"  \"action\": \"chat\",\n"
        f"  \"items\": []\n"
        f"}}"
    )

    messages = [{"role": "system", "content": system_prompt}]
    for item in _CHAT_WINDOWS.get(user.id, []):
        messages.append(item)
    messages.append({"role": "user", "content": clean_msg})

    llm_raw = _call_gigachat_llm(messages)
    if llm_raw:
        raw_clean = re.sub(r"^```(?:json)?\s*|\s*```$", "", llm_raw.strip(), flags=re.IGNORECASE).strip()
        m_obj = re.search(r"\{.*\}", raw_clean, flags=re.DOTALL)
        parsed_obj = None
        if m_obj:
            candidate = m_obj.group(0)
            try:
                parsed_obj = json.loads(candidate)
            except Exception:
                try:
                    fixed_json = re.sub(r",\s*([\]}])", r"\1", candidate)
                    parsed_obj = json.loads(fixed_json, strict=False)
                except Exception:
                    parsed_obj = None

        if not isinstance(parsed_obj, dict):
            m_rep = re.search(r'"reply"\s*:\s*"((?:\\.|[^"\\])*)"', raw_clean, flags=re.DOTALL)
            if m_rep:
                try:
                    extracted = json.loads(f'"{m_rep.group(1)}"')
                except Exception:
                    extracted = m_rep.group(1).replace("\\n", "\n").replace('\\"', '"')
                m_act = re.search(r'"action"\s*:\s*"([^"]+)"', raw_clean)
                parsed_obj = {
                    "reply": extracted,
                    "action": m_act.group(1) if m_act else "chat",
                    "items": []
                }

        if isinstance(parsed_obj, dict):
            reply_text = str(parsed_obj.get("reply") or "").strip()
            action = str(parsed_obj.get("action") or "chat").strip()
            raw_items = parsed_obj.get("items")
            want_plan_flag, want_nb_flag = _has_explicit_record_intent(
                low_msg, user.id, check_prev=False, has_active_screen_plan=bool(screen_plan)
            )
            if want_plan_flag and action == "chat":
                action = "save_plan"
            elif want_nb_flag and action == "chat":
                action = "save_notebook"

            _WORD_TO_INT = {
                "один": 1, "одна": 1, "два": 2, "две": 2, "три": 3,
                "четыре": 4, "пять": 5, "шесть": 6, "семь": 7, "восемь": 8
            }

            def _safe_int(val, default_v: int) -> int:
                s_val = str(val or "").strip().lower()
                if s_val in _WORD_TO_INT:
                    return _WORD_TO_INT[s_val]
                m_num = re.search(r"\d+", s_val)
                return max(1, int(m_num.group(0))) if m_num else default_v

            def _safe_float(val) -> float:
                m_num = re.search(r"\d+(?:[.,]\d+)?", str(val or ""))
                return float(m_num.group(0).replace(",", ".")) if m_num else 0.0

            def _compact_items(items_list: list[dict], is_done: bool) -> list[dict]:
                merged: list[dict] = []
                for it in items_list:
                    ex_name = str(it.get("exercise_name") or it.get("name") or "").strip()
                    if not ex_name:
                        continue
                    s_v = _safe_int(it.get("sets"), 1)
                    r_v = _safe_int(it.get("reps"), 12)
                    w_v = _safe_float(it.get("weight"))
                    if (
                            merged
                            and merged[-1]["exercise_name"].lower() == ex_name.lower()
                            and merged[-1]["reps"] == r_v
                            and abs(merged[-1]["weight"] - w_v) < 0.01
                    ):
                        merged[-1]["sets"] += s_v
                    else:
                        merged.append({
                            "name": ex_name,
                            "exercise_name": ex_name,
                            "sets": s_v,
                            "reps": r_v,
                            "weight": w_v,
                            "done": is_done
                        })
                return merged

            raw_norm = []
            if isinstance(raw_items, list):
                for it in raw_items:
                    if not isinstance(it, dict):
                        continue
                    raw_ex = str(it.get("exercise_name") or it.get("name") or "").strip()
                    if not raw_ex:
                        continue
                    raw_norm.append({
                        "name": raw_ex,
                        "exercise_name": raw_ex,
                        "sets": _safe_int(it.get("sets"), 1),
                        "reps": _safe_int(it.get("reps"), 12),
                        "weight": _safe_float(it.get("weight"))
                    })
            if not raw_norm and action in ("save_notebook", "save_plan"):
                source_items = list(current_items)
                if not source_items:
                    for msg_item in reversed(_CHAT_WINDOWS.get(user.id, [])):
                        if msg_item.get("role") == "assistant":
                            parsed_from_chat = _extract_items_from_text(msg_item.get("content", ""))
                            if parsed_from_chat:
                                source_items = parsed_from_chat
                                break
                raw_norm = [
                    {
                        "name": (it.get("exercise_name") or it.get("name") or "").strip(),
                        "exercise_name": (it.get("exercise_name") or it.get("name") or "").strip(),
                        "sets": _safe_int(it.get("sets"), 1),
                        "reps": _safe_int(it.get("reps"), 12),
                        "weight": _safe_float(it.get("weight"))
                    }
                    for it in source_items if (it.get("exercise_name") or it.get("name"))
                ]
            today_iso = _now_msk().strftime("%Y-%m-%d")
            plan_date = saved_date or today_iso
            is_future_plan = plan_date > today_iso

            if action == "save_plan":
                # Если в _PENDING_PLANS лежит предложенный тренером план и атлет просто подтвердил («Да, добавь в план») — берём точный список из буфера без обрезки от LLM
                pending_items = (pending.get("items") or []) if isinstance(pending, dict) else []
                is_simple_confirm = len(low_msg.split()) <= 6 and not re.search(r"\d+", low_msg)
                if pending_items and (is_simple_confirm or len(raw_norm) < len(pending_items)):
                    raw_norm = [
                        {
                            "name": (it.get("exercise_name") or it.get("name") or "").strip(),
                            "exercise_name": (it.get("exercise_name") or it.get("name") or "").strip(),
                            "sets": _safe_int(it.get("sets"), 3),
                            "reps": _safe_int(it.get("reps"), 12),
                            "weight": _safe_float(it.get("weight"))
                        }
                        for it in pending_items if (it.get("exercise_name") or it.get("name"))
                    ]

            if action == "save_plan" and not is_future_plan and screen_plan:
                # Страховка дозаписи в сегодняшний план прямо из фразы пользователя
                has_new = any(
                    it["exercise_name"].lower() not in {
                        (s.get("name") or s.get("exercise_name") or "").strip().lower() for s in screen_plan
                    }
                    for it in raw_norm
                )
                if not has_new:
                    m_tail = re.search(
                        r"(?:добав\w*|допиш\w*|включ\w*|постав\w*|закин\w*)\s+(?:пожалуйста\s+|ещ[её]\s+)*(.+)",
                        low_msg)
                    if m_tail:
                        t_str = m_tail.group(1).strip()
                        s_v, r_v, w_v = 1, 12, 0.0
                        m_w = re.search(r"(\d+(?:[.,]\d+)?)\s*кг", t_str)
                        if m_w:
                            w_v = float(m_w.group(1).replace(",", "."))
                        m_sr1 = re.search(r"(\d+|один|два|три|четыре|пять)\s*(?:подход[а-я]*|x|х|\*)\s*(?:по\s*)?(\d+)",
                                          t_str)
                        m_sr2 = re.search(
                            r"(\d+)\s*(?:раз[а]?|повтор[а-я]*)\s*(\d+|один|два|три|четыре|пять)\s*подход[а-я]*", t_str)
                        if m_sr1:
                            s_v = _safe_int(m_sr1.group(1), 1)
                            r_v = _safe_int(m_sr1.group(2), 12)
                        elif m_sr2:
                            r_v = _safe_int(m_sr2.group(1), 12)
                            s_v = _safe_int(m_sr2.group(2), 1)
                        ex_clean = re.split(
                            r"\b(?:\d+|один|два|три|четыре|пять)\s*(?:подход|раз|повтор|x|х|\*)|\d+(?:[.,]\d+)?\s*кг",
                            t_str
                        )[0].strip(" ,.-")
                        if len(ex_clean) >= 3:
                            ex_cat = _match_catalog_exercise(ex_clean, db)
                            raw_norm.append({
                                "name": ex_cat,
                                "exercise_name": ex_cat,
                                "sets": s_v,
                                "reps": r_v,
                                "weight": w_v
                            })

            if action == "save_plan" and not is_future_plan and raw_norm and screen_plan:
                existing_names = {
                    (it.get("name") or it.get("exercise_name") or "").strip().lower()
                    for it in screen_plan
                }
                base_list = [
                    {
                        "name": (it.get("name") or it.get("exercise_name") or "").strip(),
                        "exercise_name": (it.get("exercise_name") or it.get("name") or "").strip(),
                        "sets": _safe_int(it.get("sets"), 3),
                        "reps": _safe_int(it.get("reps"), 12),
                        "weight": _safe_float(it.get("weight"))
                    }
                    for it in screen_plan if (it.get("name") or it.get("exercise_name"))
                ]
                for new_it in raw_norm:
                    if new_it["exercise_name"].lower() not in existing_names:
                        base_list.append(new_it)
                        existing_names.add(new_it["exercise_name"].lower())
                raw_norm = base_list

            if not raw_norm and action == "chat" and reply_text:
                parsed_reply_items = _extract_items_from_text(reply_text)
                if parsed_reply_items:
                    raw_norm = parsed_reply_items

            norm_items = _compact_items(raw_norm, is_done=(action != "save_plan"))

            if action == "save_plan" and norm_items:
                _PENDING_PLANS.pop(user.id, None)
                _SESSION_DRAFT.pop(user.id, None)
                lines, total_sets, total_tonnage = _format_draft_lines(norm_items)
                ton_note = f", тоннаж **{round(total_tonnage)} кг**" if total_tonnage > 0 else ""
                if is_future_plan:
                    final_reply = (
                            f"**Запланировал тренировку в календаре на {plan_date} ({total_sets} подх.{ton_note}):**\n\n"
                            + "\n".join(lines)
                            + f"\n\nТекущий план на сегодня не трогал — когда наступит **{plan_date}**, просто нажми в календаре «Загрузить в план тренировки»."
                    )
                    append_session_memory(user.id, "user", clean_msg)
                    append_session_memory(user.id, "assistant", final_reply)
                    return {
                        "reply": final_reply, "mode": "plan_scheduled", "suggested_plan": norm_items,
                        "target_date": plan_date, "workout_entry": None, "updated_weight_kg": None
                    }
                final_reply = (
                        f"**Обновил «План тренировки» на {plan_date} ({total_sets} подх.{ton_note}):**\n\n"
                        + "\n".join(lines)
                )
                append_session_memory(user.id, "user", clean_msg)
                append_session_memory(user.id, "assistant", final_reply)
                return {
                    "reply": final_reply, "mode": "plan_approved", "suggested_plan": norm_items,
                    "target_date": plan_date, "workout_entry": None, "updated_weight_kg": None
                }

            if action == "save_notebook" and norm_items:
                log_date_str = saved_date or _now_msk().strftime("%Y-%m-%d")
                created_dt = datetime.strptime(log_date_str, "%Y-%m-%d") + timedelta(hours=12)
                for it in norm_items:
                    ex_name = _match_catalog_exercise(it["exercise_name"], db)
                    dup = (
                        db.query(Workout)
                        .filter(
                            Workout.user_id == user.id,
                            Workout.exercise_name == ex_name,
                            Workout.sets == it["sets"],
                            Workout.reps == it["reps"],
                            Workout.weight == it["weight"],
                            func.date(Workout.created_at) == created_dt.date()
                        )
                        .first()
                    )
                    if not dup:
                        db.add(Workout(
                            user_id=user.id,
                            exercise_name=ex_name,
                            sets=it["sets"],
                            reps=it["reps"],
                            weight=it["weight"],
                            created_at=created_dt
                        ))
                db.commit()
                lines, total_sets, total_tonnage = _format_draft_lines(norm_items)
                ton_note = f", общий тоннаж **{round(total_tonnage)} кг**" if total_tonnage > 0 else ""
                compress_session_memory(user.id, f"Тренировка за {log_date_str} сохранена в БД ({total_sets} подх.).")
                _SESSION_DRAFT.pop(user.id, None)
                final_reply = (
                    f"Отлично, {first_name}! Записал тренировку в «Блокнот» на **{log_date_str}** "
                    f"({total_sets} подх.{ton_note}):\n\n" + "\n".join(lines)
                )
                return {
                    "reply": final_reply, "mode": "workout_logged", "suggested_plan": norm_items,
                    "target_date": log_date_str, "workout_entry": None, "updated_weight_kg": None
                }
            if action in ("save_notebook", "save_plan") and not norm_items:
                warn_reply = (
                    f"{first_name}, не увидел список упражнений для сохранения. "
                    f"Повтори их одним сообщением (например: «Подтягивания 5 подходов, отжимания 2×24») — и я сразу запишу!"
                )
                append_session_memory(user.id, "user", clean_msg)
                append_session_memory(user.id, "assistant", warn_reply)
                return {
                    "reply": warn_reply, "mode": "chat", "workout_entry": None,
                    "updated_weight_kg": None, "suggested_plan": None, "target_date": saved_date
                }


            if norm_items:
                if "добавить эту тренировку в план" in reply_text.lower() or "добавляем эту тренировку в план" in reply_text.lower():
                    _PENDING_PLANS[user.id] = {"items": norm_items, "target_date": saved_date}
                else:
                    _SESSION_DRAFT[user.id] = norm_items

            final_chat = _clean_markdown(reply_text)
            for _ in range(3):
                if final_chat.startswith("{") and '"reply"' in final_chat:
                    try:
                        inner = json.loads(final_chat)
                        if isinstance(inner, dict) and inner.get("reply"):
                            final_chat = _clean_markdown(str(inner["reply"]))
                            continue
                    except Exception:
                        m_in = re.search(r'"reply"\s*:\s*"((?:\\.|[^"\\])*)"', final_chat, flags=re.DOTALL)
                        if m_in:
                            final_chat = _clean_markdown(m_in.group(1).replace("\\n", "\n").replace('\\"', '"'))
                            continue
                break
            final_chat = final_chat or "Принял, продолжаем!"

            append_session_memory(user.id, "user", clean_msg)
            append_session_memory(user.id, "assistant", final_chat)
            return {
                "reply": final_chat, "mode": "chat", "workout_entry": None,
                "updated_weight_kg": None, "suggested_plan": None, "target_date": saved_date
            }

        fallback_reply = _clean_markdown(llm_raw)
        append_session_memory(user.id, "user", clean_msg)
        append_session_memory(user.id, "assistant", fallback_reply)
        return {
            "reply": fallback_reply, "mode": "chat", "workout_entry": None,
            "updated_weight_kg": None, "suggested_plan": None, "target_date": saved_date
        }

    # Умный локальный фолбэк при таймауте облачного шлюза GigaChat
    cur_w = float(user.weight_kg or 68.3)
    tgt_w = float(user.target_weight_kg or 71.0)
    diff_w = round(tgt_w - cur_w, 1)
    lang_code = (language or "ru").lower()

    if any(w in low_msg for w in ("привет", "как дела", "здравствуй", "доброе утро", "добрый день", "hi", "hello", "hola", "hallo")):
        if lang_code == "en":
            offline_reply = (
                f"Hey {first_name}! I'm right here with you. Your current weight is **{cur_w} kg** "
                f"(target **{tgt_w} kg**, {diff_w:+.1f} kg to go). "
                f"Sber's cloud gateway is taking a short holiday break, so tell me what we're training or logging today!"
            )
        elif lang_code == "de":
            offline_reply = (
                f"Hallo {first_name}! Ich bin startklar. Dein aktuelles Gewicht liegt bei **{cur_w} kg** "
                f"(Ziel **{tgt_w} kg**). Was steht heute auf dem Plan?"
            )
        elif lang_code == "es":
            offline_reply = (
                f"¡Hola {first_name}! Aquí estoy contigo. Tu peso actual es **{cur_w} kg** "
                f"(meta **{tgt_w} kg**). ¿Qué entrenamos o registramos hoy?"
            )
        else:
            offline_reply = (
                f"На связи, {first_name}! С Новым годом! В базе всё чётко: текущий вес **{cur_w} кг**, "
                f"цель **{tgt_w} кг** (до цели **{diff_w:+.1f} кг**). "
                f"Внешний шлюз Сбера в праздники отвечает с задержкой, но я рядом — можем записать подходы, обновить вес или сверить план!"
            )
    else:
        offline_reply = (
            f"На связи, {first_name}! Внешний облачный шлюз GigaChat сейчас перегружен в праздники, "
            f"но локальный режим работает без сбоев: текущий вес **{cur_w} кг** → цель **{tgt_w} кг**. "
            f"Можешь прямо сейчас продиктовать подходы, обновить вес («мой вес 68.4») или попросить показать план!"
        )

    append_session_memory(user.id, "user", clean_msg)
    append_session_memory(user.id, "assistant", offline_reply)
    return {
        "reply": offline_reply, "mode": "chat", "workout_entry": None,
        "updated_weight_kg": None, "suggested_plan": None, "target_date": saved_date
    }
























