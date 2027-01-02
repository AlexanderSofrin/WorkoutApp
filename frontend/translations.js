const WV_TRANSLATIONS = {
    ru: {
        nav_home: "Главная",
        nav_workout: "Тренировка",
        nav_analytics: "Аналитика",
        auth_tab_login: "Вход",
        auth_tab_register: "Регистрация",
        auth_title_login: "Вход в личный кабинет",
        auth_sub_login: "Авторизация в системе Workout Vault",
        auth_title_reg: "Создание нового аккаунта",
        auth_sub_reg: "Зарегистрируйся за 5 секунд и заполни стартовую анкету",
        auth_btn_login: "Войти в систему",
        auth_btn_reg: "Создать аккаунт и перейти к анкете",
        auth_demo_btn: "🚀 Быстрый демо-вход (для проверки без регистрации)",
        coach_placeholder: "Спроси тренера или надиктуй...",
        btn_save_plan: "ЗАПИСАТЬ ВСЮ ТРЕНИРОВКУ В БД",
        btn_save_set: "СОХРАНИТЬ ПОДХОД В БД",
        prof_save: "Сохранить анкету",
        prof_logout: "Выйти"
    },
    en: {
        nav_home: "Home",
        nav_workout: "Workout",
        nav_analytics: "Analytics",
        auth_tab_login: "Sign In",
        auth_tab_register: "Register",
        auth_title_login: "Sign in to your account",
        auth_sub_login: "Workout Vault Authorization",
        auth_title_reg: "Create a new account",
        auth_sub_reg: "Sign up in 5 seconds and complete your athlete profile",
        auth_btn_login: "Sign In",
        auth_btn_reg: "Create account & continue",
        auth_demo_btn: "🚀 Quick Demo Login (no registration required)",
        coach_placeholder: "Ask your coach or dictate a set...",
        btn_save_plan: "SAVE ENTIRE WORKOUT TO DB",
        btn_save_set: "SAVE SET TO DB",
        prof_save: "Save Profile",
        prof_logout: "Log Out"
    },
    de: {
        nav_home: "Start",
        nav_workout: "Training",
        nav_analytics: "Analyse",
        auth_tab_login: "Anmelden",
        auth_tab_register: "Registrieren",
        auth_title_login: "Anmeldung im Konto",
        auth_sub_login: "Workout Vault Autorisierung",
        auth_title_reg: "Neues Konto erstellen",
        auth_sub_reg: "In 5 Sekunden registrieren und Profil ausfüllen",
        auth_btn_login: "Anmelden",
        auth_btn_reg: "Konto erstellen & weiter",
        auth_demo_btn: "🚀 Schneller Demo-Zugang (ohne Registrierung)",
        coach_placeholder: "Coach fragen oder Satz diktieren...",
        btn_save_plan: "GESAMTES TRAINING SPEICHERN",
        btn_save_set: "SATZ IN DB SPEICHERN",
        prof_save: "Profil speichern",
        prof_logout: "Abmelden"
    },
    es: {
        nav_home: "Inicio",
        nav_workout: "Entreno",
        nav_analytics: "Analítica",
        auth_tab_login: "Entrar",
        auth_tab_register: "Registro",
        auth_title_login: "Acceso a tu cuenta",
        auth_sub_login: "Autorización en Workout Vault",
        auth_title_reg: "Crear cuenta nueva",
        auth_sub_reg: "Regístrate en 5 segundos y completa tu perfil",
        auth_btn_login: "Entrar",
        auth_btn_reg: "Crear cuenta y seguir",
        auth_demo_btn: "🚀 Acceso Demo Rápido (sin registro)",
        coach_placeholder: "Pregunta al coach o dicta una serie...",
        btn_save_plan: "GUARDAR ENTRENO COMPLETO",
        btn_save_set: "GUARDAR SERIE EN BD",
        prof_save: "Guardar Perfil",
        prof_logout: "Salir"
    }
};

