from typing import Optional
import re


_WEIGHT_BLOCK_RE = re.compile(
    r"\b(?:подход\w*|повтор\w*|раз\b|гантел\w*|штанг\w*|блин\w*|гир\w*|цел[ьиюе]\b|целев\w*|хочу\s+весить|хочу\s+набрать|хочу\s+похудеть)\b"
)
_TARGET_BLOCK_RE = re.compile(
    r"\b(?:подход\w*|повтор\w*|гантел\w*|штанг\w*|блин\w*|гир\w*)\b"
)


def parse_weight_update(text: str) -> Optional[float]:
    """Распознаёт обновление веса в любой живой речи ('55.5', '55,500', '55 500', '67.300')."""
    low = text.lower().strip()
    if _WEIGHT_BLOCK_RE.search(low):
        return None

    has_weight_intent = bool(re.search(
        r"\b(?:вес\w*|вешу|взвесил\w*|на\s+вес\w*|похудел\w*|поправил\w*|набрал\w*)\b",
        low
    ))
    if not has_weight_intent:
        return None

    normalized = re.sub(r"\b(\d{2,3})\s+(\d{1,3})\b(?!\s*(?:раз|повтор|подход|по))", r"\1.\2", low)

    nums = re.findall(r"\b(\d{2,3}(?:[.,]\d{1,3})?)\b", normalized)
    for raw_num in reversed(nums):
        val = round(float(raw_num.replace(",", ".")), 2)
        if 35.0 <= val <= 250.0:
            return val
    return None


def parse_target_weight_update(text: str) -> Optional[float]:
    """Распознаёт изменение целевого веса ('поставь цель 72', 'целевой вес 71.5', 'хочу весить 71 500')."""
    low = text.lower().strip()
    if _TARGET_BLOCK_RE.search(low):
        return None

    m_target = re.search(
        r"\b(?:цел[ьиюе]\b|целев\w*\s+вес\w*|хочу\s+весить|хочу\s+набрать\s+до|хочу\s+похудеть\s+до|ориентир\s+по\s+весу)\b[^0-9]{0,25}(\d{2,3}(?:[.,]\d{1,3}|\s+\d{1,3})?)",
        low
    )
    if not m_target:
        return None

    raw_num = re.sub(r"\s+", ".", m_target.group(1).strip()).replace(",", ".")
    val = round(float(raw_num), 2)
    if 35.0 <= val <= 250.0:
        return val
    return None






def _parse_single_line_item(line: str) -> Optional[dict]:
    """Разбирает одну строку упражнения из многострочного отчёта о тренировке."""
    clean = re.sub(r"^\s*(?:\d+[\.\)]\s*|[-•*]\s*)", "", line.strip())
    if len(clean) < 4:
        return None

    low = clean.lower()

    # Вес (в кг)
    weight = 0.0
    w_match = re.search(r"(\d+(?:[.,]\d+)?)\s*кг", low)
    if w_match:
        weight = float(w_match.group(1).replace(",", "."))

    # Подходы и повторения: '4 подхода 30 повторений', '3×16', '3 по 15', '2 подхода 24 повторения'
    sets = 0
    reps = 0

    m_full = re.search(
        r"(\d+)\s*подход[а-я]*\s*(?:по\s*)?(\d+)\s*(?:повтор[а-я]*|раз\b)?",
        low
    )
    if m_full:
        sets = int(m_full.group(1))
        reps = int(m_full.group(2))
    else:
        m_compact = re.search(r"(\d+)\s*(?:по|x|х|\*)\s*(\d+)", low)
        if m_compact:
            sets = int(m_compact.group(1))
            reps = int(m_compact.group(2))
        else:
            m_reps_only = re.search(r"(\d+)\s*(?:повтор[а-я]*|раз\b)", low)
            if m_reps_only:
                sets = 1
                reps = int(m_reps_only.group(1))

    if sets <= 0 or reps <= 0:
        return None

    # Очищаем название упражнения (всё до количества подходов или веса)
    name_part = re.split(
        r"[:;]|\b\d+\s*подход|\b\d+\s*(?:по|x|х|\*)\s*\d+|\b\d+\s*(?:повтор|раз\b)|\d+(?:[.,]\d+)?\s*кг",
        clean,
        maxsplit=1,
        flags=re.IGNORECASE
    )[0]
    exercise_name = name_part.strip(" ,.-—()").capitalize()
    if len(exercise_name) < 3:
        return None

    return {
        "exercise_name": exercise_name,
        "sets": sets,
        "reps": reps,
        "weight": weight,
        "done": True
    }


def parse_batch_workout_log(text: str) -> Optional[list]:
    """
    Пакетный парсер отчёта о тренировке.
    Работает как с многострочным списком, так и со сплошной строкой, где браузер склеил переносы строк.
    """
    # Если браузер склеил переносы строк в пробелы — восстанавливаем границы после 'повторений' или 'кг'
    normalized_text = re.sub(
        r"(\b\d+(?:[.,]\d+)?\s*кг|\b\d+\s*(?:повтор[а-я]*|раз\b))\s+(?=[А-ЯЁA-Zа-яёa-z]{3,})",
        r"\1\n",
        text.strip()
    )

    lines = [ln.strip() for ln in normalized_text.splitlines() if ln.strip()]
    parsed_items = []
    for ln in lines:
        item = _parse_single_line_item(ln)
        if item:
            parsed_items.append(item)

    if len(parsed_items) >= 2:
        return parsed_items
    if len(parsed_items) == 1 and len(lines) >= 2:
        return parsed_items
    return None



