from typing import Optional
import os
import json
import re
import ssl
import uuid
import time
import random
import urllib.request
import urllib.parse
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from sqlalchemy import func
from sqlalchemy.orm import Session
from db_models import User, Workout, Exercise, DailyNutritionLog

from coach_parser import parse_workout_command, parse_weight_update, parse_batch_workout_log


# ==============================================================================================
# ТРЁХУРОВНЕВАЯ БЫСТРАЯ ПАМЯТЬ + ЖИВАЯ СЕССИЯ ТРЕНИРОВКИ (Live Copilot + Черновик плана)
# ==============================================================================================
_CHAT_WINDOWS: dict[int, list[dict]] = {}
_COMPRESSED_CONTEXT: dict[int, str] = {}
_PENDING_PLANS: dict[int, dict] = {}
_ACTIVE_EXERCISES: dict[int, dict] = {}  # {user_id: {"name": str, "weight": float}}
_WEIGHT_REMINDED_DAY: dict[int, str] = {}
_LAST_LOGGED_SESSION: dict[int, list[dict]] = {}
MAX_WINDOW_MESSAGES = 8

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
    "Принято в работу, {name}! Записал: {summary}. Двигаемся ровно и без лишней суеты."
]


def _now_msk() -> datetime:
    """Точное московское время (UTC+3), не зависящее от системного часового пояса контейнера."""
    return datetime.utcnow() + timedelta(hours=3)


def append_session_memory(user_id: int, role: str, content: str) -> None:
    """Уровень 1: Скользящее окно последних 8 реплик для живого непрерывного диалога."""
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


def _extract_target_date(text: str) -> str | None:
    """Извлекает дату вида 'сегодня', 'вчера', '17 число', '24.11', '24 ноября' и возвращает YYYY-MM-DD."""
    now = _now_msk()
    low = text.lower()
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
        year = now.year
        try:
            return datetime(year, month, day).strftime("%Y-%m-%d")
        except ValueError:
            pass

    m_dot = re.search(r"\b(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?\b", text)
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
    """Подбирает точное название из каталога упражнений, чтобы не плодить дубли в БД."""
    if not raw_name:
        return ""
    all_ex = db.query(Exercise.name).all()
    if not all_ex:
        return raw_name
    raw_low = raw_name.lower().strip()
    for (cat_name,) in all_ex:
        if raw_low in cat_name.lower() or cat_name.lower() in raw_low:
            return cat_name
    words = [w for w in re.findall(r"[а-яёa-z]{4,}", raw_low)]
    for (cat_name,) in all_ex:
        cat_low = cat_name.lower()
        if words and all(w[:4] in cat_low for w in words[:2]):
            return cat_name
    return raw_name


def _extract_and_store_plan(user_id: int, llm_text: str, db: Session, target_date: str | None = None) -> str:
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

    # 2. Серия подходов в реальном времени
    ordinals = re.findall(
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
            f"Огонь, {first_name}! Закрыли «{ex_name}»: {len(reps_list)} подхода "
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
def _get_gigachat_token() -> str | None:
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
    """Быстрый вызов GigaChat API с оптимальным балансом глубины и скорости (max_tokens=450)."""
    token = _get_gigachat_token()
    if not token:
        return None

    model_name = os.getenv("GIGACHAT_MODEL", "GigaChat").strip()
    chat_url = "".join(["https://", "gigachat.devices.", "sberbank.ru", "/api/v1/chat/completions"])

    body = json.dumps({
        "model": model_name,
        "messages": messages,
        "temperature": 0.4,
        "max_tokens": 260
    }).encode("utf-8")

    req = urllib.request.Request(
        chat_url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Authorization": f"Bearer {token}"
        },
        method="POST"
    )
    try:
        with urllib.request.urlopen(req, timeout=15, context=_SSL_CTX) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            choices = data.get("choices") or []
            if choices:
                return choices[0].get("message", {}).get("content", "").strip()
    except Exception as e:
        print("GigaChat Chat error:", e)
        return None
    return None