const WV_PHRASE_DICT = {
    "↻ Штрих-код": { en: "↻ Barcode", de: "↻ Barcode", es: "↻ Código" },
    "↻ Назад": { en: "↻ Back", de: "↻ Zurück", es: "↻ Atrás" },
    "Поднеси экран к сканеру турникета фитнес-клуба": {
        en: "Hold screen up to the gym turnstile scanner",
        de: "Bildschirm an den Studio-Scanner halten",
        es: "Acerca la pantalla al escáner del gimnasio"
    },
    "Главная цель": { en: "Primary Goal", de: "Hauptziel", es: "Objetivo Principal" },
    "Средний расход": { en: "Daily Burn", de: "Tagesverbrauch", es: "Gasto Diario" },
    "Ритм недели": { en: "Weekly Rhythm", de: "Wochenrhythmus", es: "Ritmo Semanal" },
    "Тренировок за 7 дней": { en: "Workouts in 7 days", de: "Einheiten in 7 Tagen", es: "Entrenos en 7 días" },
    "Зелёный коридор": { en: "Green Corridor", de: "Grüner Korridor", es: "Corredor Verde" },
    "Плавный качественный набор массы": { en: "Lean Muscle Gain", de: "Qualitativer Muskelaufbau", es: "Ganancia Muscular Limpia" },
    "Плавный набор массы": { en: "Lean Muscle Gain", de: "Qualitativer Muskelaufbau", es: "Ganancia Muscular Limpia" },
    "Уверенный набор массы": { en: "Steady Muscle Gain", de: "Solider Muskelaufbau", es: "Ganancia Muscular Constante" },
    "Бережное похудение": { en: "Gentle Fat Loss", de: "Sanfte Fettverbrennung", es: "Pérdida de Grasa Suave" },
    "Мягкая сушка": { en: "Mild Cut", de: "Milde Diät", es: "Definición Suave" },
    "Удержание формы": { en: "Maintenance", de: "Formerhalt", es: "Mantenimiento" },

    "Энергия и Питание": { en: "Energy & Nutrition", de: "Energie & Ernährung", es: "Energía y Nutrición" },
    "Б / Ж / У (ориентир)": { en: "P / F / C (target)", de: "E / F / KH (Ziel)", es: "P / G / C (meta)" },
    "Вода / Соль": { en: "Water / Salt", de: "Wasser / Salz", es: "Agua / Sal" },
    "Меню (готовый вес)": { en: "Daily Menu (cooked weight)", de: "Menü (fertiges Gewicht)", es: "Menú (peso cocido)" },
    "Вариант 1": { en: "Option 1", de: "Variante 1", es: "Opción 1" },
    "Вариант 2": { en: "Option 2", de: "Variante 2", es: "Opción 2" },
    "Завтрак": { en: "Breakfast", de: "Frühstück", es: "Desayuno" },
    "Обед": { en: "Lunch", de: "Mittagessen", es: "Almuerzo" },
    "Полдник": { en: "Snack", de: "Snack", es: "Merienda" },
    "Ужин": { en: "Dinner", de: "Abendessen", es: "Cena" },
    "На ночь (сон и ЦНС)": { en: "Before Bed (Sleep & CNS)", de: "Vor dem Schlaf (ZNS)", es: "Antes de Dormir (SNC)" },
    "График 2/2: в рабочие смены делай упор на сложные углеводы в дневной приём пищи, а вечерний приём после смены оставляй лёгким (белок + овощи) для глубокого сна.": {
        en: "2/2 Shift Schedule: focus on complex carbs during your daytime shift meal, and keep your post-shift evening meal light (protein + veggies) for deep sleep.",
        de: "2/2 Schichtplan: Setze tagsüber auf komplexe Kohlenhydrate und halte die Abendmahlzeit nach der Schicht leicht (Protein + Gemüse) für tiefen Schlaf.",
        es: "Turno 2/2: prioriza carbohidratos complejos en la comida diurna y mantén la cena ligera (proteína + verduras) para un sueño profundo."
    },

    "Цитата и настрой дня": { en: "Quote & Daily Mindset", de: "Zitat & Tagesfokus", es: "Cita y Mentalidad" },
    "Настрой наставника": { en: "Daily Mindset", de: "Tagesfokus", es: "Mentalidad del Día" },
    "Микрошаг дня": { en: "Micro-step of the day", de: "Tagesschritt", es: "Micro-paso del día" },
    "Тактическая разгрузка и свежий старт": { en: "Tactical Deload & Fresh Start", de: "Taktische Entlastung & Neustart", es: "Descarga Táctica y Nuevo Inicio" },
    "Созидательный ритм и гармония": { en: "Steady Rhythm & Harmony", de: "Gleichmäßiger Rhythmus", es: "Ritmo Constante y Armonía" },
    "Фокус дня: дисциплина без суеты, контроль техники и плавный рост твоей формы.": {
        en: "Focus of the day: calm discipline, clean technique, and steady progress.",
        de: "Tagesfokus: ruhige Disziplin, saubere Technik und stetiger Fortschritt.",
        es: "Enfoque del día: disciplina tranquila, técnica limpia y progreso constante."
    },
    "Анкета и настройки Workout Vault": { en: "Workout Vault Profile & Settings", de: "Workout Vault Profil & Einstellungen", es: "Perfil y Ajustes Workout Vault" },
    "Имя": { en: "First Name", de: "Vorname", es: "Nombre" },
    "Фамилия": { en: "Last Name", de: "Nachname", es: "Apellido" },
    "Необязательно": { en: "Optional", de: "Optional", es: "Opcional" },
    "Показывать фамилию на клубной карте": { en: "Show last name on Club Pass", de: "Nachname auf Club Pass zeigen", es: "Mostrar apellido en Club Pass" },
    "Текущий вес (кг)": { en: "Current Weight (kg)", de: "Aktuelles Gewicht (kg)", es: "Peso Actual (kg)" },
    "Целевой вес (кг)": { en: "Target Weight (kg)", de: "Zielgewicht (kg)", es: "Peso Objetivo (kg)" },
    "Возраст": { en: "Age", de: "Alter", es: "Edad" },
    "Рост (см)": { en: "Height (cm)", de: "Größe (cm)", es: "Altura (cm)" },
    "Уровень активности (работа и тренировки)": { en: "Activity Level (work & workouts)", de: "Aktivitätslevel (Arbeit & Training)", es: "Nivel de Actividad" },
    "Лёгкая активность (сидячая работа, 1–2 трен.)": { en: "Light activity (desk job, 1–2 workouts)", de: "Leichte Aktivität (Bürojob, 1–2 Einheiten)", es: "Actividad ligera (oficina, 1–2 entrenos)" },
    "Средняя активность (50/50 + 3–4 тренировки)": { en: "Moderate activity (50/50 + 3–4 workouts)", de: "Mittlere Aktivität (50/50 + 3–4 Einheiten)", es: "Actividad moderada (50/50 + 3–4 entrenos)" },
    "Высокая активность (работа на ногах + 4–5 трен.)": { en: "High activity (on feet + 4–5 workouts)", de: "Hohe Aktivität (stehend + 4–5 Einheiten)", es: "Actividad alta (de pie + 4–5 entrenos)" },
    "Спорт-режим / Хардгейнер (4000–6000 ккал)": { en: "Athlete / Hardgainer (4000–6000 kcal)", de: "Sport-Modus / Hardgainer (4000–6000 kcal)", es: "Modo Atleta / Hardgainer (4000–6000 kcal)" },
    "Язык интерфейса": { en: "Interface Language", de: "Sprache", es: "Idioma" },
    "Аватар профиля": { en: "Profile Avatar", de: "Profilbild", es: "Avatar" },
    "📷 Загрузить фото": { en: "📷 Upload Photo", de: "📷 Foto hochladen", es: "📷 Subir Foto" },

    "ИИ-ТРЕНЕРСКАЯ": { en: "AI COACH ROOM", de: "KI-COACH RAUM", es: "SALA ENTRENADOR IA" },
    "ТАЙМЕР ОТДЫХА": { en: "REST TIMER", de: "PAUSENTIMER", es: "TEMPORIZADOR" },
    "Секундом.": { en: "Stopwatch", de: "Stoppuhr", es: "Cronómetro" },
    "▶ СТАРТ": { en: "▶ START", de: "▶ START", es: "▶ INICIAR" },
    "⏸ СТОП": { en: "⏸ STOP", de: "⏸ STOPP", es: "⏸ PARAR" },
    "↺ СБРОС": { en: "↺ RESET", de: "↺ RESET", es: "↺ REINICIAR" },

    "ПЛАН ТРЕНИРОВКИ": { en: "WORKOUT PLAN", de: "TRAININGSPLAN", es: "PLAN DE ENTRENO" },
    "БАЗА УПРАЖНЕНИЙ": { en: "EXERCISE VAULT", de: "ÜBUNGSDATENBANK", es: "BASE DE EJERCICIOS" },
    "ЗАПИСЬ ПОДХОДА": { en: "QUICK LOG", de: "SCHNELL-LOG", es: "REGISTRO RÁPIDO" },
    "Очистить план": { en: "Clear plan", de: "Plan leeren", es: "Limpiar plan" },
    "Прогноз расхода за тренировку:": { en: "Estimated workout burn:", de: "Geschätzter Verbrauch:", es: "Gasto estimado del entreno:" },
    "Упражнение": { en: "Exercise", de: "Übung", es: "Ejercicio" },
    "Подходы": { en: "Sets", de: "Sätze", es: "Series" },
    "Повторы": { en: "Reps", de: "Wdh.", es: "Reps" },
    "Вес (кг)": { en: "Weight (kg)", de: "Gewicht (kg)", es: "Peso (kg)" },
    "Календарь тренировок": { en: "Workout Calendar", de: "Trainingskalender", es: "Calendario de Entrenos" },
    "Путь к цели": { en: "Path to Goal", de: "Weg zum Ziel", es: "Camino al Objetivo" },
    "Терминал веса ↗": { en: "Weight Terminal ↗", de: "Gewichts-Terminal ↗", es: "Terminal de Peso ↗" },
    "Ключевые движения": { en: "Key Lifts", de: "Schlüsselübungen", es: "Movimientos Clave" },
    "Общий тоннаж и база": { en: "Total Tonnage & Stats", de: "Gesamttonnage & Basis", es: "Tonelaje Total" },
        "Накопленный объём за всё время": { en: "All-time accumulated volume", de: "Gesamtvolumen über alle Zeit", es: "Volumen acumulado total" },
    "Тренировок": { en: "Workouts", de: "Einheiten", es: "Entrenos" },
    "Тоннаж": { en: "Tonnage", de: "Tonnage", es: "Tonelaje" },
    "Повторений": { en: "Reps", de: "Wdh.", es: "Repeticiones" },
    "Тренировок в месяце:": { en: "Workouts this month:", de: "Einheiten im Monat:", es: "Entrenos este mes:" },
    "ПН": { en: "MO", de: "MO", es: "LU" },
    "ВТ": { en: "TU", de: "DI", es: "MA" },
    "СР": { en: "WE", de: "MI", es: "MI" },
    "ЧТ": { en: "TH", de: "DO", es: "JU" },
    "ПТ": { en: "FR", de: "FR", es: "VI" },
    "СБ": { en: "SA", de: "SA", es: "SÁ" },
    "ВС": { en: "SU", de: "SO", es: "DO" },

    "ТРАЕКТОРИЯ ТЕЛА": { en: "BODY TRAJECTORY", de: "KÖRPERVERLAUF", es: "TRAYECTORIA CORPORAL" },
    "📈 Терминал веса ↗": { en: "📈 Weight Terminal ↗", de: "📈 Gewichts-Terminal ↗", es: "📈 Terminal de Peso ↗" },
    "ПРОГРЕСС СИЛЫ • ТОП-3 ИЗ БАЗЫ": { en: "STRENGTH PROGRESS • TOP-3", de: "KRAFTFORTSCHRITT • TOP-3", es: "PROGRESO DE FUERZA • TOP-3" },
    "День отдыха": { en: "Rest Day", de: "Ruhetag", es: "Día de Descanso" },
    "＋ Добавить": { en: "＋ Add", de: "＋ Hinzufügen", es: "＋ Añadir" },
    "+ Добавить": { en: "+ Add", de: "+ Hinzufügen", es: "+ Añadir" },
    "✏️ Редактировать": { en: "✏️ Edit", de: "✏️ Bearbeiten", es: "✏️ Editar" },
    "В этот день силовых записей нет — организм восстанавливал мышцы, связки и ЦНС (протокол Zero-Shame).": {
        en: "No strength records on this day — your body recovered muscles, tendons, and CNS (Zero-Shame protocol).",
        de: "Keine Krafteinträge an diesem Tag — der Körper regenerierte Muskeln, Sehnen und ZNS (Zero-Shame-Protokoll).",
        es: "Sin registros de fuerza este día — tu cuerpo recuperó músculos, tendones y SNC (protocolo Zero-Shame)."
    },
    "Нажми на любой день в календаре, чтобы посмотреть тренировку или статус отдыха.": {
        en: "Tap any day in the calendar to view workout details or rest status.",
        de: "Tippe auf einen beliebigen Tag im Kalender, um Details oder Ruhestatus zu sehen.",
        es: "Toca cualquier día del calendario para ver el entrenamiento o estado de descanso."
    },
}
function t(key) {
    const lang = localStorage.getItem("wv_lang") || "ru";
    return (WV_TRANSLATIONS[lang] && WV_TRANSLATIONS[lang][key]) || WV_TRANSLATIONS.ru[key] || key;
}