def parse_workout_command(text: str) -> Optional[dict]:
    """
    Разбирает реальную живую диктовку выполненных подходов (одна строка).
    Поддерживает серии вида: 'первый 14, второй 14, третий 16, четвёртый 18, пятый 12'.
    """
    clean = re.sub(r"\b(?:э-э+|ээ+|мм+|ну|короче|смотри|слушай|типа|как\s+бы)\b", " ", text.strip(), flags=re.IGNORECASE)
    clean = re.sub(r"\s+", " ", clean).strip()
    lower = clean.lower()

    if "\n" in clean or len(clean) > 320:
        return None

    planning_phrases = (
        "составь", "составим", "план", "давай сделаем",
        "давай так", "что делать", "посоветуй", "подбери", "какие упражнения", "?"
    )
    if any(p in lower for p in planning_phrases):
        return None

    has_sets_pattern = bool(re.search(r"\d+\s*(?:по|x|х|\*)\s*\d+", lower)) or bool(re.search(r":\s*\d+", lower))
    has_reps_num = bool(re.search(r"(?:на\s+\d+|\b\d+\s*(?:раз|повтор))", lower))
    triggers = ("запиши", "добавь", "сохрани", "сделал", "выполнил", "пожал", "присел", "подтянулся", "подтягивался", "подход")

    if not (has_sets_pattern or has_reps_num or any(re.search(rf"\b{t}\b", lower) for t in triggers)):
        return None

    weight = 0.0
    weight_match = re.search(
        r"(?:с\s+весом|вес|гантел[ьяией]*|блин[ома]*|штанг[аойу]*|гир[яейю]*)?\s*(\d+(?:[.,]\d+)?)\s*кг",
        lower
    )
    if weight_match:
        weight = float(weight_match.group(1).replace(",", "."))

    text_no_weight = re.sub(
        r"(?:с\s+весом|вес|гантел[ьяией]*|блин[ома]*|штанг[аойу]*|гир[яейю]*)?\s*\d+(?:[.,]\d+)?\s*кг",
        " ",
        clean,
        flags=re.IGNORECASE
    )

    word_nums = {
        "один": "1", "первый": "1", "первом": "1",
        "два": "2", "второй": "2", "втором": "2",
        "три": "3", "третий": "3", "третьем": "3",
        "четыре": "4", "четвёртый": "4", "четвертый": "4", "четвёртом": "4",
        "пять": "5", "пятый": "5", "пятом": "5",
        "шесть": "6", "шестой": "6", "шестом": "6"
    }
    normalized = text_no_weight.lower()
    for word, digit in word_nums.items():
        normalized = re.sub(rf"\b{word}\b", digit, normalized)

    name_part = re.sub(
        r"^(?:так\s+|давай\s+|делаем\s+|запиши\s+|добавь\s+|сохрани\s+|я\s+сегодня\s+|сегодня\s+|я\s+сделал\s+|сделал\s+|выполнил\s+|ещё\s+|еще\s+|сейчас\s+)+",
        "",
        clean,
        flags=re.IGNORECASE
    )
    name_part = re.sub(r"^[1-6]\s*(?:подход)?\s*(?:на\s+[а-яё]+\s*)?[,.-]?\s*", "", name_part, flags=re.IGNORECASE)
    name_part = re.split(
        r"[:;]|\b\d+\s*(?:подход|по|повтор|раз|x|х|\*)|\b(?:один|первый|первом|два|второй|втором|три|третий|третьем|четыре|четвёртый|четвертый|пять|пятый|шесть|шестой|с\s+весом|вес|на\s+\d+)\b|\d+(?:[.,]\d+)?\s*кг",
        name_part,
        maxsplit=1,
        flags=re.IGNORECASE
    )[0]
    exercise_name = name_part.strip(" ,.-—").capitalize()
    if len(exercise_name) < 3:
        return None

    entries = []

    multi_matches = re.findall(r"(\d+)\s*(?:подход[аов]*\s*)?(?:по|x|х|\*)\s*(\d+)", normalized)
    if multi_matches:
        for s_str, r_str in multi_matches:
            entries.append({"sets": int(s_str), "reps": int(r_str), "weight": weight})

    if not entries:
        ord_matches = re.findall(
            r"(?:^|[,.;]\s*|\bи\s+|\s)([1-9])\s*(?:подход[ае]?\s*)?(?:на\s+|[-—:]\s*)?(\d{1,3})(?=\s*(?:\d{1,3}\b|[,.;]|и\s+\d|повтор|раз|$))",
            normalized
        )
        if ord_matches:
            for _, r_str in ord_matches:
                entries.append({"sets": 1, "reps": int(r_str), "weight": weight})

    if not entries and ":" in normalized:
        after_colon = normalized.split(":", 1)[1]
        nums = [int(n) for n in re.findall(r"\b\d{1,3}\b", after_colon)]
        for r_val in nums:
            entries.append({"sets": 1, "reps": r_val, "weight": weight})

    if not entries:
        single_match = re.search(
            r"(?:на\s+)?(\d{1,3})\s*(?:повтор\w*|раз\b)|(?:сделал|пожал|присел|подтянулся|подтягивался|на)\s+(\d{1,3})\b",
            normalized
        )
        if single_match:
            r_val = int(single_match.group(1) or single_match.group(2))
            if 1 <= r_val <= 200:
                entries.append({"sets": 1, "reps": r_val, "weight": weight})

    if not entries:
        return None

    total_sets = sum(e["sets"] for e in entries)
    total_reps = sum(e["sets"] * e["reps"] for e in entries)
    total_tonnage = round(total_reps * weight, 1)

    return {
        "exercise_name": exercise_name,
        "entries": entries,
        "summary": {
            "total_sets": total_sets,
            "total_reps": total_reps,
            "weight_kg": weight,
            "tonnage_kg": total_tonnage
        }
    }