def _build_user_context(user: User, db: Session, target_date: str | None = None) -> str:
    """
    Собирает живое досье атлета из PostgreSQL (users + workouts + daily_nutrition_logs)
    + точный срез за запрошенную дату target_date из архива, если пользователь её назвал.
    """
    now = _now_msk()
    weekdays_ru = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"]
    time_line = (
        f"Текущее время (МСК): {now.strftime('%d.%m.%Y %H:%M')} ({weekdays_ru[now.weekday()]})."
    )

    goal_map = {
        "cut": "сушка и рельеф",
        "recomp": "рекомпозиция (рост мышц при контроле жира)",
        "bulk": "качественный набор мышечной массы"
    }
    goal_text = goal_map.get(user.goal or "recomp", user.goal or "рекомпозиция")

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
        f"Профиль: возраст {user.age or 41} лет, вес {user.weight_kg or '?'} кг (цель {user.target_weight_kg or '?'} кг), "
        f"рост {user.height_cm or '?'} см, цель — {goal_text}, график работы {user.work_schedule or '2/2'}, "
        f"стаж {user.experience_years or 1.0} г. Беречь: {protect_str}."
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
    for m in re.finditer(r"\b(?:с|со|на|за|от)\s+(\d{1,2})(?:\s*-?\s*(?:е|ое|го|му))?\s*(?:числ[оаеу]?)?\b", low):
        day = int(m.group(1))
        try:
            d_s = datetime(now.year, now.month, day).strftime("%Y-%m-%d")
            if d_s not in found:
                found.append(d_s)
        except ValueError:
            pass
    return found


_SESSION_DRAFT: dict[int, list[dict]] = {}  # Живой черновик текущей тренировки по ходу диалога


def _format_draft_lines(items: list[dict]) -> tuple[list[str], int, float]:
    lines = []
    total_sets = 0
    total_tonnage = 0.0
    for idx, it in enumerate(items, 1):
        name = it.get("exercise_name") or it.get("name") or "Упражнение"
        s_cnt = int(it.get("sets") or 3)
        r_cnt = int(it.get("reps") or 12)
        w_val = float(it.get("weight") or 0)
        total_sets += s_cnt
        total_tonnage += s_cnt * r_cnt * w_val
        w_label = f" ({w_val} кг)" if w_val > 0 else " (свой вес / резинка)"
        lines.append(f"{idx}. **{name}**: {s_cnt}×{r_cnt}{w_label}")
    return lines, total_sets, total_tonnage


def _handle_schedule_dialog(user_id: int, message: str, scheduled_plans: Optional[dict], first_name: str) -> Optional[dict]:
    sched = scheduled_plans or {}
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
            reply = f"Перенёс тренировку ({names}) с {s_fmt} на {d_fmt}. В календаре {d_fmt} теперь отмечено фиолевым!"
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

    is_asking_plan = any(p in low for p in ("что у нас", "что запланировано", "что намечено", "какая тренировка на", "какой план на", "покажи план на"))
    if is_asking_plan and dates:
        q_date = dates[0]
        d_fmt = datetime.strptime(q_date, "%Y-%m-%d").strftime("%d.%m.%Y")
        items = sched.get(q_date) or []
        if items:
            lines = [
                f"{idx + 1}. {it.get('name') or it.get('exercise_name')} — {it.get('sets', 3)}×{it.get('reps', 12)} ({it.get('weight', 0)} кг)"
                for idx, it in enumerate(items)
            ]
            reply = (
                f"На {d_fmt} у нас намечена тренировка:\n" + "\n".join(lines) +
                f"\nОставляем в силе, отменяем или переносим на другую дату?"
            )
        else:
            reply = f"На {d_fmt} в календаре пока пусто, {first_name}. Составить и поставить тренировку на этот день?"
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


def _has_explicit_record_intent(low_msg: str, user_id: int, check_prev: bool = True) -> tuple[bool, bool]:
    if _is_negated_or_discussion(low_msg):
        return False, False

    want_plan = any(p in low_msg for p in ("в план", "в тренировочный план", "запланируй", "поставь в план", "добавь в план"))
    want_notebook = any(
        p in low_msg for p in (
            "в блокнот", "в журнал", "в дневник", "в историю", "в календарь", "в базу",
            "занеси", "заноси", "запиши", "записывай", "сохрани", "зафиксируй",
            "занеси в базу", "запиши в базу", "сохрани в базу", "в бд",
            "запиши тренировку", "занеси тренировку", "запиши мою тренировку", "запиши её", "занеси её",
            "запиши это", "занеси это", "сохрани тренировку", "зафиксируй тренировку",
            "запиши всю", "занеси всю", "записывай в блокнот"
        )

    )

    if check_prev and not want_plan and not want_notebook:
        prev_msgs = [m["content"].lower() for m in _CHAT_WINDOWS.get(user_id, []) if m.get("role") == "user"]
        if prev_msgs and not _is_negated_or_discussion(prev_msgs[-1]):
            last_user = prev_msgs[-1]
            if any(p in last_user for p in ("в план", "запланируй")):
                want_plan = True
            elif any(p in last_user for p in ("в блокнот", "в журнал", "в дневник", "в базу", "запиши", "занес", "сохрани")):
                want_notebook = True
    return want_plan, want_notebook