function _translateDynamicPattern(rawText, code) {
    if (code === "ru") return rawText;
    const tMap = {
        en: { goal: "Goal", day: "day", rate: "Rate", wk: "wk", now: "Now", shift: "Shift", rest: "Rest", kcal: "kcal", kg: "kg", ml: "ml", salt: "Salt" },
        de: { goal: "Ziel", day: "Tag", rate: "Tempo", wk: "Wo.", now: "Aktuell", shift: "Schicht", rest: "Frei", kcal: "kcal", kg: "kg", ml: "ml", salt: "Salz" },
        es: { goal: "Meta", day: "día", rate: "Ritmo", wk: "sem", now: "Ahora", shift: "Turno", rest: "Descanso", kcal: "kcal", kg: "kg", ml: "ml", salt: "Sal" }
    }[code];
    if (!tMap) return null;

    let res = rawText;
    res = res.replace(/^Цель:\s*([\d.,]+)\s*ккал\/день$/i, `${tMap.goal}: $1 ${tMap.kcal}/${tMap.day}`);
    res = res.replace(/^Цель:\s*([\d.,]+)\s*кг$/i, `${tMap.goal}: $1 ${tMap.kg}`);
    res = res.replace(/^Темп:\s*([+-]?[\d.,]+)\s*кг\/нед$/i, `${tMap.rate}: $1 ${tMap.kg}/${tMap.wk}`);
    res = res.replace(/^Сейчас:\s*([\d.,]+)\s*кг$/i, `${tMap.now}: $1 ${tMap.kg}`);
    res = res.replace(/^Смена:\s*(\d+)\s*•\s*Отдых:\s*(\d+)$/i, `${tMap.shift}: $1 • ${tMap.rest}: $2`);
    res = res.replace(/^Соль:\s*(~?[\d.,]+)\s*г\/день$/i, `${tMap.salt}: $1 g/${tMap.day}`);
    res = res.replace(/^([~]?\d+)\s*ккал$/i, `$1 ${tMap.kcal}`);
    res = res.replace(/^([\d.,]+\s*[–-]\s*[\d.,]+)\s*кг$/i, `$1 ${tMap.kg}`);
    res = res.replace(/^(\d+)\s*мл$/i, `$1 ${tMap.ml}`);
        // Шаблоны вкладки Аналитика и календаря
    res = res.replace(/^([\d.,]+)\s*кг$/i, `$1 ${tMap.kg}`);
    res = res.replace(/^Старт:\s*([\d.,]+)\s*кг\s*·\s*До цели:\s*([+-]?[\d.,]+)\s*кг$/i, (_, s, l) => {
        if (code === "en") return `Start: ${s} kg · To goal: ${l} kg`;
        if (code === "de") return `Start: ${s} kg · Bis Ziel: ${l} kg`;
        return `Inicio: ${s} kg · Meta: ${l} kg`;
    });
    res = res.replace(/^Макс\.\s*вес:\s*([\d.,]+)\s*кг$/i, (_, w) => {
        if (code === "en") return `Max weight: ${w} kg`;
        if (code === "de") return `Max. Gewicht: ${w} kg`;
        return `Peso máx.: ${w} kg`;
    });
    res = res.replace(/^Макс\.\s*объём:\s*(\d+)\s*повт\.$/i, (_, r) => {
        if (code === "en") return `Max volume: ${r} reps`;
        if (code === "de") return `Max. Volumen: ${r} Wdh.`;
        return `Volumen máx.: ${r} reps`;
    });
    res = res.replace(/^(\d+)\s*тр\.$/i, (_, c) => {
        if (code === "en") return `${c} sess.`;
        if (code === "de") return `${c} Einh.`;
        return `${c} ses.`;
    });
    res = res.replace(/^Тренировка за\s*(\d{2}\.\d{2}\.\d{4})$/i, (_, d) => {
        if (code === "en") return `Workout on ${d}`;
        if (code === "de") return `Training am ${d}`;
        return `Entreno del ${d}`;
    });
        res = res.replace(/^Расход:\s*(~?[\d.,]+)\s*ккал\s*\(ср\.\s*(~?[\d.,]+)\s*ккал\/трен\.\)$/i, (_, tot, avg) => {
        if (code === "en") return `Burn: ${tot} kcal (avg. ${avg} kcal/sess.)`;
        if (code === "de") return `Verbrauch: ${tot} kcal (Ø ${avg} kcal/Einh.)`;
        return `Gasto: ${tot} kcal (prom. ${avg} kcal/ses.)`;
    });
    const monthsMap = {
        "Январь": { en: "January", de: "Januar", es: "Enero" },
        "Февраль": { en: "February", de: "Februar", es: "Febrero" },
        "Март": { en: "March", de: "März", es: "Marzo" },
        "Апрель": { en: "April", de: "April", es: "Abril" },
        "Май": { en: "May", de: "Mai", es: "Mayo" },
        "Июнь": { en: "June", de: "Juni", es: "Junio" },
        "Июль": { en: "July", de: "Juli", es: "Julio" },
        "Август": { en: "August", de: "August", es: "Agosto" },
        "Сентябрь": { en: "September", de: "September", es: "Septiembre" },
        "Октябрь": { en: "October", de: "Oktober", es: "Octubre" },
        "Ноябрь": { en: "November", de: "November", es: "Noviembre" },
        "Декабрь": { en: "December", de: "Dezember", es: "Diciembre" }
    };
    res = res.replace(/^(Январь|Февраль|Март|Апрель|Май|Июнь|Июль|Август|Сентябрь|Октябрь|Ноябрь|Декабрь)\s+(\d{4})$/, (_, m, y) => {
        return `${monthsMap[m]?.[code] || m} ${y}`;
    });

    res = res.replace(/^Тоннаж:\s*([\d.,]+)\s*кг$/i, (_, ton) => {
        if (code === "en") return `Tonnage: ${ton} kg`;
        if (code === "de") return `Tonnage: ${ton} kg`;
        return `Tonelaje: ${ton} kg`;
    });


    // Перевод блюд меню и динамических советов
    const subDict = {
        en: [
            [/Овсянка на воде/g, "Oatmeal on water"],
            [/Овсянка/g, "Oatmeal"],
            [/Гречка или рисовая каша на воде/g, "Buckwheat or rice porridge on water"],
            [/Бурый или белый рис/g, "Brown or white rice"],
            [/Рис или гречка/g, "Rice or buckwheat"],
            [/гречка\/рис/g, "buckwheat/rice"],
            [/Макароны твёрдых сортов/g, "Durum wheat pasta"],
            [/Омлет из (\d+) целых яиц/g, "Omelet of $1 whole eggs"],
            [/(\d+) варёных яйца/g, "$1 boiled eggs"],
            [/(\d+) целых яйца/g, "$1 whole eggs"],
            [/куриная грудка/g, "chicken breast"],
            [/филе индейки/g, "turkey fillet"],
            [/Нежирная говядина или рыба/g, "Lean beef or fish"],
            [/Запечённая рыба или нежирная говядина/g, "Baked fish or lean beef"],
            [/Запечённая белая рыба или индейка/g, "Baked white fish or turkey"],
            [/Куриное филе или красная рыба/g, "Chicken fillet or salmon"],
            [/Куриное филе или рыба/g, "Chicken fillet or fish"],
            [/Творог/g, "Cottage cheese"],
            [/Греческий йогурт/g, "Greek yogurt"],
            [/Казеиновый протеин/g, "Casein protein"],
            [/сывороточный протеин/g, "whey protein"],
            [/Сывороточный протеин или кефир/g, "Whey protein or kefir"],
            [/на воде/g, "with water"],
            [/свежий салат/g, "fresh salad"],
            [/тушёные овощи/g, "steamed vegetables"],
            [/овощи/g, "vegetables"],
            [/банан и орехи/g, "banana and nuts"],
            [/с мёдом\/ягодами \+ банан/g, "with honey/berries + banana"],
            [/ягоды/g, "berries"],
            [/сухой крупы/g, "dry grain"],
            [/сухой/g, "dry"],
            [/сухого/g, "dry"],
            [/сухих/g, "dry"],
            [/готовой/g, "cooked"],
            [/готового/g, "cooked"],
            [/готовых/g, "cooked"],
            [/медленный белок для защиты мышц и спокойного сна/g, "slow-digesting protein for muscle protection and deep sleep"],
            [/медленный белок для ночного анаболизма и сна/g, "slow-digesting protein for overnight recovery and sleep"],
            [/(\d+)\s*г\b/g, "$1 g"],
            [/(\d+)\s*мл\b/g, "$1 ml"]
        ],
        de: [
            [/Овсянка/g, "Haferflocken"],
            [/Рис или гречка/g, "Reis oder Buchweizen"],
            [/куриная грудка/g, "Hähnchenbrust"],
            [/Творог/g, "Quark"],
            [/Нежирная говядина или рыба/g, "Mageres Rindfleisch oder Fisch"],
            [/свежий салат/g, "frischer Salat"],
            [/овощи/g, "Gemüse"],
            [/Казеиновый протеин/g, "Casein-Protein"],
            [/на воде/g, "mit Wasser"],
            [/медленный белок для защиты мышц и спокойного сна/g, "langsames Protein für Muskelschutz und tiefen Schlaf"],
            [/сухой/g, "trocken"],
            [/готовой/g, "gekocht"],
            [/(\d+)\s*г\b/g, "$1 g"]
        ],
        es: [
            [/Овсянка/g, "Avena"],
            [/Рис или гречка/g, "Arroz o trigo sarraceno"],
            [/куриная грудка/g, "pechuga de pollo"],
            [/Творог/g, "Requesón"],
            [/Нежирная говядина или рыба/g, "Ternera magra o pescado"],
            [/свежий салат/g, "ensalada fresca"],
            [/овощи/g, "verduras"],
            [/Казеиновый протеин/g, "Proteína caseína"],
            [/на воде/g, "con agua"],
            [/медленный белок для защиты мышц и спокойного сна/g, "proteína lenta para proteger el músculo y dormir bien"],
            [/сухой/g, "en seco"],
            [/готовой/g, "cocido"],
            [/(\d+)\s*г\b/g, "$1 g"]
        ]
    }[code];

    if (subDict) {
        subDict.forEach(([rx, rep]) => {
            res = res.replace(rx, rep);
        });
    }

    // Перевод динамических сообщений наставника и цитат
    if (/пауза в \d+ дн\./i.test(res)) {
        const mDays = res.match(/пауза в (\d+) дн\./i);
        const dNum = mDays ? mDays[1] : "2";
        if (code === "en") res = `A ${dNum}-day pause is not a setback, but a smart deload for your joints and CNS. Zero guilt — let's start a fresh cycle right in the Green Corridor.`;
        if (code === "de") res = `Eine Pause von ${dNum} Tagen ist kein Rückschritt, sondern eine kluge Entlastung für Gelenke und ZNS. Kein schlechtes Gewissen — starten wir frisch im Grünen Korridor.`;
        if (code === "es") res = `Una pausa de ${dNum} días no es un retroceso, sino una descarga inteligente para articulaciones y SNC. Cero culpa — volvamos al Corredor Verde.`;
    }
    if (/Начни сегодня с 60–70%/i.test(res)) {
        if (code === "en") res = "Start today with 60–70% of your usual volume so your muscles warm up smoothly.";
        if (code === "de") res = "Starte heute mit 60–70 % deines gewohnten Volumens, damit die Muskeln sanft reinkommen.";
        if (code === "es") res = "Empieza hoy con el 60–70% de tu volumen habitual para activar los músculos suavemente.";
    }
    if (/Тело достигает всего, во что верит разум/i.test(res)) {
        if (code === "en") res = "“The body achieves what the mind believes.” — Napoleon Hill";
        if (code === "de") res = "„Der Körper erreicht alles, woran der Geist glaubt.“ — Napoleon Hill";
        if (code === "es") res = "«El cuerpo logra lo que la mente cree». — Napoleon Hill";
    }

    return res !== rawText ? res : null;
}

