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

// Авто-словарь всех подписей интерфейса (RU -> EN / DE / ES)
const WV_PHRASE_DICT = {
    "Главная цель": { en: "Primary Goal", de: "Hauptziel", es: "Objetivo Principal" },
    "Средний расход": { en: "Daily Burn", de: "Tagesverbrauch", es: "Gasto Diario" },
    "Ритм недели": { en: "Weekly Rhythm", de: "Wochenrhythmus", es: "Ritmo Semanal" },
    "Тренировок за 7 дней": { en: "Workouts in 7 days", de: "Einheiten in 7 Tagen", es: "Entrenos en 7 días" },
    "Зелёный коридор": { en: "Green Corridor", de: "Grüner Korridor", es: "Corredor Verde" },
    "Энергия и Питание": { en: "Energy & Nutrition", de: "Energie & Ernährung", es: "Energía y Nutrición" },
    "Настрой наставника": { en: "Daily Mindset", de: "Tagesfokus", es: "Mentalidad del Día" },
    "Цитата и настрой дня": { en: "Quote & Daily Mindset", de: "Zitat & Tagesfokus", es: "Cita y Mentalidad" },
    "Плавный качественный набор массы": { en: "Lean Muscle Gain", de: "Qualitativer Muskelaufbau", es: "Ganancia Muscular Limpia" },
    "Плавный набор массы": { en: "Lean Muscle Gain", de: "Qualitativer Muskelaufbau", es: "Ganancia Muscular Limpia" },
    "Анкета и настройки Workout Vault": { en: "Workout Vault Profile & Settings", de: "Workout Vault Profil & Einstellungen", es: "Perfil y Ajustes Workout Vault" },
    "Имя": { en: "First Name", de: "Vorname", es: "Nombre" },
    "Фамилия": { en: "Last Name", de: "Nachname", es: "Apellido" },
    "Текущий вес (кг)": { en: "Current Weight (kg)", de: "Aktuelles Gewicht (kg)", es: "Peso Actual (kg)" },
    "Целевой вес (кг)": { en: "Target Weight (kg)", de: "Zielgewicht (kg)", es: "Peso Objetivo (kg)" },
    "Возраст": { en: "Age", de: "Alter", es: "Edad" },
    "Рост (см)": { en: "Height (cm)", de: "Größe (cm)", es: "Altura (cm)" },
    "Уровень активности (работа и тренировки)": { en: "Activity Level (work & workouts)", de: "Aktivitätslevel (Arbeit & Training)", es: "Nivel de Actividad" },
    "Язык интерфейса": { en: "Interface Language", de: "Sprache", es: "Idioma" },
    "Аватар профиля": { en: "Profile Avatar", de: "Profilbild", es: "Avatar" },
    "📷 Загрузить фото": { en: "📷 Upload Photo", de: "📷 Foto hochladen", es: "📷 Subir Foto" },
    "ИИ-ТРЕНЕРСКАЯ": { en: "AI COACH ROOM", de: "KI-COACH RAUM", es: "SALA ENTRENADOR IA" },
    "ТАЙМЕР ОТДЫХА": { en: "REST TIMER", de: "PAUSENTIMER", es: "TEMPORIZADOR" },
    "ПЛАН ТРЕНИРОВКИ": { en: "WORKOUT PLAN", de: "TRAININGSPLAN", es: "PLAN DE ENTRENO" },
    "БАЗА УПРАЖНЕНИЙ": { en: "EXERCISE VAULT", de: "ÜBUNGSDATENBANK", es: "BASE DE EJERCICIOS" },
    "ЗАПИСЬ ПОДХОДА": { en: "QUICK LOG", de: "SCHNELL-LOG", es: "REGISTRO RÁPIDO" },
    "Календарь тренировок": { en: "Workout Calendar", de: "Trainingskalender", es: "Calendario de Entrenos" },
    "Путь к цели": { en: "Path to Goal", de: "Weg zum Ziel", es: "Camino al Objetivo" },
    "Ключевые движения": { en: "Key Lifts", de: "Schlüsselübungen", es: "Movimientos Clave" },
    "Общий тоннаж и база": { en: "Total Tonnage & Stats", de: "Gesamttonnage & Basis", es: "Tonelaje Total" }
};

function t(key) {
    const lang = localStorage.getItem("wv_lang") || "ru";
    return (WV_TRANSLATIONS[lang] && WV_TRANSLATIONS[lang][key]) || WV_TRANSLATIONS.ru[key] || key;
}

function _translateDomPhrases(code) {
    const selectors = "label, h2, .stat-label, .stat-sub, .stat-val, button, span, div";
    document.querySelectorAll(selectors).forEach(el => {
        if (el.closest("#wvClubCardScene") || el.tagName === "H1" || el.children.length > 0) return;
        const currentText = (el.textContent || "").trim();
        if (!currentText) return;

        if (!el.dataset.wvOrigRu) {
            if (WV_PHRASE_DICT[currentText]) {
                el.dataset.wvOrigRu = currentText;
            } else {
                return;
            }
        }
        const origRu = el.dataset.wvOrigRu;
        if (code === "ru") {
            el.textContent = origRu;
        } else if (WV_PHRASE_DICT[origRu] && WV_PHRASE_DICT[origRu][code]) {
            el.textContent = WV_PHRASE_DICT[origRu][code];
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