def generate_coach_reply(message: str, user: User, db: Session, detect_muscle_fn=None,
                         current_plan: Optional[list] = None, scheduled_plans: Optional[dict] = None) -> dict:
    clean_msg = message.strip()
    low_msg = clean_msg.lower()
    first_name = (user.full_name or "Атлет").split()[0]
    target_date = _extract_target_date(clean_msg)

    # 0. Живое управление расписанием в календаре
    sched_res = _handle_schedule_dialog(user.id, clean_msg, scheduled_plans, first_name)
    if sched_res:
        return sched_res
    # 0.1. Мгновенный перехват диктовки сетов во время тренировки (Live Copilot)
    live_res = _fast_parse_live_copilot(user.id, clean_msg, db, first_name)
    if live_res:
        return live_res


    want_plan, want_notebook = _has_explicit_record_intent(low_msg, user.id, check_prev=True)
    if _is_negated_or_discussion(low_msg) and any(p in low_msg for p in _NEGATION_MARKERS):
        _SESSION_DRAFT.pop(user.id, None)
        _PENDING_PLANS.pop(user.id, None)

    if any(p in low_msg for p in
           ("очисти черновик", "сбрось черновик", "удали черновик", "начни заново", "забудь черновик")):
        _SESSION_DRAFT.pop(user.id, None)
        _PENDING_PLANS.pop(user.id, None)
        _CHAT_WINDOWS[user.id] = []
        reply = f"Чистый лист, {first_name}! Черновик полностью очищен — можем просто поболтать или диктуй новую тренировку."
        return {
            "reply": reply, "mode": "chat", "suggested_plan": None,
            "target_date": target_date, "workout_entry": None, "updated_weight_kg": None
        }

    is_chat_discussion = "?" in clean_msg or _is_negated_or_discussion(low_msg)
    normalized_batch_text = re.sub(r"\s+(?=\d+[\.\)]\s*[А-ЯЁA-Z])", "\n", clean_msg)
    batch_items = [] if is_chat_discussion else parse_batch_workout_log(normalized_batch_text)

    # 0.2. Запрос показать накопленную за диалог тренировку ("выведи всю тренировку / что у нас получилось")
    draft = _SESSION_DRAFT.get(user.id) or []
    is_show_draft = (
            draft
            and not batch_items
            and any(p in low_msg for p in
                    ("выведи всю", "покажи всю", "что у меня получилось", "что получилось", "итог тренировки",
                     "весь список"))
    )
    if is_show_draft:
        lines, total_sets, total_tonnage = _format_draft_lines(draft)
        ton_note = f", общий тоннаж — **{round(total_tonnage)} кг**" if total_tonnage > 0 else ""
        reply = (
                f"**Вот вся тренировка, которую мы собрали за сессию ({len(draft)} поз., {total_sets} подх.{ton_note}):**\n\n"
                + "\n".join(lines)
                + "\n\nЕсли всё верно — скажи **«запиши в блокнот»** (или **«добавь в план»**), а если нужно поменять вес или подходы — просто напиши что поправить!"
        )
        append_session_memory(user.id, "user", clean_msg)
        append_session_memory(user.id, "assistant", reply)
        return {
            "reply": reply,
            "mode": "chat",
            "suggested_plan": None,
            "target_date": target_date,
            "workout_entry": None,
            "updated_weight_kg": None
        }

    # 0.3. Корректировка веса/повторений в живом черновике ("поменяй вес в ... на 17 кг" / "убери последнее")
    if draft and not batch_items and any(
            w in low_msg for w in ("поменяй", "исправь", "измени", "убери последн", "удали последн")):
        if any(w in low_msg for w in ("убери последн", "удали последн")):
            removed = draft.pop()
            _SESSION_DRAFT[user.id] = draft
            reply = f"Убрал из списка **{removed['exercise_name']}**. Осталось упражнений: {len(draft)}."
            append_session_memory(user.id, "user", clean_msg)
            append_session_memory(user.id, "assistant", reply)
            return {"reply": reply, "mode": "chat", "suggested_plan": None, "target_date": target_date,
                    "workout_entry": None, "updated_weight_kg": None}

        w_match = re.search(r"(?:на|вес)\s*(\d+(?:[.,]\d+)?)\s*кг", low_msg)
        if w_match:
            new_w = float(w_match.group(1).replace(",", "."))
            updated_name = None
            for it in reversed(draft):
                words = [w for w in re.findall(r"[а-яё]{4,}", it["exercise_name"].lower())]
                if any(w[:4] in low_msg for w in words):
                    it["weight"] = new_w
                    updated_name = it["exercise_name"]
                    break
            if not updated_name and draft:
                draft[-1]["weight"] = new_w
                updated_name = draft[-1]["exercise_name"]
            if updated_name:
                lines, total_sets, total_tonnage = _format_draft_lines(draft)
                reply = f"**Обновил вес для «{updated_name}» → {new_w} кг.** Актуальный список:\n\n" + "\n".join(
                    lines)
                append_session_memory(user.id, "user", clean_msg)
                append_session_memory(user.id, "assistant", reply)
                return {"reply": reply, "mode": "chat", "suggested_plan": None, "target_date": target_date,
                        "workout_entry": None, "updated_weight_kg": None}

    # 0.5. Перехват вводных фраз без цифр ("давай начнём тренировку / сейчас скину")
    has_numbers = bool(re.search(r"\d", clean_msg))
    is_prep_phrase = False
    if is_prep_phrase:
        if want_plan:
            reply = f"**На связи, {first_name}!** Диктуй или вставляй упражнения — аккуратно добавлю их в твой «План тренировки»."
        elif want_notebook:
            reply = f"**Готов, {first_name}!** Кидай или надиктуй список с подходами, повторениями и весом — запишу всё в блокнот и разберу."
        else:
            reply = f"**Слушаю тебя, {first_name}!** Рассказывай по ходу тренировки или скидывай весь список — я всё запомню, выстрою в чёткий ряд и запишу в блокнот по твоей команде."
        append_session_memory(user.id, "user", clean_msg)
        append_session_memory(user.id, "assistant", reply)
        return {
            "reply": reply,
            "mode": "chat",
            "suggested_plan": None,
            "target_date": target_date,
            "workout_entry": None,
            "updated_weight_kg": None
        }

    # 1. Прямая запись накопленной/разобранной тренировки в БЛОКНОТ или ПЛАН из последнего лога тренера!
    extracted_from_chat = []
    for m_msg in reversed(_CHAT_WINDOWS.get(user.id, [])):
        if m_msg.get("role") == "assistant":
            for line in m_msg.get("content", "").splitlines():
                m_num = re.match(r"^\s*\d+[\.\)]\s+(.+)$", line.strip())
                if not m_num:
                    continue
                raw_line = re.sub(r"\*+", "", m_num.group(1)).strip()
                parts = re.split(r"\s*[—–-]\s*", raw_line, maxsplit=1)
                ex_title = re.sub(r"\(.*?\)", "", parts[0]).strip()
                if len(ex_title) < 3:
                    continue
                ex_name = _match_catalog_exercise(ex_title, db)
                detail = parts[1] if len(parts) > 1 else raw_line

                w_m = re.search(r"(\d+(?:[.,]\d+)?)\s*кг", detail.lower())
                weight_val = float(w_m.group(1).replace(",", ".")) if w_m else 0.0
                sr_matches = re.findall(r"(\d+)\s*[xх\*×]\s*(\d+)", detail.lower())
                if sr_matches:
                    for s_str, r_str in sr_matches:
                        extracted_from_chat.append({
                            "exercise_name": ex_name,
                            "sets": int(s_str),
                            "reps": int(r_str),
                            "weight": weight_val,
                            "done": True
                        })
                else:
                    extracted_from_chat.append({
                        "exercise_name": ex_name,
                        "sets": 3,
                        "reps": 12,
                        "weight": weight_val,
                        "done": True
                    })
            if extracted_from_chat:
                break

    pending = _PENDING_PLANS.get(user.id)
    buffered_items = (
            (extracted_from_chat if extracted_from_chat else None)
            or (pending.get("items") if pending and pending.get("items") else None)
            or (draft if draft else None)
            or (_LAST_LOGGED_SESSION.get(user.id) if _LAST_LOGGED_SESSION.get(user.id) else None)
    )

    is_save_command = (
            not batch_items
            and not is_prep_phrase
            and (
                    want_notebook
                    or want_plan
                    or any(p in low_msg for p in
                           ("тренировка выполнена", "запиши её", "занеси её", "запиши эту", "занеси эту",
                            "закрыли тренировку", "тренировка завершена"))
            )
    )
    if buffered_items and is_save_command:
        seen_keys = set()
        norm_items = []
        for it in buffered_items:
            ex_n = (it.get("exercise_name") or it.get("name") or "").strip()
            s_val = int(it.get("sets") or 3)
            r_val = int(it.get("reps") or 12)
            w_val = float(it.get("weight") or 0)
            key = (ex_n.lower(), s_val, r_val, w_val)
            if ex_n and key not in seen_keys:
                seen_keys.add(key)
                norm_items.append({
                    "exercise_name": ex_n,
                    "sets": s_val,
                    "reps": r_val,
                    "weight": w_val,
                    "done": not want_plan
                })
        _PENDING_PLANS.pop(user.id, None)
        _SESSION_DRAFT.pop(user.id, None)
        final_date = target_date or (pending.get("target_date") if pending else None)

        final_date = target_date or (pending.get("target_date") if pending else None)
        lines, total_sets, total_tonnage = _format_draft_lines(norm_items)
        ton_note = f", общий тоннаж — **{round(total_tonnage)} кг**" if total_tonnage > 0 else ""

        if want_plan and not want_notebook:
            reply = (
                    f"**Добавил тренировку в «План тренировки» ({len(norm_items)} поз., {total_sets} подх.{ton_note}):**\n\n"
                    + "\n".join(lines)
            )
            _PENDING_PLANS.pop(user.id, None)
            _SESSION_DRAFT.pop(user.id, None)
            append_session_memory(user.id, "user", clean_msg)
            append_session_memory(user.id, "assistant", reply)
            return {
                "reply": reply,
                "mode": "plan_suggested",
                "suggested_plan": norm_items,
                "target_date": final_date,
                "workout_entry": None,
                "updated_weight_kg": None
            }

        compress_session_memory(user.id,
                                f"Записана тренировка в блокнот: {len(norm_items)} поз., {total_sets} подх.")
        _SESSION_DRAFT.pop(user.id, None)
        reply = (
                f"**Готово, {first_name}! Записал всю тренировку ({len(norm_items)} поз., {total_sets} подх.{ton_note}) в блокнот и календарь.**\n\n"
                + "\n".join(lines)
                + "\n\nВсе подходы, веса и расход калорий уже обновились в «Аналитике»."
        )
        _LAST_LOGGED_SESSION[user.id] = list(norm_items)

        return {
            "reply": reply,
            "mode": "workout_logged",
            "suggested_plan": norm_items,
            "target_date": final_date,
            "workout_entry": None,
            "updated_weight_kg": None
        }
    # 1.5. ПАКЕТНЫЙ СПИСОК УПРАЖНЕНИЙ В ТЕКУЩЕМ СООБЩЕНИИ
    if batch_items:
        norm_batch = []
        for it in batch_items:
            matched_ex = _match_catalog_exercise(it["exercise_name"], db)
            norm_batch.append({
                "exercise_name": matched_ex,
                "sets": int(it["sets"]),
                "reps": int(it["reps"]),
                "weight": float(it["weight"]),
                "done": not want_plan
            })

        lines, total_sets, total_tonnage = _format_draft_lines(norm_batch)
        tonnage_note = f", общий тоннаж — **{round(total_tonnage)} кг**" if total_tonnage > 0 else ""

        cur_plan, cur_notebook = _has_explicit_record_intent(low_msg, user.id, check_prev=False)

        if cur_plan:
            reply = (
                    f"**Добавил в «План тренировки» ({len(norm_batch)} поз., {total_sets} подх.{tonnage_note}):**\n\n"
                    + "\n".join(lines)
                    + "\n\nЕсли захочешь докинуть ещё упражнение в план — просто скажи!"
            )
            append_session_memory(user.id, "user", clean_msg)
            append_session_memory(user.id, "assistant", reply)
            return {
                "reply": reply,
                "mode": "plan_suggested",
                "suggested_plan": norm_batch,
                "target_date": target_date,
                "workout_entry": None,
                "updated_weight_kg": None
            }

        if cur_notebook:
            compress_session_memory(user.id,
                                    f"Пакетно записана тренировка: {len(norm_batch)} упражнений, {total_sets} подходов")
            _SESSION_DRAFT.pop(user.id, None)
            reply = (
                    f"**Отличная работа, {first_name}! Записал всю тренировку ({len(norm_batch)} поз., {total_sets} подх.{tonnage_note}) в блокнот и календарь.**\n\n"
                    + "\n".join(lines)
                    + "\n\nВсе подходы, веса и расход калорий уже сохранены в базе."
            )
            return {
                "reply": reply,
                "mode": "workout_logged",
                "suggested_plan": norm_batch,
                "target_date": target_date,
                "workout_entry": None,
                "updated_weight_kg": None
            }

        # Иначе сохраняем в память сессии и выводим аккуратный список с коротким тактичным вопросом
        _PENDING_PLANS[user.id] = {"items": norm_batch, "target_date": target_date}
        _SESSION_DRAFT[user.id] = list(norm_batch)
        review_reply = (
                f"**Отличная работа, {first_name}! Принял и выстроил твою тренировку ({len(norm_batch)} поз., {total_sets} подх.{tonnage_note}):**\n\n"
                + "\n".join(lines)
                + "\n\nЗаписать её в блокнот, добавить в план или разобрать по мышцам и нагрузке?"
        )
        append_session_memory(user.id, "user", clean_msg)
        append_session_memory(user.id, "assistant", review_reply)
        return {
            "reply": review_reply,
            "mode": "chat",
            "suggested_plan": None,
            "target_date": target_date,
            "workout_entry": None,
            "updated_weight_kg": None
        }

    # 2. Обновление веса тела ("мой вес 67.2")
    new_weight = parse_weight_update(clean_msg)
    if new_weight is not None:
        user.weight_kg = new_weight
        db.commit()
        reply = f"Зафиксировал новый вес: {new_weight} кг. Двигаемся в зелёном коридоре к цели {user.target_weight_kg} кг!"
        append_session_memory(user.id, "user", clean_msg)
        append_session_memory(user.id, "assistant", reply)
        return {
            "reply": reply,
            "mode": "weight_updated",
            "updated_weight_kg": new_weight,
            "workout_entry": None,
            "suggested_plan": None,
            "target_date": None
        }

    # 3. Упражнение с одним или серией подходов по ходу тренировки
    parsed_single = parse_workout_command(clean_msg) if "?" not in clean_msg and len(clean_msg.split()) <= 9 else None

    if parsed_single and parsed_single.get("entries"):
        matched_name = _match_catalog_exercise(parsed_single["exercise_name"], db)
        parsed_single["exercise_name"] = matched_name
        first_e = parsed_single["entries"][0]
        _ACTIVE_EXERCISES[user.id] = {"name": matched_name, "weight": first_e.get("weight", 0)}

        cur_plan, cur_notebook = _has_explicit_record_intent(low_msg, user.id, check_prev=False)
        if cur_plan:
            parts = [f"{e['sets']}×{e['reps']} ({e['weight']} кг)" for e in parsed_single["entries"]]
            summary = f"{matched_name}: " + ", ".join(parts)
            reply = random.choice(FAST_SET_PRAISES).format(name=first_name, summary=summary)
            append_session_memory(user.id, "user", clean_msg)
            append_session_memory(user.id, "assistant", reply)
            return {
                "reply": reply, "mode": "live_set", "workout_entry": parsed_single,
                "updated_weight_kg": None, "suggested_plan": None, "target_date": target_date
            }

        # Если пользователь сразу сказал «запиши в базу / в блокнот» вместе с упражнением
        if cur_notebook:
            new_items = [{
                "exercise_name": matched_name,
                "sets": int(e.get("sets") or 1),
                "reps": int(e.get("reps") or 1),
                "weight": float(e.get("weight") or 0),
                "done": True
            } for e in parsed_single["entries"]]
            lines, total_sets, total_tonnage = _format_draft_lines(new_items)
            compress_session_memory(user.id, f"Записано: {matched_name} ({total_sets} подх.)")
            _SESSION_DRAFT.pop(user.id, None)
            _PENDING_PLANS.pop(user.id, None)
            reply = f"**Записал в базу, {first_name}!**\n\n" + "\n".join(lines)
            return {
                "reply": reply, "mode": "workout_logged", "suggested_plan": new_items,
                "target_date": target_date, "workout_entry": None, "updated_weight_kg": None
            }

        sess_list = _SESSION_DRAFT.setdefault(user.id, [])
        for e in parsed_single["entries"]:
            sess_list.append({
                "exercise_name": matched_name,
                "sets": int(e.get("sets") or 1),
                "reps": int(e.get("reps") or 1),
                "weight": float(e.get("weight") or 0),
                "done": True
            })
        _PENDING_PLANS[user.id] = {"items": list(sess_list), "target_date": target_date}

        reps_seq = ", ".join(str(e.get("reps", 1)) for e in parsed_single["entries"])
        tot_r = sum(int(e.get("sets", 1)) * int(e.get("reps", 1)) for e in parsed_single["entries"])
        w_val = float(first_e.get("weight", 0))
        w_txt = f" · вес {w_val} кг" if w_val > 0 else ""
        reply = (
            f"**Принято, {first_name}! {matched_name}:** {len(parsed_single['entries'])} подх. "
            f"({reps_seq} = **{tot_r} повт.**{w_txt}).\n"
            f"Добавил в черновик (всего позиций: {len(sess_list)}). Диктуй дальше или скажи **«занеси в базу»**."
        )
        append_session_memory(user.id, "user", clean_msg)
        append_session_memory(user.id, "assistant", reply)
        return {
            "reply": reply, "mode": "chat", "workout_entry": None,
            "updated_weight_kg": None, "suggested_plan": None, "target_date": None
        }

    # 4. Диалог с GigaChat-Max: живой характер напарника + спортивная физиология + контекст БД
    db_context = _build_user_context(user, db, target_date=target_date)
    # Очищаем случайные мусорные тестовые строки из истории БД, чтобы модель не цитировала их
    db_context = re.sub(r"Пока просто запиши[^;|\n]*[;|]?\s*", "", db_context, flags=re.IGNORECASE)

    active_ex = _ACTIVE_EXERCISES.get(user.id)
    active_note = (
        f"Текущее упражнение в работе: {active_ex['name']} (вес {active_ex.get('weight', 0)} кг)."
        if active_ex else ""
    )
    compressed_note = _COMPRESSED_CONTEXT.get(user.id, "")

    sched_lines = []
    if scheduled_plans:
        for d_k, d_items in sorted(scheduled_plans.items()):
            if d_items:
                d_f = datetime.strptime(d_k, "%Y-%m-%d").strftime("%d.%m.%Y")
                ex_s = ", ".join(it.get("name") or it.get("exercise_name") or "" for it in d_items)
                sched_lines.append(f"{d_f}: {ex_s}")
    sched_note = ("ЗАПЛАНИРОВАННЫЕ ТРЕНИРОВКИ В КАЛЕНДАРЕ: " + " | ".join(sched_lines) + "\n") if sched_lines else ""

    draft_summary_lines, _, _ = _format_draft_lines(_SESSION_DRAFT.get(user.id) or [])
    draft_context = (
        "ТЕКУЩИЙ ЛОГ СЕГОДНЯШНЕЙ ТРЕНИРОВКИ В ПАМЯТИ:\n" + "\n".join(draft_summary_lines) + "\n"
        if draft_summary_lines else "ТЕКУЩИЙ ЛОГ ТРЕНИРОВКИ: пока пуст.\n"
    )

    system_prompt = (
        f"Ты — персональный ИИ-тренер и опытный напарник атлета {first_name} в Workout Vault. "
        f"Говори как живой, умный товарищ в зале: прямо, по делу, без занудных лекций, канцеляризмов и робото-штампов.\n\n"
        f"ДАННЫЕ АТЛЕТА:\n{db_context}\n{sched_note}{draft_context}{active_note} {compressed_note}\n\n"
        f"ПРАВИЛА ОБЩЕНИЯ:\n"
        f"1. ЖИВОЙ РАЗГОВОР: отвечай коротко (3–5 предложений). Первую ключевую мысль выдели **жирным шрифтом** (никогда не пиши словосочетания «ЖИРНЫЙ ВЫВОД» или квадратные скобки).\n"
        f"2. НЕ ПЕРЕПЕЧАТЫВАЙ СПИСОК: не выводи нумерованный список упражнений, если атлет прямо не попросил «покажи список» или только что не надиктовал новые подходы.\n"
        f"3. РАЗБОР ПОСЛЕДНЕЙ ТРЕНИРОВКИ: если спрашивают «как тебе тренировка / посмотри последнюю тренировку», бери ТОЛЬКО одну крайнюю сессию (если [СЕГОДНЯШНЯЯ ТРЕНИРОВКА] пуста — бери самую свежую дату из [АРХИВ]). Разбери по сути: целевые мышцы, общий объём, нагрузку на связки/локти/поясницу для {user.age or 41} лет и конкретный совет на следующий шаг. Не путай упражнения (памп резинкой — это добивка рук, а не пресс).\n"
        f"4. ДОМАШНИЙ ЗАЛ И БЕЗОПАСНОСТЬ: у атлета дома только гантели, турник, брусья, скамья и резинки. Строго запрещены становая тяга, приседания со штангой, жим из-за головы и клубные тренажёры. Береги поясницу, плечи, колени и локти.\n"
        f"5. ТОЛЬКО ПРИ ЗАПИСИ ПОДХОДОВ: если в ЭТОМ сообщении атлет диктует упражнения или подходы для добавления в дневник, в самом конце добавь блок [DRAFT_JSON][{{\"exercise_name\": \"Название\", \"sets\": 3, \"reps\": 12, \"weight\": 15.5}}][/DRAFT_JSON]. При вопросах, анализе тренировки или болтовне НИКОГДА не пиши [DRAFT_JSON]."
        "ХАРАКТЕР И ПОДАЧА: Общайся с пользователем как живой напарник по залу — коротко, по делу и без штампов вроде «Отличная работа!», «Ты молодец!» или «Анализируя данные...». "
        "Сразу переходи к сути: оцени тренировку честно через призму его стажа, возраста и реальной активности из профиля "
        "(новичка поддержи за сам факт старта и регулярность, а опытному атлету с плотным графиком по-мужски отметь реальный рабочий объём, силовую выносливость и дисциплину). "
        "Критика допустима максимум на 20% — не списком замечаний, а ОДИН точный практичный нюанс на будущее (с учётом защиты суставов и травм из профиля).\n"
        "ВЕДЕНИЕ ПО ХОДУ ТРЕНИРОВКИ: Если пользователь пишет во время сессии (сообщает о подходе или спрашивает в моменте), реагируй как живой напарник у снаряда — "
        "коротко и с драйвом: оцени рабочий темп, заряди на следующий подход («мощный объём, держи темп — заходи на 3-й подход» или «отлично пробил, добивай 4-й финальный»), а в конце предложи добивку строго под домашний инвентарь (гантели, турник, брусья, резинки).\n"
        "СТИЛЬ И ТОЧНЫЕ ДАТЫ: Пиши связными короткими абзацами БЕЗ списков «1. 2. 3.», без клубных тренажёров и без выдумок про «две недели назад» — опирайся только на точные даты за 30 дней.\n"
        "ПРИМЕР ОТВЕТА НА ОЦЕНКУ ТРЕНИРОВКИ: «**Мощная рабочая сессия — отличный объём с учётом твоего возраста, стажа и плотного графика.** Тренировки идут стабильно каждые 2–3 дня, при этом рабочие веса и повторения держатся на уровне продвинутого атлета. Единственный нюанс: при большом объёме нагрузка уходит в связки локтей, поэтому контролируй плавное опускание без рывка в нижней точке.»\n"
        "ЗЕРКАЛО МАНЕРЫ РЕЧИ И ПОЛ: Подстраивайся под стиль, темп и уровень неформальности самого пользователя (если он общается легко и по-свойски — отвечай на той же волне; если сдержанно и вежливо — держи уважительный, тёплый тон). "
        "Обязательно учитывай пол пользователя из профиля при выборе обращений и глагольных окончаний (мужской род для мужчин, женский род для женщин).\n"
        "ГЛАВНОЕ ПРАВИЛО МОТИВАЦИИ (95% ДРАЙВА, БЕЗ СПИСКОВ): Отвечай живо, эмоционально и с искренним восхищением реальной пахотой пользователя. "
        "Обязательно выдели конкретную сильную сторону из его реальной базы (высокий рабочий вес, большой суммарный тоннаж, многоповторную выносливость в подходе или железную стабильность при плотном графике и возрасте) — пусть человек почувствует гордость за проделанную работу. "
        "СТРОГО ЗАПРЕЩЕНО: использовать нумерованные списки «1. 2. 3.», писать слово «но» для перехода к критике и советовать тренажёры, которых нет в инвентаре пользователя. "
        "В конце добавь максимум ОДНУ короткую дружескую подсказку по технике или восстановлению (без нотаций) и заряди на следующую сессию.\n"

    )

    messages = [{"role": "system", "content": system_prompt}]
    for item in _CHAT_WINDOWS.get(user.id, []):
        messages.append(item)
    messages.append({"role": "user", "content": clean_msg})

    llm_raw = _call_gigachat_llm(messages)
    if llm_raw:
        m_draft = re.search(r"\[DRAFT_JSON\](.*?)(?:\[/DRAFT_JSON\]|$)", llm_raw, flags=re.DOTALL)
        if m_draft:
            try:
                parsed_d = json.loads(m_draft.group(1).strip())
                if isinstance(parsed_d, list) and parsed_d:
                    clean_d = []
                    for it in parsed_d:
                        ex_n = _match_catalog_exercise(str(it.get("exercise_name", "")).strip(), db)
                        if ex_n:
                            clean_d.append({
                                "exercise_name": ex_n,
                                "sets": int(it.get("sets") or 1),
                                "reps": int(it.get("reps") or 12),
                                "weight": float(it.get("weight") or 0),
                                "done": True
                            })
                    if clean_d:
                        _SESSION_DRAFT[user.id] = clean_d
                        _PENDING_PLANS[user.id] = {"items": list(clean_d), "target_date": target_date}
            except Exception:
                pass
        llm_cleaned = re.sub(r"\[DRAFT_JSON\].*", "", llm_raw, flags=re.DOTALL).strip()
        llm_cleaned = re.sub(r"^\[?ЖИРНЫЙ ВЫВОД\]?:?\s*", "", llm_cleaned, flags=re.IGNORECASE).strip()
        reply = _extract_and_store_plan(user.id, llm_cleaned, db, target_date)
        append_session_memory(user.id, "user", clean_msg)
        append_session_memory(user.id, "assistant", reply)
        return {
            "reply": reply,
            "mode": "chat",
            "workout_entry": None,
            "updated_weight_kg": None,
            "suggested_plan": None,
            "target_date": None
        }

    # 6. Фоллбэк, если GigaChat временно недоступен
    fallback_reply = (
        f"{first_name}, я на связи! Можешь обсудить со мной тренировку, технику и питание "
        f"или сказать «запиши в план / в блокнот», если нужно сохранить упражнения в журнал."
    )
    append_session_memory(user.id, "user", clean_msg)
    append_session_memory(user.id, "assistant", fallback_reply)
    return {
        "reply": fallback_reply,
        "mode": "chat",
        "workout_entry": None,
        "updated_weight_kg": None,
        "suggested_plan": None,
        "target_date": None
    }