function _translateDomPhrases(code) {
    const selectors = "label, h2, strong, b, .stat-label, .stat-sub, .stat-val, button, span, div, p, option";

    document.querySelectorAll(selectors).forEach(el => {
        if (el.tagName === "H1" || el.children.length > 0) return;
        const currentText = (el.textContent || "").trim();
        if (!currentText) return;

        if (!el.dataset.wvOrigRu) {
            if (WV_PHRASE_DICT[currentText] || _translateDynamicPattern(currentText, "en")) {
                el.dataset.wvOrigRu = currentText;
            } else {
                const ruKey = Object.keys(WV_PHRASE_DICT).find(k =>
                    Object.values(WV_PHRASE_DICT[k]).some(v => v.toLowerCase() === currentText.toLowerCase())
                );
                if (ruKey) {
                    el.dataset.wvOrigRu = ruKey;
                } else {
                    return;
                }
            }
        }
        if (code === "ru") {
            if (WV_PHRASE_DICT[currentText] || _translateDynamicPattern(currentText, "en")) {
                el.dataset.wvOrigRu = currentText;
            } else if (el.dataset.wvOrigRu) {
                el.textContent = el.dataset.wvOrigRu;
            } else {
                const ruKey = Object.keys(WV_PHRASE_DICT).find(k =>
                    Object.values(WV_PHRASE_DICT[k]).some(v => v.toLowerCase() === currentText.toLowerCase())
                );
                if (ruKey) {
                    el.dataset.wvOrigRu = ruKey;
                    el.textContent = ruKey;
                }
            }
            return;
        }

        const origRu = el.dataset.wvOrigRu;
        if (false) {
        } else if (WV_PHRASE_DICT[origRu] && WV_PHRASE_DICT[origRu][code]) {
            el.textContent = WV_PHRASE_DICT[origRu][code];
        } else {
            const dyn = _translateDynamicPattern(origRu, code);
            if (dyn) el.textContent = dyn;
        }
    });

    document.querySelectorAll("input[placeholder]").forEach(inp => {
        const ph = (inp.getAttribute("placeholder") || "").trim();
        if (!inp.dataset.wvOrigPh && WV_PHRASE_DICT[ph]) {
            inp.dataset.wvOrigPh = ph;
        }
        const origPh = inp.dataset.wvOrigPh;
        if (origPh) {
            inp.setAttribute("placeholder", code === "ru" ? origPh : (WV_PHRASE_DICT[origPh]?.[code] || origPh));
        }
    });
}

function applyAppTranslations(lang) {
    const code = WV_TRANSLATIONS[lang] ? lang : "ru";
    document.documentElement.lang = code;

    const map = {
        navHomeText: "nav_home",
        navWorkoutText: "nav_workout",
        navAnalyticsText: "nav_analytics",
        tabLoginModeBtn: "auth_tab_login",
        tabRegisterModeBtn: "auth_tab_register",
        authDemoBtn: "auth_demo_btn",
        btnSaveWholePlan: "btn_save_plan",
        btnSaveQuickSet: "btn_save_set",
        btnProfSave: "prof_save",
        btnProfLogout: "prof_logout"
    };

    Object.entries(map).forEach(([elId, key]) => {
        const el = document.getElementById(elId);
        if (el) el.textContent = t(key);
    });

    _translateDomPhrases(code);

    const coachInp = document.getElementById("aiCoachInput");
    if (coachInp) coachInp.placeholder = t("coach_placeholder");

    const loginSel = document.getElementById("loginLangSelect");
    if (loginSel) loginSel.value = code;
    const profSel = document.getElementById("profLangSelect");
    if (profSel) profSel.value = code;

    if (typeof _authMode !== "undefined" && typeof setAuthMode === "function") {
        setAuthMode(_authMode);
    }
}
