let token = localStorage.getItem("wv_token") || "";
let currentMuscle = "";
let currentLocation = "";
let workoutPlan = JSON.parse(localStorage.getItem("wv_plan") || "[]");
let allExercisesCatalog = [];
let restInterval = null;
let restSecondsLeft = 0;

if (token) {
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => showDashboard());
    } else {
        showDashboard();
    }
}


function switchTab(tabName) {
    ["home", "workout", "analytics"].forEach(name => {
        document.getElementById("tab-" + name)?.classList.toggle("hidden", name !== tabName);
        document.getElementById("nav-" + name)?.classList.toggle("active", name === tabName);
    });
    localStorage.setItem("wv_active_tab", tabName);
    if (tabName === "analytics") loadAnalytics();
}

async function login() {
    const form = new URLSearchParams();
    form.append("username", document.getElementById("loginUser").value);
    form.append("password", document.getElementById("loginPass").value);
    const res = await fetch("/auth/login", { method: "POST", body: form });
    if (!res.ok) {
        const err = document.getElementById("loginError");
        err.textContent = "Неверный логин или пароль";
        err.classList.remove("hidden");
        return;
    }
    const data = await res.json();
    token = data.access_token;
    localStorage.setItem("wv_token", token);
    showDashboard();
}

let _authMode = "login";

function setAuthMode(mode) {
    _authMode = mode;
    const isReg = mode === "register";
    const lBtn = document.getElementById("tabLoginModeBtn");
    const rBtn = document.getElementById("tabRegisterModeBtn");
    if (lBtn && rBtn) {
        lBtn.style.background = !isReg ? "#1e293b" : "transparent";
        lBtn.style.color = !isReg ? "#f8fafc" : "#94a3b8";
        lBtn.style.border = !isReg ? "1px solid rgba(168,85,247,0.5)" : "none";
        rBtn.style.background = isReg ? "#1e293b" : "transparent";
        rBtn.style.color = isReg ? "#00ff88" : "#94a3b8";
        rBtn.style.border = isReg ? "1px solid rgba(0,255,136,0.5)" : "none";
    }
    document.getElementById("authTitle").textContent = isReg ? t("auth_title_reg") : t("auth_title_login");
    document.getElementById("authSubtitle").textContent = isReg ? t("auth_sub_reg") : t("auth_sub_login");
    document.getElementById("authSubmitBtn").textContent = isReg ? t("auth_btn_reg") : t("auth_btn_login");

    document.getElementById("registerInviteWrap")?.classList.toggle("hidden", !isReg);
    document.getElementById("loginError")?.classList.add("hidden");
}

async function submitAuthForm() {
    if (_authMode === "login") return login();
    const err = document.getElementById("loginError");
    err.classList.add("hidden");
    const username = (document.getElementById("loginUser")?.value || "").trim();
    const password = document.getElementById("loginPass")?.value || "";
    const invite_code = (document.getElementById("registerInviteInput")?.value || "EMPIRE2026").trim();

    if (username.length < 2 || password.length < 4) {
        err.textContent = "Логин должен быть от 2 символов, а пароль — от 4 символов";
        err.classList.remove("hidden");
        return;
    }

    const res = await fetch("/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, invite_code })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        err.textContent = data.detail || "Ошибка регистрации";
        err.classList.remove("hidden");
        return;
    }
    token = data.access_token;
    localStorage.setItem("wv_token", token);
    localStorage.removeItem("wv_weight_logs_v1");
    localStorage.removeItem("wv_scheduled_plans");
    workoutPlan = [];
    await showDashboard();
    checkAndOpenOnboarding();
}

async function loginDemo() {
    const err = document.getElementById("loginError");
    err?.classList.add("hidden");
    const res = await fetch("/auth/demo", { method: "POST" });
    if (!res.ok) {
        if (err) { err.textContent = "Не удалось запустить демо-режим"; err.classList.remove("hidden"); }
        return;
    }
    const data = await res.json();
    token = data.access_token;
    localStorage.setItem("wv_token", token);
    await showDashboard();
}

function autoSuggestOnboardingGoal() {
    const curW = parseFloat(document.getElementById("obWeightInput")?.value) || 0;
    const tgtW = parseFloat(document.getElementById("obTargetInput")?.value) || 0;
    const goalSel = document.getElementById("obGoalSelect");
    if (!goalSel || !curW || !tgtW) return;
    if (tgtW < curW - 0.5) goalSel.value = "cut";
    else if (tgtW > curW + 0.5) goalSel.value = "bulk";
    else goalSel.value = "recomp";
}


function logout() {
    localStorage.removeItem("wv_token");
    token = "";
    location.reload();
}

function authHeaders() {
    return { "Authorization": "Bearer " + token, "Content-Type": "application/json" };
}

async function showDashboard() {
    document.getElementById("loginSection").classList.add("hidden");
    document.getElementById("dashboardSection").classList.remove("hidden");
    document.getElementById("userBadge").classList.remove("hidden");

    const dateInp = document.getElementById("workoutDateInput");
    if (dateInp && !dateInp.value) {
        dateInp.value = new Date().toLocaleDateString("sv-SE");
    }

    const savedTab = localStorage.getItem("wv_active_tab") || "home";
    switchTab(savedTab);
    renderPlan();
    if (typeof applyAppTranslations === "function") applyAppTranslations(localStorage.getItem("wv_lang") || "ru");

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
        const offlineName = _wvProfile.fullName || localStorage.getItem("wv_username") || "АТЛЕТ";
        const nameEl = document.getElementById("profileModalName");
        if (nameEl) nameEl.textContent = offlineName;
        _syncGoalCardsUI();
        renderSampleMenu();
        renderCalendar();
        renderCalDayDetails(selectedDateStr);
        return;
    }

    try {
        await fetch("/workouts/claim-legacy", { method: "POST", headers: authHeaders() });
        await syncOfflineWorkouts(true);
        await Promise.allSettled([
            loadSupport(),
            loadNutrition(),
            loadExercisesCatalog(),
            loadRecommendation(),
            loadAnalytics(),
            loadCoachHistory()
        ]);
    } catch (e) {}
}


function toggleCoachAccordion() {
    const card = document.getElementById("coachCard");
    if (card && card.classList.contains("coach-fullscreen")) return;
    const body = document.getElementById("coachAccBody");
    const arrow = document.getElementById("coachAccArrow");
    if (!body) return;
    const isClosed = body.style.display === "none";
    body.style.display = isClosed ? "block" : "none";
    if (arrow) arrow.style.transform = isClosed ? "rotate(180deg)" : "rotate(0deg)";
}

function toggleCoachFullscreen() {
    const card = document.getElementById("coachCard");
    const btn = document.getElementById("fullscreenCoachBtn");
    const body = document.getElementById("coachAccBody");
    const arrow = document.getElementById("coachAccArrow");
    if (!card || !btn) return;
    const isFull = card.classList.toggle("coach-fullscreen");
    if (body) body.style.display = isFull ? "flex" : "block";
    if (arrow) arrow.style.transform = "rotate(180deg)";
    btn.innerHTML = isFull
        ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`
        : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`;
    const box = document.getElementById("aiCoachBox");
    if (box) box.scrollTop = box.scrollHeight;
}



let isSendingCoach = false;
let lastCoachText = "";
let lastCoachTime = 0;

function escapeHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

function formatCoachRichText(rawText) {
    const lines = String(rawText || "").replace(/\r/g, "").split("\n");
    const htmlParts = [];
    let tableRows = [];

    const flushTable = () => {
        if (!tableRows.length) return;
        const cleanRows = tableRows.filter(r => !/^\|?\s*[:\-]+\s*(\|\s*[:\-]+\s*)+\|?$/.test(r.trim()));
        if (cleanRows.length > 0) {
            let tHtml = `<div style="overflow-x:auto; margin:8px 0; border-radius:10px; border:1px solid #1e293b; background:#090e16;">` +
                `<table style="width:100%; border-collapse:collapse; font-size:12px; text-align:left;">`;
            cleanRows.forEach((rowStr, rIdx) => {
                const cells = rowStr.replace(/^\||\|$/g, "").split("|").map(c => c.trim());
                const isHeader = rIdx === 0;
                const isTotal = !isHeader && rIdx === cleanRows.length - 1 && /итого|всего/i.test(cells[0] || "");
                const bg = isHeader ? "rgba(56,189,248,0.14)" : (isTotal ? "rgba(16,185,129,0.14)" : "transparent");
                tHtml += `<tr style="background:${bg}; border-bottom:1px solid #1e293b;">`;
                cells.forEach((cell, cIdx) => {
                    const fmtCell = escapeHtml(cell).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
                    const color = isHeader ? "#38bdf8" : (isTotal ? "#34d399" : (cIdx === 0 ? "#fbbf24" : "#e2e8f0"));
                    const fw = (isHeader || isTotal || cIdx === 0) ? "700" : "400";
                    const tag = isHeader ? "th" : "td";
                    tHtml += `<${tag} style="padding:7px 8px; color:${color}; font-weight:${fw}; vertical-align:top; line-height:1.35;">${fmtCell}</${tag}>`;
                });
                tHtml += `</tr>`;
            });
            tHtml += `</table></div>`;
            htmlParts.push(tHtml);
        }
        tableRows = [];
    };

    for (let i = 0; i < lines.length; i++) {
        let line = lines[i].trim();
        if (!line) {
            flushTable();
            continue;
        }

        if (line.startsWith("|") && line.includes("|", 1)) {
            tableRows.push(line);
            continue;
        } else {
            flushTable();
        }

        if (/^[\*\-_=#]{3,}$/.test(line)) continue;

        const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
        if (headingMatch) {
            const hText = escapeHtml(headingMatch[1].replace(/\*\*/g, ""));
            htmlParts.push(`<h4>${hText}</h4>`);
            continue;
        }

        const bulletMatch = line.match(/^(?:[-•*])\s+(.+)$/);
        if (bulletMatch) {
            let bContent = escapeHtml(bulletMatch[1]).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
            htmlParts.push(`<div style="display:flex; gap:8px; margin:6px 0;"><span style="color:#a3e635; font-weight:700;">•</span><div>${bContent}</div></div>`);
            continue;
        }

        const numMatch = line.match(/^(\d+[\.\)])\s+(.+)$/);
        if (numMatch) {
            let nContent = escapeHtml(numMatch[2]).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
            htmlParts.push(`<div style="display:flex; gap:8px; margin:6px 0;"><span style="color:#38bdf8; font-weight:700;">${escapeHtml(numMatch[1])}</span><div>${nContent}</div></div>`);
            continue;
        }

        let pHtml = escapeHtml(line).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
        if (/^<strong>[^<]+:<\/strong>$/.test(pHtml)) {
            htmlParts.push(`<h4>${pHtml.replace(/<\/?strong>/g, "")}</h4>`);
        } else {
            htmlParts.push(`<p>${pHtml}</p>`);
        }
    }
    flushTable();

    return htmlParts.join("");
}


async function loadCoachHistory() {
    const box = document.getElementById("aiCoachBox");
    if (!box) return;
    try {
        const res = await fetch("/coach/history?limit=40", { headers: authHeaders() });
        if (!res.ok) return;
        const data = await res.json();
        const msgs = data.messages || [];
        if (msgs.length > 0) {
            box.innerHTML = "";
            msgs.forEach(m => {
                appendAiChat(m.role === "user" ? "Ты" : "ИИ-тренер", m.content, "#e2e8f0");
            });
        }
    } catch (e) {}
}


function appendAiChat(sender, text, color = "#e2e8f0") {
    const box = document.getElementById("aiCoachBox");
    const div = document.createElement("div");

    if (sender === "Ты") {
        const rawUser = String(text || "").replace(/\r/g, "").trim();
        const cleanUser = escapeHtml(rawUser).replace(/\n/g, "<br>");
        const isLong = rawUser.length > 75 || rawUser.includes("\n");

        div.className = "user-msg-wrap" + (isLong ? " collapsed" : "");
        div.innerHTML = `
            <div class="user-msg-text">${cleanUser}</div>
            <button type="button" class="user-msg-toggle" title="Свернуть / развернуть">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="6 9 12 15 18 9"></polyline>
                </svg>
            </button>
        `;

        const toggleBtn = div.querySelector(".user-msg-toggle");
        if (toggleBtn) {
            if (!isLong) {
                toggleBtn.style.opacity = "0.45";
            }
            div.addEventListener("click", () => {
                div.classList.toggle("collapsed");
            });
        }
    } else if (sender === "Система") {
        div.className = "coach-msg coach-msg-sys";
        div.style.cssText = `margin: 10px 0; padding: 8px 12px; border-radius: 10px; background: rgba(15, 23, 42, 0.75); border: 1px solid rgba(56, 189, 248, 0.25); font-size: 13px; color: ${color};`;
        div.textContent = String(text || "").trim();
    } else {
        div.className = "ai-msg-wrap";
        div.innerHTML = formatCoachRichText(text);
    }

    box.appendChild(div);
    if (sender === "Ты" || sender === "Система") {
        box.scrollTop = box.scrollHeight;
    } else {
        box.scrollTop = Math.max(0, div.offsetTop - 10);
    }
}




let preferredRuVoice = null;

function pickBestRussianVoice() {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const ruVoices = voices.filter(v => (v.lang || "").toLowerCase().startsWith("ru"));
    if (ruVoices.length === 0) return null;

    const priorities = [
        v => /dmitry.*online|natural|neural/i.test(v.name),
        v => /svetlana.*online|irina.*online/i.test(v.name),
        v => /google\s*русский/i.test(v.name),
        v => /dmitry|yuri|maxim|pavel|milena|katya/i.test(v.name),
        v => !v.localService
    ];
    for (const rule of priorities) {
        const found = ruVoices.find(rule);
        if (found) return found;
    }
    return ruVoices[0];
}

if ("speechSynthesis" in window) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = () => {
        preferredRuVoice = pickBestRussianVoice();
    };
}

const sharedTtsAudio = new Audio(); let currentTtsAudio = sharedTtsAudio;

function speakFallbackBrowser(cleanSpeech) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(cleanSpeech);
    const voice = preferredRuVoice || pickBestRussianVoice();
    if (voice) utter.voice = voice;
    utter.lang = "ru-RU";
    utter.rate = 1.02;
    utter.pitch = 0.94;
    window.speechSynthesis.speak(utter);
}

function stopAllSpeech() {
    if (currentTtsAudio) {
        try {
            currentTtsAudio.pause();
            currentTtsAudio.src = "";
        } catch (e) {}
    }
    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }
}

function toggleCoachVoice(isEnabled) {
    localStorage.setItem("wv_tts_enabled", isEnabled ? "1" : "0");
    if (!isEnabled) {
        stopAllSpeech();
    } else {
        try { sharedTtsAudio.play().then(() => sharedTtsAudio.pause()).catch(() => {}); } catch (e) {}
    }
}

function speakText(text) {
    if (!document.getElementById("ttsToggle")?.checked) return;
    let cleanSpeech = String(text || "")
        .replace(/[*#_`~]/g, "")
        .replace(/×/g, " на ")
        .replace(/\|/g, ", ")
        .replace(/•/g, ", ")
        .replace(/\s+/g, " ")
        .trim();
    if (!cleanSpeech) return;
    if (cleanSpeech.length > 220) {
        const cut = cleanSpeech.slice(0, 220);
        const lastDot = Math.max(cut.lastIndexOf("."), cut.lastIndexOf("!"), cut.lastIndexOf("?"));
        cleanSpeech = lastDot > 60 ? cut.slice(0, lastDot + 1) : (cut + "...");
    }
    stopAllSpeech();
    speakFallbackBrowser(cleanSpeech);
}


let _lastCoachSentText = "";
let _lastCoachSentAt = 0;
async function askAiCoach(customText = null) {
    if (isSendingCoach) return;
    const inp = document.getElementById("aiCoachInput");
    const text = (customText !== null ? String(customText) : (inp ? inp.value : "")).trim();
    if (!text) return;
    const now = Date.now();
    if (text === _lastCoachSentText && (now - _lastCoachSentAt) < 5000) return;
    _lastCoachSentText = text;
    _lastCoachSentAt = now;

    isSendingCoach = true;
    lastCoachText = text;
    lastCoachTime = now;
    if (inp) inp.value = "";

    if (typeof stopVoiceManual === "function") {
        stopVoiceManual(false);


    }
        appendAiChat("Ты", text);

    try {
                let savedSchedPlans = {};
        try {
            savedSchedPlans = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
        } catch (e) {}

        const res = await fetch("/coach/ask", {
            method: "POST",
            headers: authHeaders(),
            body: JSON.stringify({
                message: text,
                current_plan: workoutPlan,
                scheduled_plans: savedSchedPlans,
                language: localStorage.getItem("wv_lang") || "ru"
            })
        });


        if (!res.ok) { const errTxt = await res.text().catch(() => ""); appendAiChat("Система", `Ошибка (${res.status}): ${errTxt.slice(0, 120)}`, "#fb7185"); return; }
        const d = await res.json();

        appendAiChat("ИИ-тренер", d.reply, "#e2e8f0");
        speakText(d.reply);

        if (d.mode === "plan_moved" && d.from_date && d.target_date && Array.isArray(d.suggested_plan)) {
            const schedMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
            delete schedMap[d.from_date];
            schedMap[d.target_date] = d.suggested_plan.map(item => ({
                name: item.name || item.exercise_name,
                done: false,
                sets: item.sets || 3,
                reps: item.reps || 12,
                weight: item.weight || 0
            }));
            localStorage.setItem("wv_scheduled_plans", JSON.stringify(schedMap));
            selectedDateStr = d.target_date;
            renderCalendar();
            renderCalDayDetails(d.target_date);
        } else if (d.mode === "plan_cancelled" && d.target_date) {
            const schedMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
            delete schedMap[d.target_date];
            localStorage.setItem("wv_scheduled_plans", JSON.stringify(schedMap));
            renderCalendar();
            renderCalDayDetails(d.target_date);
        }   else if (d.mode === "plan_scheduled" && Array.isArray(d.suggested_plan) && d.target_date) {
            const schedMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
            schedMap[d.target_date] = d.suggested_plan.map(item => ({
                name: item.exercise_name,
                done: false,
                sets: item.sets || 3,
                reps: item.reps || 12,
                weight: item.weight || 0
            }));
            localStorage.setItem("wv_scheduled_plans", JSON.stringify(schedMap));
            selectedDateStr = d.target_date;
            renderCalendar();
            renderCalDayDetails(d.target_date);
            appendAiChat("Система", `✓ Тренировка сохранена в календарь на ${d.target_date} (текущий план на сегодня сохранён).`, "#c084fc");

        } else if (d.mode === "plan_approved" && Array.isArray(d.suggested_plan)) {
            if (d.target_date) {
                const dateInp = document.getElementById("workoutDateInput");
                if (dateInp) dateInp.value = d.target_date;
            }
            workoutPlan = [];

            d.suggested_plan.forEach(item => {
                workoutPlan.push({
                    name: item.exercise_name,
                    done: Boolean(item.done),
                    sets: item.sets || 3,
                    reps: item.reps || 12,
                    weight: item.weight || 0
                });
            });
            savePlanStorage();
            renderPlan();
            appendAiChat("Система", `✓ План (${d.suggested_plan.length} поз.) перенесён в «План тренировки» ниже.`, "#34d399");
            if (navigator.vibrate) navigator.vibrate([40, 40, 40]);

            const card = document.getElementById("coachCard");
            if (card && card.classList.contains("coach-fullscreen")) {
                toggleCoachFullscreen();
            }
            const planEl = document.getElementById("workoutPlanList");
            if (planEl) {
                planEl.scrollIntoView({ behavior: "smooth", block: "center" });
            }


                } else if (d.mode === "workout_logged") {
            const count = Array.isArray(d.suggested_plan) ? d.suggested_plan.length : 0;
            const dateNote = d.target_date ? ` за ${d.target_date}` : "";
            appendAiChat(
                "Система",
                `✓ Тренировка${dateNote}${count > 0 ? ` (${count} поз.)` : ""} сохранена в PostgreSQL и календарь!`,
                "#34d399"
            );
            if (navigator.vibrate) navigator.vibrate([40, 40, 40]);
            await Promise.all([loadSupport(), loadNutrition(), loadAnalytics()]);

              }   else if (d.mode === "weight_updated" || d.updated_weight_kg) {
            const newW = parseFloat(d.updated_weight_kg);
            if (!Number.isNaN(newW) && newW >= 30 && newW <= 300) {
                _wvProfile.weight = newW;
                localStorage.setItem("wv_profile_v49", JSON.stringify(_wvProfile));
                _recordWeightBar(newW);
                _syncGoalCardsUI();
                renderAnalyticsCards(allWorkoutsCache);
                renderWeightTerminal();

                appendAiChat("Система", `✓ Вес обновлён до ${newW.toFixed(1)} кг во всех карточках, анкете, КБЖУ и графике.`, "#34d399");
            }
            await Promise.all([loadSupport(), loadNutrition()]);
        } else if (d.mode === "target_weight_updated" || d.updated_target_weight_kg) {
            const newTarget = parseFloat(d.updated_target_weight_kg);
            if (!Number.isNaN(newTarget) && newTarget >= 35 && newTarget <= 250) {
                const curW = _getLatestWeightValue() || _wvProfile.weight || newTarget;
                _wvProfile.targetWeight = newTarget;
                localStorage.setItem("wv_profile_v49", JSON.stringify(_wvProfile));

                let nextDir = _wvGoalState.direction || "bulk";
                if (newTarget < curW - 0.5) nextDir = "cut";
                else if (newTarget > curW + 0.5) nextDir = "bulk";
                else nextDir = "hold";

                const step = _wvGoalState.intensity || 1;
                const mCalc = _computeGoalMetrics(nextDir, step);
                _wvGoalState = { direction: nextDir, intensity: step, prevDirection: _wvGoalState.direction, targetKcal: mCalc.kcal };
                localStorage.setItem("wv_goal_state", JSON.stringify(_wvGoalState));
                _recordGoalRegime(nextDir, newTarget);

                _syncGoalCardsUI();
                renderSampleMenu();
                renderAnalyticsCards(allWorkoutsCache);
                renderWeightTerminal();
                appendAiChat("Система", `✓ Целевой вес обновлён до ${newTarget.toFixed(1)} кг на графике, в анкете и в расчёте КБЖУ.`, "#34d399");
            }
            await Promise.all([loadSupport(), loadNutrition()]);
        }

    } finally {
        isSendingCoach = false;
    }
}




let activeRecognition = null;
let voiceAnimFrame = null;
let voiceEnergy = 0;

function stopVoiceVisualizer() {
    if (voiceAnimFrame) cancelAnimationFrame(voiceAnimFrame);
    voiceAnimFrame = null;
    voiceEnergy = 0;
    const capsule = document.getElementById("coachInputCapsule");
    const btn = document.getElementById("aiVoiceBtn");
    if (capsule) capsule.classList.remove("listening");
    if (btn) btn.classList.remove("active");
    document.querySelectorAll("#aiVoiceWave span").forEach(bar => { bar.style.height = "5px"; });
}

function startVoiceVisualizer() {
    const bars = document.querySelectorAll("#aiVoiceWave span");
    const phases = [0, 1.1, 2.2, 1.1, 0];
    let t = 0;
    const tick = () => {
        if (!activeRecognition) return;
        t += 0.18;
        voiceEnergy = Math.max(0.18, voiceEnergy * 0.92);
        bars.forEach((bar, idx) => {
            const wave = (Math.sin(t + phases[idx]) + 1) / 2;
            const h = Math.round(5 + wave * 16 * voiceEnergy);
            bar.style.height = h + "px";
        });
        voiceAnimFrame = requestAnimationFrame(tick);
    };
    tick();
}

let isVoiceIntentionalActive = false;
let voiceSilenceTimer = null;
let voiceIgnoreResults = false;

function stopVoiceManual(shouldSend = false) {
    isVoiceIntentionalActive = false;
    voiceIgnoreResults = !shouldSend;
    if (voiceSilenceTimer) {
        clearTimeout(voiceSilenceTimer);
        voiceSilenceTimer = null;
    }
    if (activeRecognition) {
        try {
            activeRecognition.onresult = null;
            activeRecognition.onerror = null;
            activeRecognition.onend = null;
            activeRecognition.abort();
        } catch (e) {}
        activeRecognition = null;
    }

    stopVoiceVisualizer();
    const input = document.getElementById("aiCoachInput");
    if (input) {
        input.placeholder = "Спроси тренера или надиктуй подход...";
        if (!shouldSend) {
            input.blur();
            input.value = "";
        }
    }
    if (shouldSend && input && input.value.trim()) {
        askAiCoach();
    }
}

function isFillerPhrase(txt) {
    const clean = txt.toLowerCase().replace(/[^\wа-яё\s]/g, "").trim();
    const fillers = new Set([
        "привет", "здравствуй", "слушай", "посмотри", "скажи",
        "так", "ну", "короче", "тренер", "братан", "эй"
    ]);
    return clean.length < 3 || fillers.has(clean);
}

function startAiVoice() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        appendAiChat("Система", "Используй микрофон на клавиатуре телефона для голосового ввода.", "#fbbf24");
        return;
    }

    if (isVoiceIntentionalActive || activeRecognition) {
        stopVoiceManual(true);
        return;
    }

    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const capsule = document.getElementById("coachInputCapsule");
    const btn = document.getElementById("aiVoiceBtn");
    const input = document.getElementById("aiCoachInput");

    isVoiceIntentionalActive = true;
    voiceIgnoreResults = false;
    let committedText = input.value.trim();

    if (capsule) capsule.classList.add("listening");
    if (btn) btn.classList.add("active");
    input.placeholder = "Слушаю... говори спокойно";
    voiceEnergy = 0.45;
    startVoiceVisualizer();

    const resetSilenceTimer = () => {
        if (voiceSilenceTimer) clearTimeout(voiceSilenceTimer);
        voiceSilenceTimer = setTimeout(() => {
            if (!isVoiceIntentionalActive) return;
            const currentVal = input.value.trim();
            if (!currentVal || isFillerPhrase(currentVal)) {
                resetSilenceTimer();
                return;
            }
            stopVoiceManual(true);
        }, isIOS ? 3200 : 4200);
    };

    const launchSession = () => {
        if (!isVoiceIntentionalActive) return;
        const recog = new SpeechRecognition();
        activeRecognition = recog;
        recog.lang = "ru-RU";
        recog.interimResults = true;
        recog.continuous = !isIOS;

        recog.onresult = (e) => {
            if (!isVoiceIntentionalActive || voiceIgnoreResults || isSendingCoach) return;
            voiceEnergy = 1.0;
            let interim = "";
            let sessionFinal = "";
            for (let i = 0; i < e.results.length; i++) {
                const part = e.results[i][0].transcript.trim();
                if (!part) continue;
                if (e.results[i].isFinal) {
                    sessionFinal += (sessionFinal ? " " : "") + part;
                } else {
                    interim += (interim ? " " : "") + part;
                }
            }
            const nextChunk = [sessionFinal, interim].filter(Boolean).join(" ").trim();
            const combined = committedText && nextChunk.toLowerCase().startsWith(committedText.toLowerCase())
                ? nextChunk
                : [committedText, nextChunk].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();

            input.value = combined;
            resetSilenceTimer();
        };

        recog.onerror = (e) => {
            if (e.error === "not-allowed" || e.error === "service-not-allowed") {
                isVoiceIntentionalActive = false;
                stopVoiceVisualizer();
                appendAiChat("Система", "Разреши доступ к микрофону в Настройках iPhone → Safari → Микрофон → Разрешить.", "#fb7185");
            }
        };

        recog.onend = () => {
            activeRecognition = null;
            if (isIOS) {
                const finalVal = input.value.trim();
                isVoiceIntentionalActive = false;
                stopVoiceVisualizer();
                input.placeholder = "Спроси тренера или надиктуй...";
                if (finalVal && !isFillerPhrase(finalVal) && !voiceIgnoreResults) {
                    askAiCoach();
                }
                return;
            }
            if (isVoiceIntentionalActive && !isSendingCoach && !voiceIgnoreResults) {
                committedText = input.value.trim();
                setTimeout(launchSession, 150);
            } else {
                stopVoiceVisualizer();
            }
        };

        try {
            recog.start();
            resetSilenceTimer();
        } catch (err) {
            isVoiceIntentionalActive = false;
            stopVoiceVisualizer();
        }
    };

    launchSession();
}




let restMsLeft = 60000;
let restPresetMs = 60000;
let restEndTimestamp = 0;
let stopwatchStartTimestamp = 0;
let stopwatchElapsedMs = 0;
let chronoMode = "countdown"; // "countdown" | "stopwatch"

function selectRestPreset(seconds) {
    chronoMode = "countdown";
    restPresetMs = seconds * 1000;
    restMsLeft = restPresetMs;
    resumeRestTimer();
}

function startRestTimer(seconds) {
    selectRestPreset(seconds);
}

function startStopwatchMode() {
    stopRestTimer();
    chronoMode = "stopwatch";
    stopwatchElapsedMs = 0;
    resumeRestTimer();
}

function resumeRestTimer() {
    if (restInterval) return;
    if (chronoMode === "countdown") {
        if (restMsLeft <= 0) restMsLeft = restPresetMs || 60000;
        restEndTimestamp = performance.now() + restMsLeft;
    } else {
        stopwatchStartTimestamp = performance.now() - stopwatchElapsedMs;
    }

    restInterval = setInterval(() => {
        if (chronoMode === "countdown") {
            restMsLeft = Math.max(0, restEndTimestamp - performance.now());
            updateRestDisplay(restMsLeft);
            if (restMsLeft <= 0) {
                stopRestTimer();
                const badge = document.getElementById("coachMiniTimer");
                if (badge) badge.textContent = "🔥 В ПОДХОД!";
                if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
            }
        } else {
            stopwatchElapsedMs = performance.now() - stopwatchStartTimestamp;
            updateRestDisplay(stopwatchElapsedMs);
        }
    }, 33);
}

function stopRestTimer() {
    if (restInterval) {
        clearInterval(restInterval);
        restInterval = null;
    }
}

function resetRestTimer() {
    stopRestTimer();
    if (chronoMode === "countdown") {
        restMsLeft = 0;
        updateRestDisplay(0);
    } else {
        stopwatchElapsedMs = 0;
        updateRestDisplay(0);
    }
}

function updateRestDisplay(ms = 0) {
    const totalCs = Math.floor(Math.max(0, ms) / 10);
    const cs = totalCs % 100;
    const totalSec = Math.floor(totalCs / 100);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    const formatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
    const badge = document.getElementById("coachMiniTimer");
    if (badge) badge.textContent = "⏱ " + formatted;
}

function isBaseExercise(name) {
    const low = name.toLowerCase();
    return ["присед", "тяга", "жим", "подтягив", "брусь", "отжиман", "выпад"].some(k => low.includes(k));
}

async function loadExercisesCatalog() {
    const res = await fetch("/exercises/", { headers: authHeaders() });
    if (!res.ok) return;
    const d = await res.json();
    allExercisesCatalog = d.exercises || [];
    renderQuickChips();
    renderUnifiedLibrary();
}



function renderQuickChips() {
    const row = document.getElementById("quickChipsRow");
    if (!row) return;
    const topItems = allExercisesCatalog.slice(0, 6);
    row.innerHTML = "";
    topItems.forEach(ex => {
        const shortName = ex.name.split("(")[0].trim();
        const safeName = ex.name.replace(/'/g, "\\'");
        row.innerHTML += `<button class="chip-btn" onclick="addToPlan('${safeName}')">＋ ${shortName}</button>`;
    });
}

function handleQuickSearch(query) {
    const box = document.getElementById("quickAutocompleteList");
    if (!box) return;
    const q = query.trim().toLowerCase();
    if (q.length < 2) {
        box.classList.add("hidden");
        box.innerHTML = "";
        return;
    }

    const matches = allExercisesCatalog
        .filter(ex => ex.name.toLowerCase().includes(q))
        .slice(0, 5);

    if (matches.length === 0) {
        box.classList.add("hidden");
        return;
    }

    box.innerHTML = "";
    matches.forEach(ex => {
        const safeName = ex.name.replace(/'/g, "\\'");
        const tag = isBaseExercise(ex.name) ? "База" : "Изоляция";
        const tagColor = tag === "База" ? "#fbbf24" : "#38bdf8";
        box.innerHTML +=
            `<div class="ac-item" onclick="pickAutocomplete('${safeName}')">` +
            `<span>${ex.name}</span>` +
            `<span style="font-size:11px; color:${tagColor}; font-weight:700;">${tag} ＋</span>` +
            `</div>`;
    });
    box.classList.remove("hidden");
}

function pickAutocomplete(name) {
    addToPlan(name);
    document.getElementById("exName").value = name;
    document.getElementById("quickSearchInput").value = "";
    document.getElementById("quickAutocompleteList").classList.add("hidden");
}

function toggleCatalogPanel() {
    const panel = document.getElementById("fullCatalogPanel");
    const btn = document.getElementById("toggleCatalogBtn");
    const isHidden = panel.classList.toggle("hidden");
    btn.textContent = isHidden ? "📂 Каталог" : "✕ Скрыть";
}

function setLocation(loc) {
    currentLocation = loc;
    loadRecommendation(currentMuscle);
}

async function loadRecommendation(muscle) {
    if (muscle !== undefined) {
        currentMuscle = (currentMuscle === muscle && muscle !== "") ? "" : muscle;
    }
    const back = document.getElementById("safeBack")?.checked ?? true;
    const knees = document.getElementById("safeKnees")?.checked ?? true;
    const elbows = document.getElementById("safeElbows")?.checked ?? true;
    let url = "/workouts/recommend?protect_lower_back=" + back + "&protect_knees=" + knees + "&protect_elbows=" + elbows;
    if (currentMuscle) url += "&target_muscle=" + currentMuscle;
    if (currentLocation) url += "&location=" + currentLocation;

    const res = await fetch(url, { headers: authHeaders() });
    if (!res.ok) return;
    const d = await res.json();
    const adviceEl = document.getElementById("coachWorkoutAdvice");
    if (adviceEl) adviceEl.textContent = d.coach_advice;

        const list = document.getElementById("exercisesList");
    if (!list) return;
    list.innerHTML = "";
    d.suggested_exercises.forEach(ex => {
        const safeName = ex.name.replace(/'/g, "\\'");
        const tag = isBaseExercise(ex.name) ? "База" : "Изоляция";
        const div = document.createElement("div");
        div.className = "ex-item";
        div.innerHTML =
            `<div class="ex-head">` +
            `<strong style="font-size:13px; cursor:pointer;" onclick="selectExerciseForForm('${safeName}')">${ex.name}</strong>` +
            `<div style="display:flex; gap:6px; align-items:center;">` +
            `<span class="ex-tag">${tag}</span>` +
            `<button class="icon-btn" style="background:rgba(52,211,153,0.15); border-color:#34d399; color:#34d399;" onclick="addToPlan('${safeName}')">＋</button>` +
            `</div></div>` +
            `<details style="margin-top:6px; font-size:12px; color:#94a3b8;">` +
            `<summary style="cursor:pointer; color:#38bdf8;">Показать технику и ошибки</summary>` +
            `<p style="color:#cbd5e1; margin-top:4px;"><strong style="color:#34d399;">Техника:</strong> ${ex.technique_tips}</p>` +
            (ex.common_mistakes ? `<p style="margin-top:3px;"><strong style="color:#fb7185;">Ошибки:</strong> ${ex.common_mistakes}</p>` : "") +
            `</details>`;
        list.appendChild(div);
    });
}



function selectExerciseForForm(name) {
    document.getElementById("exName").value = name;
}

function savePlanStorage() {
    localStorage.setItem("wv_plan", JSON.stringify(workoutPlan));
    const dateVal = document.getElementById("workoutDateInput")?.value || new Date().toLocaleDateString("sv-SE");
    localStorage.setItem("wv_plan_date", dateVal);
    renderCalendar();
    renderCalDayDetails(selectedDateStr);
}


function addToPlan(name) {
    workoutPlan.push({ name: name, done: false, sets: 3, reps: 15, weight: 0 });
    savePlanStorage();
    renderPlan();
    if (navigator.vibrate) navigator.vibrate(30);
}

function updatePlanField(idx, field, val) {
    workoutPlan[idx][field] = field === "weight" ? (parseFloat(val) || 0) : (parseInt(val) || 0);
    savePlanStorage();
    renderPlan();
}


function togglePlanDone(idx) {
    workoutPlan[idx].done = !workoutPlan[idx].done;
    savePlanStorage();
    renderPlan();
}

function removePlanItem(idx) {
    workoutPlan.splice(idx, 1);
    savePlanStorage();
    renderPlan();
}

function clearPlan() {
    workoutPlan = [];
    savePlanStorage();
    renderPlan();
}

let draggedPlanIdx = null;

function reorderPlanItems(fromIdx, toIdx) {
    if (fromIdx === null || toIdx === null || fromIdx === toIdx) return;
    const [moved] = workoutPlan.splice(fromIdx, 1);
    workoutPlan.splice(toIdx, 0, moved);
    savePlanStorage();
    renderPlan();
    if (navigator.vibrate) navigator.vibrate(25);
}

function renderPlan() {
    const box = document.getElementById("workoutPlanList");
    const saveBox = document.getElementById("savePlanBtnBox");
    if (!box) return;
    if (workoutPlan.length === 0) {
        box.innerHTML = `<div style="font-size:12px; color:#94a3b8;">План пуст. Надиктуй подход ИИ-тренеру или выбери упражнение ниже.</div>`;
        if (saveBox) saveBox.classList.add("hidden");
        return;
    }
    if (saveBox) saveBox.classList.remove("hidden");
    box.innerHTML = "";
    workoutPlan.forEach((item, idx) => {
        const safeName = item.name.replace(/'/g, "\\'");
        const row = document.createElement("div");
        row.className = "plan-row" + (item.done ? " done" : "");
        row.dataset.planIdx = idx;
        row.draggable = true;
        row.style.flexDirection = "column";
        row.style.alignItems = "stretch";
        row.style.gap = "8px";
        row.style.transition = "transform 0.15s ease, border-color 0.15s ease";

        row.addEventListener("dragstart", () => {
            draggedPlanIdx = idx;
            row.style.opacity = "0.55";
        });
        row.addEventListener("dragend", () => {
            row.style.opacity = "1";
            draggedPlanIdx = null;
        });
        row.addEventListener("dragover", (e) => {
            e.preventDefault();
            row.style.borderColor = "#38bdf8";
        });
        row.addEventListener("dragleave", () => {
            row.style.borderColor = "";
        });
        row.addEventListener("drop", (e) => {
            e.preventDefault();
            row.style.borderColor = "";
            reorderPlanItems(draggedPlanIdx, idx);
        });

        row.innerHTML =
            `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">` +
            `<div style="display:flex; align-items:center; gap:8px; flex:1;">` +
            `<span class="drag-handle" title="Потяни, чтобы поменять местами" style="cursor:grab; touch-action:none; color:#64748b; font-size:18px; padding:2px 4px; user-select:none;">⠿</span>` +
            `<input type="checkbox" ${item.done ? "checked" : ""} style="width:18px; height:18px; cursor:pointer;" onchange="togglePlanDone(${idx})">` +
            `<strong style="color:#e2e8f0; font-size:14px; cursor:pointer;" onclick="selectExerciseForForm('${safeName}')">${idx + 1}. ${item.name}</strong>` +
            `</div>` +
            `<button class="icon-btn" style="color:#fb7185; min-width:32px; min-height:32px;" onclick="removePlanItem(${idx})">✕</button>` +
            `</div>` +
            `<div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px; padding-left:34px;">` +
            `<div><span style="font-size:10px; color:#94a3b8;">Подходы</span><input type="number" value="${item.sets || 3}" min="1" style="margin:0; padding:6px; font-size:13px;" onchange="updatePlanField(${idx}, 'sets', this.value)"></div>` +
            `<div><span style="font-size:10px; color:#94a3b8;">Повторы</span><input type="number" value="${item.reps || 15}" min="1" style="margin:0; padding:6px; font-size:13px;" onchange="updatePlanField(${idx}, 'reps', this.value)"></div>` +
            `<div><span style="font-size:10px; color:#94a3b8;">Вес (кг)</span><input type="number" step="0.5" value="${item.weight ?? 0}" style="margin:0; padding:6px; font-size:13px;" onchange="updatePlanField(${idx}, 'weight', this.value)"></div>` +
            `</div>`;

        const handle = row.querySelector(".drag-handle");
        handle.addEventListener("touchstart", () => {
            draggedPlanIdx = idx;
            row.style.opacity = "0.65";
            row.style.borderColor = "#38bdf8";
            if (navigator.vibrate) navigator.vibrate(20);
        }, { passive: true });

        handle.addEventListener("touchmove", (e) => {
            if (draggedPlanIdx === null) return;
            const touch = e.touches[0];
            const targetEl = document.elementFromPoint(touch.clientX, touch.clientY)?.closest(".plan-row");
            document.querySelectorAll(".plan-row").forEach(el => {
                if (el !== row) el.style.borderColor = "";
            });
            if (targetEl && targetEl !== row) {
                targetEl.style.borderColor = "#34d399";
            }
        }, { passive: true });

        handle.addEventListener("touchend", (e) => {
            row.style.opacity = "1";
            row.style.borderColor = "";
            if (draggedPlanIdx === null) return;
            const touch = e.changedTouches[0];
            const targetEl = document.elementFromPoint(touch.clientX, touch.clientY)?.closest(".plan-row");
            document.querySelectorAll(".plan-row").forEach(el => { el.style.borderColor = ""; });
            const targetIdx = targetEl ? parseInt(targetEl.dataset.planIdx, 10) : null;
            const from = draggedPlanIdx;
            draggedPlanIdx = null;
            if (targetIdx !== null && !Number.isNaN(targetIdx)) {
                reorderPlanItems(from, targetIdx);
            }
        });

        box.appendChild(row);
    });
        const kcalEl = document.getElementById("planTotalKcalVal");
    if (kcalEl) {
        const mapped = workoutPlan.map(it => ({ exercise_name: it.name, sets: it.sets || 3, reps: it.reps || 15, weight: it.weight || 0 }));
        const est = typeof estimateWorkoutKcal === "function" ? estimateWorkoutKcal(mapped) : 0;
        kcalEl.textContent = `~${est} ккал`;
    }

}

const OFFLINE_WORKOUTS_KEY = "wv_offline_workouts_v1";
let _isSyncingOfflineWorkouts = false;

function _enqueueOfflineWorkout(payload) {
    const queue = JSON.parse(localStorage.getItem(OFFLINE_WORKOUTS_KEY) || "[]");
    queue.push({ ...payload, queued_at: Date.now() });
    localStorage.setItem(OFFLINE_WORKOUTS_KEY, JSON.stringify(queue));
    return queue.length;
}

async function _postWorkoutOrQueue(payload) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return { queued: true, count: _enqueueOfflineWorkout(payload) };
    }
    try {
        const res = await fetch("/workouts/", {
            method: "POST",
            headers: authHeaders(),
            body: JSON.stringify(payload)
        });
        if (res.ok) return { queued: false, ok: true };
        if (res.status >= 500) {
            return { queued: true, count: _enqueueOfflineWorkout(payload) };
        }
        return { queued: false, ok: false };
    } catch (e) {
        return { queued: true, count: _enqueueOfflineWorkout(payload) };
    }
}

async function syncOfflineWorkouts(notifyUser = true) {
    if (_isSyncingOfflineWorkouts || !token) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const queue = JSON.parse(localStorage.getItem(OFFLINE_WORKOUTS_KEY) || "[]");
    if (!Array.isArray(queue) || queue.length === 0) return;

    _isSyncingOfflineWorkouts = true;
    const remaining = [];
    let syncedCount = 0;

    try {
        for (const item of queue) {
            const { queued_at, ...payload } = item;
            try {
                const res = await fetch("/workouts/", {
                    method: "POST",
                    headers: authHeaders(),
                    body: JSON.stringify(payload)
                });
                if (res.ok) {
                    syncedCount++;
                } else if (res.status >= 500) {
                    remaining.push(item);
                }
            } catch (e) {
                remaining.push(item);
            }
        }
        if (remaining.length > 0) {
            localStorage.setItem(OFFLINE_WORKOUTS_KEY, JSON.stringify(remaining));
        } else {
            localStorage.removeItem(OFFLINE_WORKOUTS_KEY);
        }

        if (syncedCount > 0) {
            await Promise.all([loadSupport(), loadNutrition(), loadAnalytics()]);
            if (notifyUser) {
                const st = document.getElementById("planSaveStatus") || document.getElementById("saveStatus");
                if (st) {
                    st.style.color = "#34d399";
                    st.textContent = `✓ Связь восстановлена: синхронизировано офлайн-записей (${syncedCount} поз.) в PostgreSQL!`;
                    st.classList.remove("hidden");
                    setTimeout(() => st.classList.add("hidden"), 4500);
                }
            }
        }
    } finally {
        _isSyncingOfflineWorkouts = false;
    }
}

window.addEventListener("online", () => {
    syncOfflineWorkouts(true);
});

async function saveWholePlan() {
    if (workoutPlan.length === 0) return;
    const st = document.getElementById("planSaveStatus");
    const chosenDate = document.getElementById("workoutDateInput")?.value || null;
    let queuedTotal = 0;
    let sentTotal = 0;

    for (const item of workoutPlan) {
        const payload = {
            exercise_name: item.name,
            sets: parseInt(item.sets) || 3,
            reps: parseInt(item.reps) || 15,
            weight: parseFloat(item.weight) || 0,
            workout_date: chosenDate
        };
        const r = await _postWorkoutOrQueue(payload);
        if (r.queued) queuedTotal = r.count;
        else if (r.ok) sentTotal++;
    }

    if (sentTotal > 0 || queuedTotal > 0) {
        // Тренировка успешно улетела в PostgreSQL (или в офлайн-очередь) — очищаем текущий план на экране
        if (chosenDate) {
            const schedMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
            if (schedMap[chosenDate]) {
                delete schedMap[chosenDate];
                localStorage.setItem("wv_scheduled_plans", JSON.stringify(schedMap));
            }
        }
        workoutPlan = [];
        savePlanStorage();
        renderPlan();
        if (navigator.vibrate) navigator.vibrate([40, 40, 40]);
    }

    if (st) {
        if (queuedTotal > 0) {
            st.style.color = "#fbbf24";
            st.textContent = `⚡ Нет сети: тренировка ушла в офлайн-очередь (${queuedTotal} поз.) — отправится в БД при появлении интернета!`;
        } else {
            st.style.color = "#34d399";
            st.textContent = `✓ Тренировка (${sentTotal} поз.) улетела в PostgreSQL и календарь!`;
        }
        st.classList.remove("hidden");
        setTimeout(() => st.classList.add("hidden"), 4200);
    }
    if (sentTotal > 0) {
        await Promise.all([loadSupport(), loadNutrition(), loadAnalytics()]);
    }
}


async function saveWorkout() {
    const chosenDate = document.getElementById("workoutDateInput")?.value || null;
    const payload = {
        exercise_name: document.getElementById("exName").value,
        sets: parseInt(document.getElementById("exSets").value),
        reps: parseInt(document.getElementById("exReps").value),
        weight: parseFloat(document.getElementById("exWeight").value) || 0,
        workout_date: chosenDate
    };
    const r = await _postWorkoutOrQueue(payload);
    const st = document.getElementById("saveStatus");
    if (r.queued) {
        if (st) {
            st.style.color = "#fbbf24";
            st.textContent = `⚡ Нет сети: подход сохранён в телефон (в очереди: ${r.count}) — отправится в БД при появлении связи!`;
            st.classList.remove("hidden");
            setTimeout(() => st.classList.add("hidden"), 4200);
        }
    } else if (r.ok) {
        if (st) {
            st.style.color = "#34d399";
            st.textContent = "Подход сохранён в PostgreSQL 17!";
            st.classList.remove("hidden");
            setTimeout(() => st.classList.add("hidden"), 3000);
        }
        await Promise.all([loadSupport(), loadNutrition(), loadAnalytics()]);
    }
}


async function loadSupport() {
    const res = await fetch("/coach/support?tired_after_shift=false", { headers: authHeaders() });
    if (res.status === 401) return logout();
    const d = await res.json();
        const nameEl = document.getElementById("profileModalName");
    if (nameEl) nameEl.textContent = d.athlete;
    localStorage.setItem("wv_username", d.athlete || "");
    const initEl = document.getElementById("headerAvatarInitials");
    if (initEl && !localStorage.getItem("wv_avatar_data")) {
        initEl.textContent = (d.athlete || "АТ").slice(0, 2).toUpperCase();
    }
    if (typeof _initClubCardAndDailyQuote === "function") _initClubCardAndDailyQuote();


    document.getElementById("protocolTitle").textContent = d.protocol_title;
    document.getElementById("mentorMessage").textContent = d.mentor_message;
    document.getElementById("personalizedTone").textContent = d.personalized_tone;
    document.getElementById("microStep").textContent = d.today_micro_step;
    document.getElementById("totalRecords").textContent = d.training_progress.total_workout_records;
    document.getElementById("totalTonnage").textContent = d.training_progress.total_tonnage_kg + " кг";
    document.getElementById("totalReps").textContent = d.training_progress.total_reps_completed;


}

let currentNutritionPlan = null;
let checkedMealsSet = new Set();

async function loadNutrition() {
    const todayIso = new Date().toLocaleDateString("sv-SE");
    const [planRes, logRes] = await Promise.all([
        fetch("/nutrition/plan", { headers: authHeaders() }),
        fetch("/nutrition/logs/" + todayIso, { headers: authHeaders() })
    ]);
    if (!planRes.ok) return;
    const d = await planRes.json();
    currentNutritionPlan = d;

    if (logRes.ok) {
        const logData = await logRes.json();
        try {
            checkedMealsSet = new Set(JSON.parse(logData.checked_meals_json || "[]"));
        } catch (e) {
            checkedMealsSet = new Set();
        }
    }

    const goalEl = document.getElementById("goalLabel");
    if (goalEl) goalEl.textContent = d.goal_ru;

        const targetWeightVal = parseFloat(_wvProfile.targetWeight) || 70.0;
    const mainGoalEl = document.getElementById("mainGoalTitle");
    if (mainGoalEl) mainGoalEl.textContent = d.goal_ru;
    const mainGoalSubEl = document.getElementById("mainGoalSub");
    if (mainGoalSubEl) mainGoalSubEl.textContent = `Цель: ${targetWeightVal.toFixed(1)} кг`;

    const heroBurnEl = document.getElementById("heroDailyBurnVal");
    if (heroBurnEl) heroBurnEl.textContent = d.tdee_maintenance_kcal + " ккал";
    const heroTargetEl = document.getElementById("heroKcalTargetSub");
    if (heroTargetEl) heroTargetEl.textContent = `Цель: ${d.daily_target.calories_kcal} ккал/день`;


    const heroCorrEl = document.getElementById("heroCorridorRange");
    if (heroCorrEl) heroCorrEl.textContent = d.green_corridor.safe_range_kg;
    const heroWeightEl = document.getElementById("heroCurrentWeightInfo");
    if (heroWeightEl) heroWeightEl.textContent = "Сейчас: " + d.green_corridor.current_weight_kg + " кг";

    document.getElementById("macrosInfo").textContent = `${d.daily_target.protein_g}г / ${d.daily_target.fats_g}г / ${d.daily_target.carbs_g}г`;
    document.getElementById("kcalShiftInfo").textContent = `Смена: ${d.schedule_adaptation.work_day_kcal} • Отдых: ${d.schedule_adaptation.rest_day_kcal}`;
    document.getElementById("waterInfo").textContent = d.hydration_and_electrolytes.water_ml_per_day + " мл";
    document.getElementById("saltInfo").textContent = "Соль: ~" + d.hydration_and_electrolytes.salt_g_per_day + " г/день";
    document.getElementById("scheduleCoachTip").textContent = d.schedule_adaptation.coach_tip;

    renderSampleMenu();
    _syncGoalCardsUI();
}


let activeMenuVariant = 1;

function setMenuVariant(v) {
    activeMenuVariant = v;
    const b1 = document.getElementById("menuVar1Btn");
    const b2 = document.getElementById("menuVar2Btn");
    if (b1 && b2) {
        b1.style.borderColor = v === 1 ? "#fbbf24" : "#334155";
        b1.style.background = v === 1 ? "rgba(251,191,36,0.2)" : "#0f172a";
        b1.style.color = v === 1 ? "#fef3c7" : "#94a3b8";
        b2.style.borderColor = v === 2 ? "#fbbf24" : "#334155";
        b2.style.background = v === 2 ? "rgba(251,191,36,0.2)" : "#0f172a";
        b2.style.color = v === 2 ? "#fef3c7" : "#94a3b8";
    }
    renderSampleMenu();
}

function renderSampleMenu() {
    const list = document.getElementById("sampleMenuList");
    if (!list) return;

    const dir = _wvGoalState?.direction || "bulk";
    const step = parseInt(_wvGoalState?.intensity) || 1;
    const m = _computeGoalMetrics(dir, step);
    const kcal = m.kcal || 2200;

    const ratio = Math.max(0.65, Math.min(2.3, kcal / 2000.0));
    const round10 = (v, minV) => Math.max(Math.round((v * ratio) / 10) * 10, minV);
    const round5 = (v, minV) => Math.max(Math.round((v * ratio) / 5) * 5, minV);

    let dynamicMenu = [];

        if (dir === "cut") {
        const isFemale = _wvProfile?.gender === "female";
        const dryMult = step <= 2 ? 1.0 : (step === 3 ? 0.88 : 0.78);

        const wheyG = isFemale ? 25 : 30;
        const eggsLabel = isFemale
            ? `2 варёных яйца + ${wheyG} г сывороточного протеина`
            : (step <= 3 ? `2 варёных яйца + ${wheyG} г сывороточного протеина` : `1 яйцо, 2 белка + ${wheyG} г сывороточного протеина`);
        const curdFat = isFemale ? (step <= 3 ? "5%" : "2–5%") : (step <= 2 ? "2–5%" : (step === 3 ? "2%" : "0–1.8%"));

        const oatsDry = round5((isFemale ? 50 : 65) * dryMult, 30);
        const oatsCooked = Math.round(oatsDry * 3.0);
        const buckDry = round5((isFemale ? 50 : 65) * dryMult, 30);
        const buckCooked = Math.round(buckDry * 2.7);
        const riceDry = round5((isFemale ? 50 : 65) * dryMult, 30);
        const riceCooked = Math.round(riceDry * 2.7);

        const meatG = round10(isFemale ? (step >= 4 ? 145 : 130) : (step >= 4 ? 185 : 165), 110);
        const fishG = round10(isFemale ? (step >= 4 ? 155 : 140) : (step >= 4 ? 195 : 175), 120);
        const curdG = round10(isFemale ? 140 : 160, 110);

        const fruitNote = (isFemale || step <= 2) ? " + зелёное яблоко или ягоды" : " + огурец и зелень";
        const healthyFatNote = isFemale ? " + 15 г орехов или 1 ч.л. оливкового масла" : (step <= 3 ? " + 15 г миндаля" : "");

        dynamicMenu = activeMenuVariant === 2 ? [
            { meal: "Завтрак", kcal: Math.round(kcal * 0.24), items: `Гречка или рисовая каша на воде (${buckDry} г сухой / ${buckCooked} г готовой) + сывороточный протеин (${wheyG} г) + ${(isFemale || step <= 2) ? "ягоды" : "корица"}` },
            { meal: "Обед", kcal: Math.round(kcal * 0.32), items: `Булгур или гречка (${buckDry} г сухой / ${buckCooked} г готовой) + филе индейки (${meatG} г) + овощи (200 г)${healthyFatNote}` },
            { meal: "Полдник", kcal: Math.round(kcal * 0.15), items: `Греческий йогурт ${isFemale ? "2–4%" : "2%"} (${isFemale ? 170 : 200} мл)${fruitNote}` },
            { meal: "Ужин", kcal: Math.round(kcal * 0.21), items: `Треска, хек, кальмар или куриная грудка (${fishG} г) + брокколи / свежие овощи (220 г)` },
            { meal: "На ночь (сон и ЦНС)", kcal: Math.round(kcal * 0.08), items: `Мягкий творог ${curdFat} (${isFemale ? 120 : 140} г) или казеиновый протеин (${wheyG} г на воде) за 40 мин до сна` }
        ] : [
            { meal: "Завтрак", kcal: Math.round(kcal * 0.24), items: `Овсянка на воде (${oatsDry} г сухой / ${oatsCooked} г готовой) + ${eggsLabel}` },
            { meal: "Обед", kcal: Math.round(kcal * 0.32), items: `Бурый или белый рис (${riceDry} г сухого / ${riceCooked} г готового) + куриная грудка (${meatG} г) + овощи (200 г)${healthyFatNote}` },
            { meal: "Полдник", kcal: Math.round(kcal * 0.15), items: `Творог ${curdFat} (${curdG} г)${fruitNote}` },
            { meal: "Ужин", kcal: Math.round(kcal * 0.21), items: `Запечённая белая рыба или индейка (${fishG} г) + стручковая фасоль или салат (220 г)` },
            { meal: "На ночь (сон и ЦНС)", kcal: Math.round(kcal * 0.08), items: `Казеиновый протеин (${wheyG} г на воде) — медленный белок для защиты мышц и спокойного сна` }
        ];
            } else if (dir === "hold") {
        // ПОДДЕРЖАНИЕ / РЕКОМПОЗИЦИЯ: сбалансированный рацион
        const oatsDry = round5(65, 45);
        const oatsCooked = Math.round(oatsDry * 3.0);
        const riceDry = round5(75, 50);
        const riceCooked = Math.round(riceDry * 2.7);
        const pastaDry = round5(75, 50);
        const pastaCooked = Math.round(pastaDry * 2.5);
        const potatoG = round10(230, 150);
        const meatG = round10(160, 110);
        const curdG = round10(170, 120);

        dynamicMenu = activeMenuVariant === 2 ? [
            { meal: "Завтрак", kcal: Math.round(kcal * 0.25), items: `Омлет из 3 целых яиц с зеленью + 2 тоста из цельнозернового хлеба + сыр 20 г` },
            { meal: "Обед", kcal: Math.round(kcal * 0.33), items: `Макароны твёрдых сортов (${pastaDry} г сухих / ${pastaCooked} г готовых) + индейка (${meatG} г) + салат` },
            { meal: "Полдник", kcal: Math.round(kcal * 0.15), items: `Греческий йогурт 4% (220 мл) + банан или горсть орехов (20 г)` },
            { meal: "Ужин", kcal: Math.round(kcal * 0.20), items: `Куриное филе или рыба (${Math.max(meatG - 15, 100)} г) + запечённый картофель (${potatoG} г) + овощи` },
            { meal: "На ночь (сон и ЦНС)", kcal: Math.round(kcal * 0.07), items: `Казеиновый протеин (30 г на воде) — медленный белок для восстановления мышц и спокойного сна` }
        ] : [
            { meal: "Завтрак", kcal: Math.round(kcal * 0.25), items: `Овсянка (${oatsDry} г сухой / ${oatsCooked} г готовой) + 3 варёных яйца + ягоды` },
            { meal: "Обед", kcal: Math.round(kcal * 0.33), items: `Рис или гречка (${riceDry} г сухой / ${riceCooked} г готовой) + куриная грудка (${meatG} г) + салат` },
            { meal: "Полдник", kcal: Math.round(kcal * 0.15), items: `Творог 5% (${curdG} г) + яблоко или киви` },
            { meal: "Ужин", kcal: Math.round(kcal * 0.20), items: `Запечённая рыба или нежирная говядина (${Math.max(meatG - 15, 100)} г) + тушёные овощи (180 г)` },
            { meal: "На ночь (сон и ЦНС)", kcal: Math.round(kcal * 0.07), items: `Казеиновый протеин (30 г на воде) — медленный белок для защиты мышц и спокойного сна` }
        ];
    } else {
        // НАБОР МАССЫ (1..5)
        const isHeavyBulk = step >= 4;
        const eggsCount = isHeavyBulk ? 4 : 3;
        const curdFat = isHeavyBulk ? "5–9%" : "5%";
        const nutsG = isHeavyBulk ? 30 : 20;

        const oatsDry = round5(80, 55);
        const oatsCooked = Math.round(oatsDry * 3.0);
        const riceDry = round5(95, 65);
        const riceCooked = Math.round(riceDry * 2.7);
        const pastaDry = round5(95, 65);
        const pastaCooked = Math.round(pastaDry * 2.5);
        const potatoG = round10(280, 180);
        const meatG = round10(170, 120);
        const curdG = round10(190, 130);

        dynamicMenu = activeMenuVariant === 2 ? [
            { meal: "Завтрак", kcal: Math.round(kcal * 0.25), items: `Омлет из ${eggsCount} целых яиц + 2 тоста с сыром (30 г) + банан и ${nutsG} г орехов` },
            { meal: "Обед", kcal: Math.round(kcal * 0.33), items: `Макароны твёрдых сортов (${pastaDry} г сухих / ${pastaCooked} г готовых) + говядина или индейка (${meatG} г) + овощи` },
            { meal: "Полдник", kcal: Math.round(kcal * 0.15), items: `${isHeavyBulk ? "Протеин / гейнер на молоке (300 мл)" : "Сывороточный протеин или кефир (250 мл)"} + банан + хлебцы / овсяное печенье` },
            { meal: "Ужин", kcal: Math.round(kcal * 0.20), items: `Куриное филе или красная рыба (${Math.max(meatG - 10, 110)} г) + картофель (${potatoG} г) + салат с оливковым маслом` },
            { meal: "На ночь (сон и ЦНС)", kcal: Math.round(kcal * 0.07), items: `Казеиновый протеин (30 г на воде) — медленный белок для ночного анаболизма и сна` }
        ] : [
            { meal: "Завтрак", kcal: Math.round(kcal * 0.25), items: `Овсянка (${oatsDry} г сухой / ${oatsCooked} г готовой) + ${eggsCount} целых яйца + банан и орехи (${nutsG} г)` },
            { meal: "Обед", kcal: Math.round(kcal * 0.33), items: `Рис или гречка (${riceDry} г сухой / ${riceCooked} г готовой) + куриная грудка (${meatG} г) + свежий салат` },
            { meal: "Полдник", kcal: Math.round(kcal * 0.15), items: `Творог ${curdFat} (${curdG} г) с мёдом/ягодами + банан` },
            { meal: "Ужин", kcal: Math.round(kcal * 0.20), items: `Нежирная говядина или рыба (${Math.max(meatG - 10, 110)} г) + гречка/рис (${Math.round(riceDry * 0.65)} г сухой / ${Math.round(riceDry * 0.65 * 2.7)} г готовой) + овощи` },
            { meal: "На ночь (сон и ЦНС)", kcal: Math.round(kcal * 0.07), items: `Казеиновый протеин (30 г на воде) — медленный белок для защиты мышц и спокойного сна` }
        ];
    }

        const effStates = _getEffectiveMealStates();
    list.innerHTML = "";
    dynamicMenu.forEach((item, idx) => {
        const isDone = Boolean(effStates[idx]);
        const row = document.createElement("div");
        row.className = "meal-row";
        row.style.cssText = isDone
            ? "display:flex; align-items:center; justify-content:space-between; gap:10px; border-color:rgba(0,255,136,0.42); background:rgba(16,185,129,0.08); transition:all 0.2s ease;"
            : "display:flex; align-items:center; justify-content:space-between; gap:10px; transition:all 0.2s ease;";

        const btnStyle = isDone
            ? "background:linear-gradient(135deg,#00ff88,#10b981); color:#04130d; border:1px solid #00ff88; box-shadow:0 0 12px rgba(0,255,136,0.35);"
            : "background:#0b1120; color:#475569; border:1px solid #263248;";

        row.innerHTML =
            `<div style="flex:1; min-width:0;">` +
            `<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">` +
            `<strong style="color:${isDone ? "#6ee7b7" : "#e2e8f0"}; font-size:13px;">${item.meal}</strong>` +
            `<span class="badge" style="white-space:nowrap; font-size:10.5px;">${item.kcal} ккал</span>` +
            `</div>` +
            `<div style="font-size:12px; color:${isDone ? "#a7f3d0" : "#94a3b8"}; margin-top:3px; opacity:${isDone ? "0.88" : "1"};">${item.items}</div>` +
            `</div>` +
            `<button type="button" title="Отметить приём пищи" onclick="if(navigator.vibrate)navigator.vibrate(15); toggleMealDone(${idx});" ` +
            `onmousedown="this.style.transform='scale(0.9)'" onmouseup="this.style.transform='scale(1)'" ` +
            `style="width:32px; height:32px; flex-shrink:0; border-radius:10px; display:flex; align-items:center; justify-content:center; font-size:15px; font-weight:900; cursor:pointer; transition:all 0.18s ease; ${btnStyle}">` +
            `✓</button>`;
        list.appendChild(row);
    });
}






function _refreshDynamicEnergyHint() {
    const tipEl = document.getElementById("scheduleCoachTip");
    if (!tipEl || !currentNutritionPlan) return;
    const baseTip = currentNutritionPlan.schedule_adaptation?.coach_tip || "";
    if (!Array.isArray(allWorkoutsCache) || allWorkoutsCache.length === 0) {
        tipEl.textContent = baseTip;
        return;
    }
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    const byDay = {};
    allWorkoutsCache.forEach(w => {
        if (!w.created_at) return;
        const dt = new Date(w.created_at);
        if (dt >= weekAgo) {
            const k = dt.toLocaleDateString("sv-SE");
            if (!byDay[k]) byDay[k] = [];
            byDay[k].push(w);
        }
    });
    const daysKeys = Object.keys(byDay);
    if (daysKeys.length === 0) {
        tipEl.textContent = baseTip;
        return;
    }
    let totalBurn7d = 0;
    daysKeys.forEach(k => { totalBurn7d += estimateWorkoutKcal(byDay[k]); });
    const avgDailyBurn = Math.round(totalBurn7d / 7);
    const plannedBonus = currentNutritionPlan.daily_workout_bonus_kcal || 220;
    const diff = avgDailyBurn - plannedBonus;

    if (diff > 90) {
        const extra = Math.round(diff / 50) * 50;
        tipEl.innerHTML = `${baseTip}<div style="margin-top:8px; padding:7px 9px; border-radius:8px; background:rgba(251,191,36,0.12); border:1px solid rgba(251,191,36,0.35); color:#fde68a;">⚡ <strong>Энергобаланс за 7 дней (${daysKeys.length} трен.):</strong> фактический расход выше расчётного примерно на <strong>+${extra} ккал/день</strong>. Добавь порцию сложных углеводов или белка в рацион либо сократи объём подходов.</div>`;
    } else {
        tipEl.textContent = baseTip;
    }
}

const MEAL_SCHEDULE_TIMES = [9.0, 13.5, 16.5, 19.5, 22.0];

function _getMealOverridesToday() {
    const todayIso = new Date().toLocaleDateString("sv-SE");
    try {
        return JSON.parse(localStorage.getItem(`wv_meal_overrides_${todayIso}`) || "{}");
    } catch (e) {
        return {};
    }
}

function _getEffectiveMealStates() {
    const now = new Date();
    const hour = now.getHours() + now.getMinutes() / 60;
    const overrides = _getMealOverridesToday();
    return MEAL_SCHEDULE_TIMES.map((at, idx) => {
        if (Object.prototype.hasOwnProperty.call(overrides, idx)) return Boolean(overrides[idx]);
        return hour >= at;
    });
}

async function toggleMealDone(idx) {
    const todayIso = new Date().toLocaleDateString("sv-SE");
    const currentStates = _getEffectiveMealStates();
    const overrides = _getMealOverridesToday();
    overrides[idx] = !currentStates[idx];
    localStorage.setItem(`wv_meal_overrides_${todayIso}`, JSON.stringify(overrides));

    checkedMealsSet = new Set();
    _getEffectiveMealStates().forEach((val, i) => { if (val) checkedMealsSet.add(i); });
    renderSampleMenu();

    if (!currentNutritionPlan) return;
    let consumed = 0;
    const rows = document.querySelectorAll("#sampleMenuList .meal-row");
    rows.forEach((row, i) => {
        if (checkedMealsSet.has(i)) {
            const mKcal = (row.querySelector(".badge")?.textContent || "").match(/(\d+)\s*ккал/i);
            consumed += mKcal ? parseInt(mKcal[1], 10) : 0;
        }
    });

    const m = _computeGoalMetrics(_wvGoalState?.direction || "bulk", parseInt(_wvGoalState?.intensity) || 1);

    await fetch("/nutrition/logs", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
            log_date: todayIso,
            target_kcal: m.kcal || currentNutritionPlan.daily_target.calories_kcal,
            consumed_kcal: consumed,
            protein_g: m.prot || currentNutritionPlan.daily_target.protein_g,
            fats_g: m.fat || currentNutritionPlan.daily_target.fats_g,
            carbs_g: m.carbs || currentNutritionPlan.daily_target.carbs_g,
            weight_kg: _getLatestWeightValue(),
            checked_meals_json: JSON.stringify(Array.from(checkedMealsSet))
        })
    });
    const badge = document.getElementById("nutritionSyncBadge");
    if (badge) {
        badge.textContent = `✓ Сохранено (${consumed} ккал)`;
        setTimeout(() => { badge.textContent = ""; }, 2200);
    }
}




let allWorkoutsCache = [];
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth();
let selectedDateStr = new Date().toLocaleDateString("sv-SE");

function changeCalMonth(delta) {
    calMonth += delta;
    if (calMonth < 0) { calMonth = 11; calYear--; }
    else if (calMonth > 11) { calMonth = 0; calYear++; }
    renderCalendar();
}

function selectCalDay(dateStr) {
    selectedDateStr = dateStr;
    renderCalendar();
    renderCalDayDetails(dateStr);
}

function isBodyweightExerciseName(name) {
    const low = String(name || "").toLowerCase();
    return ["подтягив", "брусь", "отжиман", "выход"].some(k => low.includes(k));
}

function isSquatBodyweightName(name) {
    const low = String(name || "").toLowerCase();
    const isSquat = ["присед", "выпад"].some(k => low.includes(k));
    const hasIron = ["штанг", "гантел", "гир", "тренаж", "смит", "гакк", "гоблет"].some(k => low.includes(k));
    return isSquat && !hasIron;
}

function hasResistanceBandName(name) {
    const low = String(name || "").toLowerCase();
    return ["резинк", "эспандер", "жгут"].some(k => low.includes(k));
}

function getEffectiveExerciseWeight(name, extraWeight) {
    const wt = parseFloat(extraWeight) || 0;
    const bw = typeof _getLatestWeightValue === "function" ? _getLatestWeightValue() : (parseFloat(_wvProfile?.weight) || 0);
    const bandBonus = hasResistanceBandName(name) ? 15 : 0;
    if (isBodyweightExerciseName(name)) {
        return Math.round((bw + wt + bandBonus) * 10) / 10;
    }
    if (isSquatBodyweightName(name)) {
        return Math.round((bw * 0.75 + wt + bandBonus) * 10) / 10;
    }
    return Math.round((wt + bandBonus) * 10) / 10;
}

function formatExerciseWeightLabel(name, extraWeight) {
    const wt = parseFloat(extraWeight) || 0;
    const hasBand = hasResistanceBandName(name);
    if (isBodyweightExerciseName(name) || isSquatBodyweightName(name)) {
        const parts = ["СВ"];
        if (hasBand) parts.push("резинка");
        if (wt > 0) parts.push(`${wt} кг`);
        return parts.join(" + ");
    }
    if (hasBand) {
        return wt > 0 ? `резинка + ${wt} кг` : `резинка (~15 кг)`;
    }
    return `${wt} кг`;
}



function estimateWorkoutKcal(items) {
    if (!items || items.length === 0) return 0;
    let totalSets = 0;
    let totalReps = 0;
    let weightedTonnage = 0;
    items.forEach(w => {
        const s = w.sets || 1;
        const r = w.reps || 1;
        const wt = w.weight || 0;
        const low = (w.exercise_name || "").toLowerCase();
        const isBodyweight = isBodyweightExerciseName(w.exercise_name) || isSquatBodyweightName(w.exercise_name);
        totalSets += s;
        totalReps += s * r;
        const effWt = getEffectiveExerciseWeight(w.exercise_name, wt);
        weightedTonnage += (s * r * effWt) * (isBodyweight ? 0.45 : 1.0);

    });
    const kcal = 45 + (weightedTonnage * 0.042) + (totalReps * 0.55) + (totalSets * 3.5);
    return Math.round(kcal);
}

function renderCalendar() {
    const grid = document.getElementById("calendarGrid");
    const title = document.getElementById("calMonthTitle");
    if (!grid || !title) return;

    const monthsRu = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
    title.textContent = `${monthsRu[calMonth]} ${calYear}`;

    const workoutsByDate = {};
    allWorkoutsCache.forEach(w => {
        if (!w.created_at) return;
        const dKey = new Date(w.created_at).toLocaleDateString("sv-SE");
        if (!workoutsByDate[dKey]) workoutsByDate[dKey] = [];
        workoutsByDate[dKey].push(w);
    });

    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const startOffset = firstDay === 0 ? 6 : firstDay - 1;
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const todayStr = new Date().toLocaleDateString("sv-SE");

    let monthWorkoutsCount = 0;
    let monthTotalKcal = 0;

    grid.innerHTML = "";
    for (let i = 0; i < startOffset; i++) {
        grid.innerHTML += `<div></div>`;
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const dStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const dayItems = workoutsByDate[dStr];
        const hasWorkout = Boolean(dayItems);
        const schedMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
        const plannedDate = localStorage.getItem("wv_plan_date") || "";
        const isPlanned = !hasWorkout && ((Array.isArray(schedMap[dStr]) && schedMap[dStr].length > 0) || (workoutPlan.length > 0 && dStr === plannedDate));

        const isSelected = dStr === selectedDateStr;
                const isToday = dStr === todayStr;

        if (hasWorkout) {
            monthWorkoutsCount++;
            monthTotalKcal += estimateWorkoutKcal(dayItems);
        }

        let bg = "#0f172a";
        let border = isToday ? "1px solid #38bdf8" : "1px solid #1e293b";
        let color = "#94a3b8";

        if (hasWorkout) {
            bg = "rgba(52, 211, 153, 0.16)";
            border = isSelected ? "2px solid #34d399" : "1px solid rgba(52, 211, 153, 0.5)";
            color = "#34d399";
        } else if (isPlanned) {
            bg = "rgba(168, 85, 247, 0.20)";
            border = isSelected ? "2px solid #c084fc" : "1px solid rgba(168, 85, 247, 0.55)";
            color = "#d8b4fe";
        } else if (isSelected) {
            bg = "rgba(56, 189, 248, 0.18)";
            border = "2px solid #38bdf8";
            color = "#fff";
        }

        const dot = hasWorkout
            ? `<div style="width:5px; height:5px; border-radius:50%; background:#34d399; margin:2px auto 0;"></div>`
            : (isPlanned
                ? `<div style="width:5px; height:5px; border-radius:50%; background:#c084fc; margin:2px auto 0;"></div>`
                : `<div style="height:7px;"></div>`);

        grid.innerHTML +=
            `<button onclick="selectCalDay('${dStr}')" style="background:${bg}; border:${border}; border-radius:10px; padding:6px 2px; cursor:pointer; text-align:center; color:${color}; font-weight:${hasWorkout || isPlanned || isSelected ? '700' : '500'}; font-size:13px;">` +
            `<div>${day}</div>${dot}` +
            `</button>`;
    }




    let summaryEl = document.getElementById("calMonthSummary");
    if (!summaryEl) {
        summaryEl = document.createElement("div");
        summaryEl.id = "calMonthSummary";
        summaryEl.style.cssText = "margin-bottom:10px; padding:8px 10px; background:#0f172a; border:1px solid #1e293b; border-radius:10px; font-size:12px; color:#cbd5e1; display:flex; flex-wrap:wrap; justify-content:space-between; gap:6px;";
        grid.parentNode.insertBefore(summaryEl, grid.previousElementSibling);
    }
    const avgKcal = monthWorkoutsCount > 0 ? Math.round(monthTotalKcal / monthWorkoutsCount) : 0;
    summaryEl.innerHTML =
        `<span>Тренировок в месяце: <strong style="color:#34d399;">${monthWorkoutsCount}</strong></span>` +
        `<span>Расход: <strong style="color:#fbbf24;">~${monthTotalKcal} ккал</strong> (ср. <strong>~${avgKcal} ккал</strong>/трен.)</span>`;
}

let calEditMode = false;
let calEditDate = "";
let calEditItems = [];
let draggedCalEditIdx = null;

function startCalDayEdit(dateStr) {
    const dayItems = allWorkoutsCache
        .filter(w => w.created_at && new Date(w.created_at).toLocaleDateString("sv-SE") === dateStr)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || a.id - b.id);
    calEditMode = true;
    calEditDate = dateStr;
    calEditItems = dayItems.map(w => ({
        name: w.exercise_name,
        sets: w.sets || 3,
        reps: w.reps || 12,
        weight: w.weight || 0
    }));
    renderCalDayDetails(dateStr);
}

function cancelCalDayEdit() {
    calEditMode = false;
    calEditDate = "";
    calEditItems = [];
    renderCalDayDetails(selectedDateStr);
}

function updateCalEditField(idx, field, val) {
    if (!calEditItems[idx]) return;
    if (field === "name") calEditItems[idx].name = String(val || "").trim();
    else if (field === "weight") calEditItems[idx].weight = parseFloat(val) || 0;
    else calEditItems[idx][field] = Math.max(1, parseInt(val, 10) || 1);
}

function removeCalEditItem(idx) {
    calEditItems.splice(idx, 1);
    renderCalDayDetails(calEditDate);
}

function reorderCalEditItems(fromIdx, toIdx) {
    if (fromIdx === null || toIdx === null || fromIdx === toIdx) return;
    const [moved] = calEditItems.splice(fromIdx, 1);
    calEditItems.splice(toIdx, 0, moved);
    renderCalDayDetails(calEditDate);
    if (navigator.vibrate) navigator.vibrate(25);
}

function handleCalEditSearch(query) {
    const box = document.getElementById("calEditAutocomplete");
    if (!box) return;
    const q = query.trim().toLowerCase();
    if (q.length < 2) {
        box.classList.add("hidden");
        box.innerHTML = "";
        return;
    }
    const matches = (allExercisesCatalog || [])
        .filter(ex => ex.name.toLowerCase().includes(q))
        .slice(0, 5);
    if (matches.length === 0) {
        box.classList.add("hidden");
        return;
    }
    box.innerHTML = matches.map(ex => {
        const safeName = ex.name.replace(/'/g, "\\'");
        return `<div class="ac-item" onclick="addCalEditExercise('${safeName}')"><span>${ex.name}</span><span style="color:#34d399; font-weight:700;">＋</span></div>`;
    }).join("");
    box.classList.remove("hidden");
}

function addCalEditExercise(customName = null) {
    const inp = document.getElementById("calEditNewExInput");
    const exName = (customName !== null ? customName : (inp ? inp.value : "")).trim();
    if (!exName) return;
    calEditItems.push({ name: exName, sets: 3, reps: 12, weight: 0 });
    renderCalDayDetails(calEditDate);
    if (navigator.vibrate) navigator.vibrate(25);
}

async function saveCalDayEdit() {
    if (!calEditDate) return;
    const cleanItems = calEditItems
        .filter(it => (it.name || "").trim().length > 0)
        .map(it => ({
            exercise_name: it.name.trim(),
            sets: Math.max(1, parseInt(it.sets, 10) || 1),
            reps: Math.max(1, parseInt(it.reps, 10) || 1),
            weight: parseFloat(it.weight) || 0
        }));

    const res = await fetch("/workouts/day/" + calEditDate, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ items: cleanItems })
    });
    if (res.ok) {
        calEditMode = false;
        calEditItems = [];
        await Promise.all([loadSupport(), loadNutrition(), loadAnalytics()]);
        if (navigator.vibrate) navigator.vibrate([30, 30, 30]);
    }
}
function renderCalDayDetails(dateStr) {
    const box = document.getElementById("calDayDetails");
    if (!box) return;

    if (calEditMode && calEditDate !== dateStr) {
        calEditMode = false;
        calEditItems = [];
    }

    const parts = dateStr.split("-");
    const niceDate = `${parts[2]}.${parts[1]}.${parts[0]}`;

    if (calEditMode && calEditDate === dateStr) {
        box.innerHTML =
            `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">` +
            `<strong style="color:#38bdf8;">✏️ Редактирование за ${niceDate}</strong>` +
            `<button type="button" onclick="cancelCalDayEdit()" style="background:none; border:1px solid #334155; color:#94a3b8; border-radius:8px; padding:4px 9px; font-size:11px; cursor:pointer;">Отмена</button>` +
            `</div>` +
            `<div id="calEditRowsContainer"></div>` +
            `<div style="margin-top:10px; padding-top:10px; border-top:1px solid #1e293b;">` +
            `<div style="display:flex; gap:6px; align-items:center;">` +
            `<input type="text" id="calEditNewExInput" placeholder="+ Добавить упражнение (поиск или своё)..." oninput="handleCalEditSearch(this.value)" style="margin:0; padding:8px 10px; font-size:12.5px; flex:1;">` +
            `<button type="button" onclick="addCalEditExercise()" class="icon-btn" style="background:rgba(52,211,153,0.16); border-color:#34d399; color:#34d399; min-width:38px; min-height:36px;">＋</button>` +
            `</div>` +
            `<div id="calEditAutocomplete" class="autocomplete-box hidden" style="margin-top:4px;"></div>` +
            `</div>` +
            `<div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:10px;">` +
            `<button type="button" onclick="saveCalDayEdit()" class="btn-primary btn-green" style="padding:9px; font-size:12.5px; min-height:38px;">✓ Сохранить изменения</button>` +
            `<button type="button" onclick="cancelCalDayEdit()" class="btn-primary" style="background:#1e293b; color:#cbd5e1; padding:9px; font-size:12.5px; min-height:38px;">Отменить</button>` +
            `</div>`;

        const rowsWrap = document.getElementById("calEditRowsContainer");
        if (calEditItems.length === 0) {
            rowsWrap.innerHTML = `<div style="font-size:12px; color:#94a3b8; padding:6px 0;">Список пуст. Добавь упражнение ниже или нажми «Сохранить», чтобы очистить день.</div>`;
        } else {
            calEditItems.forEach((item, idx) => {
                const row = document.createElement("div");
                row.className = "plan-row cal-edit-row";
                row.dataset.calEditIdx = idx;
                row.draggable = true;
                row.style.cssText = "flex-direction:column; align-items:stretch; gap:8px; padding:9px 10px; margin-top:6px; transition:border-color 0.15s ease;";

                row.addEventListener("dragstart", () => { draggedCalEditIdx = idx; row.style.opacity = "0.55"; });
                row.addEventListener("dragend", () => { row.style.opacity = "1"; draggedCalEditIdx = null; });
                row.addEventListener("dragover", (e) => { e.preventDefault(); row.style.borderColor = "#38bdf8"; });
                row.addEventListener("dragleave", () => { row.style.borderColor = ""; });
                row.addEventListener("drop", (e) => { e.preventDefault(); row.style.borderColor = ""; reorderCalEditItems(draggedCalEditIdx, idx); });

                row.innerHTML =
                    `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">` +
                    `<span class="cal-drag-handle" title="Потяни, чтобы поменять местами" style="cursor:grab; touch-action:none; color:#64748b; font-size:18px; padding:2px 4px; user-select:none;">⠿</span>` +
                    `<input type="text" value="${escapeHtml(item.name)}" onchange="updateCalEditField(${idx}, 'name', this.value)" style="margin:0; padding:6px 8px; font-size:13px; font-weight:700; flex:1;">` +
                    `<button type="button" onclick="removeCalEditItem(${idx})" class="icon-btn" style="color:#fb7185; min-width:30px; min-height:30px;">✕</button>` +
                    `</div>` +
                    `<div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px; padding-left:26px;">` +
                    `<div><span style="font-size:10px; color:#94a3b8;">Подходы</span><input type="number" value="${item.sets}" min="1" style="margin:0; padding:5px 6px; font-size:12.5px;" onchange="updateCalEditField(${idx}, 'sets', this.value)"></div>` +
                    `<div><span style="font-size:10px; color:#94a3b8;">Повторы</span><input type="number" value="${item.reps}" min="1" style="margin:0; padding:5px 6px; font-size:12.5px;" onchange="updateCalEditField(${idx}, 'reps', this.value)"></div>` +
                    `<div><span style="font-size:10px; color:#94a3b8;">Вес (кг)</span><input type="number" step="0.5" value="${item.weight}" min="0" style="margin:0; padding:5px 6px; font-size:12.5px;" onchange="updateCalEditField(${idx}, 'weight', this.value)"></div>` +
                    `</div>`;
                const handle = row.querySelector(".cal-drag-handle");
                handle.addEventListener("touchstart", () => {
                    draggedCalEditIdx = idx;
                    row.style.opacity = "0.65";
                    row.style.borderColor = "#38bdf8";
                    if (navigator.vibrate) navigator.vibrate(20);
                }, { passive: true });
                handle.addEventListener("touchmove", (e) => {
                    if (draggedCalEditIdx === null) return;
                    const touch = e.touches[0];
                    const targetEl = document.elementFromPoint(touch.clientX, touch.clientY)?.closest(".cal-edit-row");
                    document.querySelectorAll(".cal-edit-row").forEach(el => { if (el !== row) el.style.borderColor = ""; });
                    if (targetEl && targetEl !== row) targetEl.style.borderColor = "#34d399";
                }, { passive: true });
                handle.addEventListener("touchend", (e) => {
                    row.style.opacity = "1";
                    row.style.borderColor = "";
                    if (draggedCalEditIdx === null) return;
                    const touch = e.changedTouches[0];
                    const targetEl = document.elementFromPoint(touch.clientX, touch.clientY)?.closest(".cal-edit-row");
                    document.querySelectorAll(".cal-edit-row").forEach(el => { el.style.borderColor = ""; });
                    const targetIdx = targetEl ? parseInt(targetEl.dataset.calEditIdx, 10) : null;
                    const from = draggedCalEditIdx;
                    draggedCalEditIdx = null;
                    if (targetIdx !== null && !Number.isNaN(targetIdx)) reorderCalEditItems(from, targetIdx);
                });

                rowsWrap.appendChild(row);
            });
        }
        return;
    }

    const dayItems = allWorkoutsCache
        .filter(w => w.created_at && new Date(w.created_at).toLocaleDateString("sv-SE") === dateStr)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || a.id - b.id);

    if (dayItems.length === 0) {
        const schedMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
        const plannedDate = localStorage.getItem("wv_plan_date") || "";
        const schedItems = (Array.isArray(schedMap[dateStr]) && schedMap[dateStr].length > 0)
            ? schedMap[dateStr]
            : ((workoutPlan.length > 0 && dateStr === plannedDate) ? workoutPlan : []);
        if (schedItems.length > 0) {
            let planHtml = "";
            schedItems.forEach((p, idx) => {
                planHtml +=
                    `<div style="display:flex; justify-content:space-between; padding:5px 0; border-bottom:1px solid #1e293b; font-size:12px;">` +
                    `<span style="color:#e2e8f0;"><strong>${idx + 1}. ${p.name}</strong></span>` +
                    `<span style="color:#c084fc;">${p.sets || 3}×${p.reps || 12} • ${formatExerciseWeightLabel(p.name, p.weight)} </span>` +
                    `</div>`;
            });
            box.innerHTML =
                `<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">` +
                `<strong style="color:#c084fc;">Запланировано на ${niceDate}</strong>` +
                `<span class="badge" style="background:rgba(168,85,247,0.18); color:#d8b4fe;">План (${schedItems.length} поз.)</span>` +
                `</div>` +
                planHtml +
                `<button onclick="loadScheduledToToday('${dateStr}')" class="btn-primary" style="margin-top:10px; padding:8px; font-size:12px; background:linear-gradient(135deg,#9333ea,#6366f1);">Загрузить в «План тренировки» на сегодня</button>`;
            return;
        }

        box.innerHTML =
            `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">` +
            `<strong style="color:#38bdf8;">${niceDate}</strong>` +
            `<div style="display:flex; align-items:center; gap:6px;">` +
            `<span class="badge" style="background:rgba(148,163,184,0.15); color:#cbd5e1;">День отдыха</span>` +
            `<button type="button" onclick="startCalDayEdit('${dateStr}')" style="background:#1e293b; border:1px solid #334155; color:#38bdf8; border-radius:8px; padding:4px 8px; font-size:11px; font-weight:600; cursor:pointer;">＋ Добавить</button>` +
            `</div>` +
            `</div>` +
            `<div style="color:#94a3b8; font-size:12px;">В этот день силовых записей нет — организм восстанавливал мышцы, связки и ЦНС (протокол Zero-Shame).</div>`;
        return;
    }

    let totalTon = 0;
    let rowsHtml = "";
    dayItems.forEach(w => {
        const effWt = getEffectiveExerciseWeight(w.exercise_name, w.weight);
        const wtLabel = formatExerciseWeightLabel(w.exercise_name, w.weight);
        const ton = Math.round(w.sets * w.reps * effWt * 10) / 10;
        totalTon += ton;
        rowsHtml +=
            `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; padding:5px 0; border-bottom:1px solid #1e293b; font-size:12px;">` +
            `<span style="color:#e2e8f0; flex:1;"><strong>${w.exercise_name}</strong></span>` +
            `<span style="color:#34d399;">${w.sets}×${w.reps} • ${wtLabel}</span>` +

            `<button onclick="deleteCalWorkout(${w.id})" title="Удалить запись" style="background:none; border:none; color:#fb7185; cursor:pointer; font-size:13px; padding:2px 4px;">✕</button>` +
            `</div>`;
    });

    const burnedKcal = estimateWorkoutKcal(dayItems);

    box.innerHTML =
        `<div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:6px; margin-bottom:8px;">` +
        `<strong style="color:#34d399;">Тренировка за ${niceDate}</strong>` +
        `<div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">` +
        `<span class="badge" style="background:rgba(251,191,36,0.16); color:#fbbf24;">🔥 ~${burnedKcal} ккал</span>` +
        `<span class="badge" style="background:rgba(52,211,153,0.18); color:#34d399;">Тоннаж: ${Math.round(totalTon * 10) / 10} кг</span>` +
        `<button type="button" onclick="startCalDayEdit('${dateStr}')" style="background:rgba(56,189,248,0.15); border:1px solid #38bdf8; color:#7dd3fc; border-radius:8px; padding:4px 9px; font-size:11px; font-weight:700; cursor:pointer;">✏️ Редактировать</button>` +
        `</div>` +
        `</div>` +
        rowsHtml;
}




async function loadAnalytics() {
    const [recRes, histRes] = await Promise.all([
        fetch("/workouts/records", { headers: authHeaders() }),
        fetch("/workouts/", { headers: authHeaders() })
    ]);

    if (recRes.ok) {
        const recData = await recRes.json();
        const recBody = document.getElementById("recordsTableBody");
        if (recBody) {
            recBody.innerHTML = "";
            const sorted = (recData.records || []).sort((a, b) => (b.max_weight_kg - a.max_weight_kg) || (b.max_reps - a.max_reps));
            if (sorted.length === 0) {
                recBody.innerHTML = '<tr><td colspan="4" style="color:#64748b;">Пока нет записей</td></tr>';
            } else {
                sorted.forEach(r => {
                    recBody.innerHTML +=
                        `<tr>` +
                        `<td><strong>${r.exercise_name}</strong></td>` +
                        `<td class="num-accent">${r.max_weight_kg} кг</td>` +
                        `<td class="num-green">${r.max_reps}</td>` +
                        `<td>${r.total_sessions}</td>` +
                        `</tr>`;
                });
            }
        }
    }

    if (histRes.ok) {
        const histData = await histRes.json();
        allWorkoutsCache = histData.workouts || [];
        renderAnalyticsCards(allWorkoutsCache);

        const weekAgo = new Date();
        weekAgo.setDate(weekAgo.getDate() - 7);
        const uniqueDays7 = new Set(
            allWorkoutsCache
                .filter(w => w.created_at && new Date(w.created_at) >= weekAgo)
                .map(w => new Date(w.created_at).toLocaleDateString("sv-SE"))
        );
        const streakEl = document.getElementById("weeklyStreakVal");
        if (streakEl) streakEl.textContent = `${uniqueDays7.size} / 4`;

        if (typeof _refreshDynamicEnergyHint === "function") {
            _refreshDynamicEnergyHint();
        }
        renderCalendar();
        renderCalDayDetails(selectedDateStr);


        const histBody = document.getElementById("historyTableBody");
        if (histBody) {
            histBody.innerHTML = "";
            const recent = allWorkoutsCache.slice(0, 15);
            if (recent.length === 0) {
                histBody.innerHTML = '<tr><td colspan="5" style="color:#64748b;">Журнал пуст</td></tr>';
            } else {
                recent.forEach(w => {
                    const dt = w.created_at ? new Date(w.created_at).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" }) : "—";
                    const effWt = getEffectiveExerciseWeight(w.exercise_name, w.weight);
                    const wtLabel = formatExerciseWeightLabel(w.exercise_name, w.weight);
                    const ton = Math.round(w.sets * w.reps * effWt * 10) / 10;
                    histBody.innerHTML +=
                        `<tr>` +
                        `<td style="color:#94a3b8;">${dt}</td>` +
                        `<td>${w.exercise_name}</td>` +
                        `<td>${w.sets} × ${w.reps}</td>` +
                        `<td class="num-accent">${wtLabel}</td>` +
                        `<td class="num-green">${ton} кг</td>` +
                        `</tr>`;

                });
            }
        }
    }
}

function loadScheduledToToday(dateStr) {
    const schedMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
    const items = schedMap[dateStr];
    if (!Array.isArray(items) || items.length === 0) return;
    workoutPlan = items.map(it => ({ ...it }));
    const dateInp = document.getElementById("workoutDateInput");
    if (dateInp) dateInp.value = dateStr;
    savePlanStorage();
    renderPlan();
    switchTab("workout");
}

async function deleteCalWorkout(workoutId) {
    const res = await fetch("/workouts/" + workoutId, { method: "DELETE", headers: authHeaders() });
    if (res.ok) {
        await Promise.all([loadSupport(), loadNutrition(), loadAnalytics()]);
    }
}


function cleanupExpiredScheduledPlans() {
    const schedMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let changed = false;
    Object.keys(schedMap).forEach(dStr => {
        if (Math.floor((today - new Date(dStr + "T00:00:00")) / 86400000) > 7) { delete schedMap[dStr]; changed = true; }
    });
    if (changed) localStorage.setItem("wv_scheduled_plans", JSON.stringify(schedMap));
    return schedMap;
}

function moveScheduledPlan(fromDateStr, toDateStr) {
    if (!toDateStr || fromDateStr === toDateStr) return;
    const schedMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
    const items = schedMap[fromDateStr];
    if (!Array.isArray(items) || items.length === 0) return;
    delete schedMap[fromDateStr];
    schedMap[toDateStr] = items;
    localStorage.setItem("wv_scheduled_plans", JSON.stringify(schedMap));
    selectedDateStr = toDateStr;
    renderCalendar();
    renderCalDayDetails(toDateStr);
}

function deleteScheduledPlan(dateStr) {
    const schedMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
    delete schedMap[dateStr];
    localStorage.setItem("wv_scheduled_plans", JSON.stringify(schedMap));
    renderCalendar();
    renderCalDayDetails(dateStr);
}

const _origRenderCalendar = renderCalendar;
renderCalendar = function() {
    cleanupExpiredScheduledPlans();
    _origRenderCalendar();
    const todayStr = new Date().toLocaleDateString("sv-SE");
    const schedMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
    const grid = document.getElementById("calendarGrid");
    if (!grid) return;
    grid.querySelectorAll("button").forEach(btn => {
        const m = (btn.getAttribute("onclick") || "").match(/selectCalDay\('(\d{4}-\d{2}-\d{2})'\)/);
        if (!m) return;
        const dStr = m[1];
        const hasWorkout = allWorkoutsCache.some(w => w.created_at && new Date(w.created_at).toLocaleDateString("sv-SE") === dStr);
        if (!hasWorkout && dStr < todayStr && Array.isArray(schedMap[dStr]) && schedMap[dStr].length > 0) {
            btn.style.background = "rgba(148, 163, 184, 0.16)";
            btn.style.border = dStr === selectedDateStr ? "2px solid #cbd5e1" : "1px solid rgba(148, 163, 184, 0.45)";
            btn.style.color = "#cbd5e1";
            const dot = btn.querySelector("div:last-child");
            if (dot) dot.style.background = "#94a3b8";
        }
    });
};

const _origRenderCalDayDetails = renderCalDayDetails;
renderCalDayDetails = function(dateStr) {
    const todayStr = new Date().toLocaleDateString("sv-SE");
    const schedMap = cleanupExpiredScheduledPlans();
    const hasWorkout = allWorkoutsCache.some(w => w.created_at && new Date(w.created_at).toLocaleDateString("sv-SE") === dateStr);
    if (!hasWorkout && dateStr < todayStr && Array.isArray(schedMap[dateStr]) && schedMap[dateStr].length > 0) {
        const box = document.getElementById("calDayDetails");
        if (!box) return;
        const pts = dateStr.split("-");
        const niceDate = pts[2] + "." + pts[1] + "." + pts[0];
        let planHtml = "";
        schedMap[dateStr].forEach((p, idx) => {
            planHtml += `<div style="display:flex; justify-content:space-between; padding:5px 0; border-bottom:1px solid #1e293b; font-size:12px;"><span style="color:#cbd5e1;"><strong>${idx + 1}. ${p.name}</strong></span><span style="color:#94a3b8;">${p.sets || 3}\u00d7${p.reps || 12} \u2022 ${p.weight || 0} \u043a\u0433</span></div>`;
        });
        box.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;"><strong style="color:#cbd5e1;">\u041f\u0440\u043e\u043f\u0443\u0449\u0435\u043d\u043d\u044b\u0439 \u043f\u043b\u0430\u043d \u043e\u0442 ${niceDate}</strong><span class="badge" style="background:rgba(148,163,184,0.2); color:#cbd5e1;">\u041f\u0440\u043e\u043f\u0443\u0449\u0435\u043d\u043e</span></div>` + planHtml + `<div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; align-items:center;"><input type="date" id="rescheduleDateInp" value="${todayStr}" min="${todayStr}" style="margin:0; padding:7px 10px; font-size:12px; flex:1; min-width:130px;"><button onclick="moveScheduledPlan('${dateStr}', document.getElementById('rescheduleDateInp').value)" class="btn-primary" style="margin:0; padding:8px 12px; font-size:12px; width:auto; background:linear-gradient(135deg,#9333ea,#6366f1);">\u041f\u0435\u0440\u0435\u043d\u0435\u0441\u0442\u0438</button><button onclick="deleteScheduledPlan('${dateStr}')" class="icon-btn" style="padding:8px 12px; font-size:12px; color:#fb7185; border-color:#fb7185;">\u0423\u0434\u0430\u043b\u0438\u0442\u044c</button></div>`;
        return;
    }
    _origRenderCalDayDetails(dateStr);
};

function toggleUnifiedLibrary() {
    const body = document.getElementById("unifiedLibBody");
    const arrow = document.getElementById("unifiedLibArrow");
    if (!body) return;
    const isClosed = body.style.display === "none";
    body.style.display = isClosed ? "block" : "none";
    if (arrow) arrow.style.transform = isClosed ? "rotate(180deg)" : "rotate(0deg)";
    if (isClosed) renderUnifiedLibrary();
}

function _estimate3SetsKcal(groupRu, name = "") {
    const low = name.toLowerCase();
    const w = typeof _getLatestWeightValue === "function" ? _getLatestWeightValue() : 67;
    const wFactor = Math.max(0.85, Math.min(1.45, w / 70));
    let base = 36;
    if (groupRu === "Ноги") base = low.includes("разгибан") || low.includes("сгибан") || low.includes("икр") ? 34 : 56;
    else if (groupRu === "Спина") base = low.includes("становая") || low.includes("тяга") || low.includes("подтягив") ? 48 : 38;
    else if (groupRu === "Грудь") base = low.includes("жим") || low.includes("брусь") ? 44 : 34;
    else if (groupRu === "Дельты") base = low.includes("жим") ? 38 : 28;
    else if (groupRu === "Руки") base = 26;
    else if (groupRu === "Пресс") base = 25;
    return Math.round(base * wFactor);
}

function _buildAnatomyBadgeSvg(groupRu) {
    const colorMap = { "Грудь": "#c084fc", "Спина": "#38bdf8", "Ноги": "#34d399", "Дельты": "#fbbf24", "Руки": "#f472b6", "Пресс": "#22d3ee" };
    const neon = colorMap[groupRu] || "#38bdf8";
    const glow = `fill="${neon}" opacity="0.92"`;
    const dim = `fill="#1e293b"`;

    return `<svg viewBox="0 0 56 62" style="width:54px; height:60px; flex-shrink:0; background:#070b14; border-radius:10px; border:1px solid #1e293b;">
        <circle cx="28" cy="8.5" r="4.2" fill="#334155"/>
        <circle cx="15.5" cy="17.5" r="3.6" ${groupRu === "Дельты" ? glow : dim}/>
        <circle cx="40.5" cy="17.5" r="3.6" ${groupRu === "Дельты" ? glow : dim}/>
        <path d="M18.5 15.5 L27.2 15.5 L27.2 23.5 L19.5 22.5 Z" ${groupRu === "Грудь" || groupRu === "Спина" ? glow : dim}/>
        <path d="M28.8 15.5 L37.5 15.5 L36.5 22.5 L28.8 23.5 Z" ${groupRu === "Грудь" || groupRu === "Спина" ? glow : dim}/>
        <rect x="22" y="24.5" width="12" height="12.5" rx="2.5" ${groupRu === "Пресс" ? glow : dim}/>
        <rect x="11" y="21.5" width="4.2" height="15" rx="2" ${groupRu === "Руки" ? glow : dim}/>
        <rect x="40.8" y="21.5" width="4.2" height="15" rx="2" ${groupRu === "Руки" ? glow : dim}/>
        <path d="M20.5 38.5 L27 38.5 L25.8 57.5 L20.2 57.5 Z" ${groupRu === "Ноги" ? glow : dim}/>
        <path d="M29 38.5 L35.5 38.5 L35.8 57.5 L30.2 57.5 Z" ${groupRu === "Ноги" ? glow : dim}/>
    </svg>`;
}

let currentLibraryFilter = "ALL";
let currentEquipFilter = "ALL";
let currentLibLocation = "ALL";
let showAllVariations = false;

function setLibraryFilter(group) {
    currentLibraryFilter = group;
    renderUnifiedLibrary();
}

function setEquipFilter(eqKey) {
    currentEquipFilter = eqKey;
    renderUnifiedLibrary();
}

function setLibLocation(locKey) {
    currentLibLocation = locKey;
    document.querySelectorAll("#libLocationTabs button").forEach(btn => {
        const active = btn.dataset.loc === locKey;
        btn.style.borderColor = active ? "#00ff88" : "";
        btn.style.color = active ? "#00ff88" : "";
        btn.style.background = active ? "rgba(0,255,136,0.16)" : "";
    });
    renderUnifiedLibrary();
}

function toggleLibVariations() {
    showAllVariations = !showAllVariations;
    renderUnifiedLibrary();
}

function _matchLibLocation(item, locKey) {
    if (locKey === "ALL") return true;
    const low = ((item.name || "") + " " + (item.equipment || "")).toLowerCase();
    const isGymOnly = ["тренаж", "блок", "кроссовер", "смит", "хаммер", "гравитрон", "римском", "бабочка", "пек-дек", "скотта", "гакк", "т-гриф"].some(w => low.includes(w));
    const isBarbell = low.includes("штанг") || low.includes("гриф");

    if (locKey === "street") {
        if (isGymOnly || isBarbell || low.includes("гантел") || low.includes("гир")) return false;
        return ["турник", "перекладин", "брусь", "кольц", "лестниц", "площадк", "свой вес", "подтягив", "отжиман", "в висе", "планк", "выпад", "приседания у стены", "ступеньк"].some(w => low.includes(w));
    }
    if (locKey === "home") {
        if (isGymOnly || isBarbell || low.includes("брусь") || low.includes("кольц")) return false;
        return ["гантел", "гир", "резин", "коврик", "свой вес", "отжиман", "планк", "скручиван", "велосипед", "мёртвый жук", "ролик", "выпад", "гоблет", "ягодичный мост с гантель", "ступеньк", "у стены", "подтягив"].some(w => low.includes(w));
    }
    if (locKey === "gym") {
        return isGymOnly || isBarbell || low.includes("гантел") || low.includes("скамь") || low.includes("тумб");
    }
    return true;
}

function _matchEquipCategory(item, eqKey) {
    if (eqKey === "ALL") return true;
    const low = ((item.name || "") + " " + (item.equipment || "")).toLowerCase();
    if (eqKey === "barbell") return low.includes("штанг") || low.includes("гриф") || low.includes("ez-");
    if (eqKey === "dumbbell") return low.includes("гантел") || low.includes("гир");
    if (eqKey === "machine") return low.includes("тренаж") || low.includes("блок") || low.includes("кроссовер") || low.includes("смит") || low.includes("хаммер") || low.includes("машин") || low.includes("гравитрон");
    if (eqKey === "bodyweight") return low.includes("свой вес") || low.includes("турник") || low.includes("брусь") || low.includes("перекладин") || low.includes("пол") || low.includes("отжиман") || low.includes("планк") || low.includes("скручиван") || low.includes("подтягив");
    if (eqKey === "band") return low.includes("резин") || low.includes("эспандер") || low.includes("жгут");
    return true;
}

function addExerciseToPlanFromCard(name, btnEl) {
    addToPlan(name);
    selectExerciseForForm(name);
    if (btnEl) {
        const count = workoutPlan.filter(p => p.name === name).length;
        btnEl.textContent = `✓ В плане (${count})`;
        btnEl.style.background = "rgba(16, 185, 129, 0.22)";
        btnEl.style.borderColor = "#10b981";
        btnEl.style.color = "#34d399";
    }
}






function renderUnifiedLibrary() {
    const container = document.getElementById("exerciseGifLibrary");
    const tabsBox = document.getElementById("gifCategoryTabs");
    if (!container) return;

    const groups = ["ALL", "chest", "back", "legs", "shoulders", "arms", "core"];
    const equips = [
        { k: "ALL", l: "Все снаряды" },
        { k: "barbell", l: "Штанга / Гриф" },
        { k: "dumbbell", l: "Гантели / Гири" },
        { k: "machine", l: "Тренажёры / Блоки" },
        { k: "bodyweight", l: "Свой вес / Турник" },
        { k: "band", l: "Резина" }
    ];

    if (tabsBox) {
        const groupHtml = groups.map(g => {
            const label = g === "ALL" ? "Все" : (GROUP_RU_MAP[g] || g);
            const active = currentLibraryFilter === g;
            return `<button type="button" class="chip-btn" style="${active ? 'border-color:#a855f7; color:#f3e8ff; background:rgba(168,85,247,0.22);' : ''}" onclick="setLibraryFilter('${g}')">${label}</button>`;
        }).join("");

        const equipHtml = equips.map(eq => {
            const active = currentEquipFilter === eq.k;
            return `<button type="button" class="chip-btn" style="font-size:11px; padding:4px 9px; ${active ? 'border-color:#38bdf8; color:#e0f2fe; background:rgba(56,189,248,0.22);' : 'opacity:0.88;'}" onclick="setEquipFilter('${eq.k}')">${eq.l}</button>`;
        }).join("");

        tabsBox.innerHTML = `<div style="display:flex; flex-wrap:wrap; gap:6px; width:100%;">${groupHtml}</div>` +
            `<div style="display:flex; flex-wrap:wrap; gap:5px; width:100%; margin-top:6px; padding-top:6px; border-top:1px solid #1e293b;">${equipHtml}</div>`;
    }

    const query = (document.getElementById("libSearchInput")?.value || document.getElementById("quickSearchInput")?.value || "").trim().toLowerCase();
    const filtered = (allExercisesCatalog || []).filter(ex => {
        const rawGroup = ex.muscle_group || ex.group || "";
        const nameStr = ex.name || "";
        const equip = ex.equipment || "Зал / Площадка";
        const matchGroup = currentLibraryFilter === "ALL" || rawGroup === currentLibraryFilter;
        const matchLoc = _matchLibLocation(ex, currentLibLocation);
        const matchEquip = _matchEquipCategory(ex, currentEquipFilter);
        const matchQuery = !query || nameStr.toLowerCase().includes(query) || equip.toLowerCase().includes(query);
        return matchGroup && matchLoc && matchEquip && matchQuery;
    });


    if (filtered.length === 0) {
        container.innerHTML = `<div style="text-align:center; padding:20px; color:#64748b; font-size:0.88em;">Упражнения не найдены. Попробуй сбросить фильтр снаряда или изменить поиск.</div>`;
        return;
    }

    container.style.display = "flex";
    container.style.flexDirection = "column";
    container.style.gap = "8px";

    container.innerHTML = filtered.slice(0, 60).map((item, idx) => {
        const rawGroup = item.muscle_group || item.group || "";
        const gRu = GROUP_RU_MAP[rawGroup] || rawGroup || "Общее";
        const equip = item.equipment || "Зал / Площадка";
        const tech = item.technique_tips || item.technique || "Контролируй технику и плавно опускай вес.";
        const mistakes = item.common_mistakes || "";
                const mediaUrl = (item.image_url || "").trim();
        const peakUrl = (item.image_secondary_url || "").trim();
        const safeName = (item.name || "").replace(/'/g, "\\'");
        const kcal3 = _estimate3SetsKcal(gRu, item.name);
        const inPlanCount = workoutPlan.filter(p => p.name === item.name).length;
        const btnBg = inPlanCount > 0 ? "rgba(16,185,129,0.22)" : "rgba(56,189,248,0.14)";
        const btnBorder = inPlanCount > 0 ? "#10b981" : "#38bdf8";
        const btnColor = inPlanCount > 0 ? "#34d399" : "#7dd3fc";
        const btnText = inPlanCount > 0 ? `✓ В плане (${inPlanCount})` : "+ В план";

        const thumbHtml = mediaUrl
            ? `<div style="position:relative; width:54px; height:60px; flex-shrink:0; border-radius:10px; overflow:hidden; border:1px solid #38bdf8; background:#070b14;">
                 <img src="${escapeHtml(mediaUrl)}" loading="lazy" alt="" style="width:100%; height:100%; object-fit:cover;">
                 <span style="position:absolute; bottom:2px; right:2px; background:rgba(7,11,20,0.82); color:#00ff88; font-size:9px; font-weight:800; padding:1px 4px; border-radius:4px;">ANIM</span>
               </div>`
            : _buildAnatomyBadgeSvg(gRu);

        const bigMediaHtml = mediaUrl
            ? `<div style="margin-bottom:8px; border-radius:10px; overflow:hidden; border:1px solid #1e293b; background:#070b14; text-align:center; padding:6px;">
                 <img class="wv-anim-frame" data-start="${escapeHtml(mediaUrl)}" data-peak="${escapeHtml(peakUrl)}" src="${escapeHtml(mediaUrl)}" loading="lazy" alt="${escapeHtml(item.name)}" style="max-width:100%; max-height:220px; object-fit:contain; display:block; margin:0 auto;">
                 ${peakUrl ? `<div style="font-size:10px; color:#64748b; margin-top:4px;">▶ Авто-анимация техники (Старт ↔ Пик)</div>` : ""}
               </div>`
            : "";


        return `<div style="background:#0b1120; border:1px solid #1e293b; border-radius:12px; padding:10px; transition:border-color 0.2s;">
            <div style="display:flex; align-items:center; gap:10px;">
                <div onclick="document.getElementById('exTechBox_${idx}').classList.toggle('hidden')" style="cursor:pointer;">${thumbHtml}</div>
                <div onclick="document.getElementById('exTechBox_${idx}').classList.toggle('hidden')" style="flex:1; min-width:0; cursor:pointer;">
                    <div style="font-size:13.5px; font-weight:700; color:#f1f5f9; line-height:1.25; margin-bottom:5px;">${item.name}</div>
                    <div style="display:flex; flex-wrap:wrap; gap:5px; align-items:center;">
                        <span style="font-size:10.5px; padding:2px 7px; border-radius:6px; background:rgba(168,85,247,0.16); color:#d8b4fe; font-weight:600;">${gRu}</span>
                        <span style="font-size:10.5px; padding:2px 7px; border-radius:6px; background:#131c31; color:#94a3b8;">${equip}</span>
                        <span style="font-size:10.5px; padding:2px 7px; border-radius:6px; background:rgba(251,191,36,0.14); color:#fbbf24; font-weight:600;">🔥 ~${kcal3} ккал / 3 сета</span>
                    </div>
                </div>
                <button type="button" onclick="addExerciseToPlanFromCard('${safeName}', this)" style="flex-shrink:0; padding:8px 10px; border-radius:9px; border:1px solid ${btnBorder}; background:${btnBg}; color:${btnColor}; font-size:11.5px; font-weight:700; cursor:pointer; white-space:nowrap;">${btnText}</button>
            </div>
            <div id="exTechBox_${idx}" class="hidden" style="margin-top:9px; padding-top:8px; border-top:1px solid #1e293b; font-size:12px; color:#cbd5e1; line-height:1.45;">
                ${bigMediaHtml}
                <div><strong style="color:#38bdf8;">Акцент и техника:</strong> ${tech}</div>
                ${mistakes ? `<div style="margin-top:4px; color:#94a3b8;"><strong style="color:#fb7185;">Важно:</strong> ${mistakes}</div>` : ""}
            </div>
        </div>`;
    }).join("") + (filtered.length > 60 ? `<div style="text-align:center; padding:10px; color:#94a3b8; font-size:0.8em;">Показаны первые 60 из ${filtered.length}. Уточни фильтр сверху ↑</div>` : "");
}

const GROUP_RU_MAP = {
    "chest": "Грудь",
    "back": "Спина",
    "legs": "Ноги",
    "shoulders": "Дельты",
    "arms": "Руки",
    "core": "Пресс"
};
if (!window._wvAnimTickerBound) {
    window._wvAnimTickerBound = true;
    let _animPhase = false;
    setInterval(() => {
        _animPhase = !_animPhase;
        document.querySelectorAll(".wv-anim-frame").forEach(img => {
            if (!img.offsetParent) return;
            const nextSrc = _animPhase ? (img.dataset.peak || img.dataset.start) : img.dataset.start;
            if (nextSrc && img.getAttribute("src") !== nextSrc) img.setAttribute("src", nextSrc);
        });
    }, 850);
}







// === УПРАВЛЕНИЕ ЦЕЛЬЮ, АНКЕТОЙ И ПРОФИЛЕМ (v50) ===
let _wvProfile = JSON.parse(localStorage.getItem("wv_profile_v49") || '{"age":41,"height":176,"weight":67.0,"targetWeight":70.0,"activity":1.55}');
let _wvGoalState = JSON.parse(localStorage.getItem("wv_goal_state") || '{"direction":"bulk","intensity":1,"prevDirection":"bulk","targetKcal":2541}');

function _getLatestWeightValue() {
    if (typeof weightHistory !== "undefined" && Array.isArray(weightHistory) && weightHistory.length > 0) {
        const last = weightHistory[weightHistory.length - 1];
        if (last && last.weight) return parseFloat(last.weight);
    }
    return parseFloat(_wvProfile.weight) || (currentNutritionPlan?.green_corridor?.current_weight_kg) || 67.0;
}

function _calcMaintenanceTdee() {
    const w = _getLatestWeightValue();
    const h = parseFloat(_wvProfile.height) || 176;
    const age = parseInt(_wvProfile.age) || 41;
    const act = parseFloat(_wvProfile.activity) || 1.55;
    const genderOffset = _wvProfile.gender === "female" ? -161 : 5;
    const bmr = 10 * w + 6.25 * h - 5 * age + genderOffset;

    if (currentNutritionPlan && currentNutritionPlan.tdee_maintenance_kcal) {
        const srvWeight = parseFloat(currentNutritionPlan.green_corridor?.current_weight_kg) || w;
        if (Math.abs(srvWeight - w) < 0.2) {
            return Math.round(currentNutritionPlan.tdee_maintenance_kcal);
        }
    }
    return Math.round(bmr * act);
}


function openProfileModal() {
    const m = document.getElementById("profileCenterModal");
    if (!m) return;
    const rawFull = (_wvProfile.fullName || document.getElementById("profileModalName")?.textContent || localStorage.getItem("wv_username") || "").trim();
    const parts = rawFull.split(/\s+/);
    const fInp = document.getElementById("profFirstNameInput");
    const lInp = document.getElementById("profLastNameInput");
    const showChk = document.getElementById("profShowLastNameToggle");
    if (fInp) fInp.value = _wvProfile.firstName || parts[0] || "";
    if (lInp) lInp.value = _wvProfile.lastName !== undefined ? _wvProfile.lastName : parts.slice(1).join(" ");
    if (showChk) showChk.checked = Boolean(_wvProfile.showLastNameOnCard);

    const curWInp = document.getElementById("profCurrentWeightInput");
    if (curWInp) curWInp.value = _getLatestWeightValue() || _wvProfile.weight || 67.0;
    document.getElementById("profAgeInput").value = _wvProfile.age || 41;
    document.getElementById("profHeightInput").value = _wvProfile.height || 176;
    document.getElementById("profTargetWeightInput").value = _wvProfile.targetWeight || 70.0;
    document.getElementById("profActivitySelect").value = String(_wvProfile.activity || 1.55);
    m.classList.remove("hidden");
    m.style.display = "flex";
}

function closeProfileModal() {
    const m = document.getElementById("profileCenterModal");
    if (!m) return;
    m.classList.add("hidden");
    m.style.display = "none";
}

function _syncAvatarUI() {
    const savedImg = localStorage.getItem("wv_avatar_data");
    const hdrImg = document.getElementById("headerAvatarImg");
    const hdrInit = document.getElementById("headerAvatarInitials");
    const modPrev = document.getElementById("modalAvatarPreview");
    if (savedImg) {
        if (hdrImg) { hdrImg.src = savedImg; hdrImg.classList.remove("hidden"); }
        if (hdrInit) hdrInit.classList.add("hidden");
        if (modPrev) modPrev.innerHTML = `<img src="${savedImg}" style="width:100%;height:100%;object-fit:cover;">`;
    }
}

function handleAvatarUpload(input) {
    const file = input && input.files ? input.files[0] : null;
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        localStorage.setItem("wv_avatar_data", e.target.result);
        _syncAvatarUI();
    };
    reader.readAsDataURL(file);
}

async function saveProfileCenter() {
    const firstName = (document.getElementById("profFirstNameInput")?.value || "").trim() || "Атлет";
    const lastName = (document.getElementById("profLastNameInput")?.value || "").trim();
    const showLast = Boolean(document.getElementById("profShowLastNameToggle")?.checked);
    const fullName = lastName ? `${firstName} ${lastName}` : firstName;

    const newCurWeight = parseFloat(document.getElementById("profCurrentWeightInput")?.value) || _getLatestWeightValue() || 67.0;
    const newTargetWeight = parseFloat(document.getElementById("profTargetWeightInput")?.value) || newCurWeight;
    const newAge = parseInt(document.getElementById("profAgeInput")?.value) || 41;
    const newHeight = parseFloat(document.getElementById("profHeightInput")?.value) || 176;
    const newAct = parseFloat(document.getElementById("profActivitySelect")?.value) || 1.55;

    _wvProfile.firstName = firstName;
    _wvProfile.lastName = lastName;
    _wvProfile.fullName = fullName;
    _wvProfile.showLastNameOnCard = showLast;
    _wvProfile.weight = newCurWeight;
    _wvProfile.targetWeight = newTargetWeight;
    _wvProfile.age = newAge;
    _wvProfile.height = newHeight;
    _wvProfile.activity = newAct;
    localStorage.setItem("wv_profile_v49", JSON.stringify(_wvProfile));
    localStorage.setItem("wv_username", fullName);


    const nameEl = document.getElementById("profileModalName");
    if (nameEl) nameEl.textContent = fullName;
    const initEl = document.getElementById("headerAvatarInitials");
    if (initEl && !localStorage.getItem("wv_avatar_data")) {
        const initials = lastName ? (firstName[0] + lastName[0]) : firstName.slice(0, 2);
        initEl.textContent = initials.toUpperCase();
    }

    _recordWeightBar(newCurWeight);
    _initClubCardAndDailyQuote();
    _syncGoalCardsUI();
    renderWeightTerminal();
    closeProfileModal();


    const workMap = { "1.375": "sedentary", "1.55": "mixed", "1.725": "physical", "1.95": "sport" };
    const goalDir = _wvGoalState.direction === "hold" ? "recomp" : (_wvGoalState.direction || "recomp");
    _recordGoalRegime(_wvGoalState.direction || "bulk", Number(newTargetWeight || 70));


    try {
        await fetch("/auth/profile", {
            method: "PUT",
            headers: authHeaders(),
            body: JSON.stringify({
                full_name: fullName,
                gender: _wvProfile.gender || "male",
                age: newAge,
                height_cm: newHeight,
                weight_kg: newCurWeight,
                target_weight_kg: newTargetWeight,
                goal: goalDir,
                work_type: workMap[String(newAct)] || "mixed",
                work_schedule: "2/2",
                workouts_per_week: 3
            })
        });
        await Promise.all([loadSupport(), loadNutrition()]);
    } catch (e) {}
}


function changeAppLanguage(lang) {
    localStorage.setItem("wv_lang", lang);
    if (typeof applyAppTranslations === "function") {
        applyAppTranslations(lang);
    }
}


function openGoalModal() {
    const m = document.getElementById("goalSelectorModal");
    if (!m) return;
    const slider = document.getElementById("goalIntensitySlider");
    if (slider) slider.value = _wvGoalState.intensity || 1;
    selectGoalDirection(_wvGoalState.direction || "bulk");
    m.classList.remove("hidden");
    m.style.display = "flex";
}

function closeGoalModal() {
    const m = document.getElementById("goalSelectorModal");
    if (!m) return;
    m.classList.add("hidden");
    m.style.display = "none";
}

function selectGoalDirection(dir) {
    _wvGoalState.direction = dir;
    const map = { cut: "goalDirCutBtn", hold: "goalDirHoldBtn", bulk: "goalDirBulkBtn" };
    Object.entries(map).forEach(([k, id]) => {
        const btn = document.getElementById(id);
        if (!btn) return;
        const active = k === dir;
        btn.style.borderColor = active ? "#a855f7" : "#334155";
        btn.style.background = active ? "rgba(168,85,247,0.2)" : "#0f172a";
        btn.style.color = active ? "#f3e8ff" : "#cbd5e1";
    });
    const sliderSec = document.getElementById("goalSliderSection");
    if (sliderSec) sliderSec.style.display = dir === "hold" ? "none" : "block";
    updateGoalPreview();
}


function _computeGoalMetrics(dir, step) {
    const tdee = _calcMaintenanceTdee();
    const curW = _getLatestWeightValue();
    let kcal = tdee;
    let title = "Удержание формы";
    let badge = "Баланс (0%)";
    let note = "Стабильная энергия, восстановление и контроль качества тела.";

    if (dir === "cut") {
        const cutSteps = [
            { mult: 0.90, min: 1900, t: "Бережное похудение", b: "1. Лёгкий дефицит (-10%)", n: "Комфортное снижение веса без чувства голода и стресса для ЦНС." },
            { mult: 0.85, min: 1800, t: "Мягкая сушка", b: "2. Мягкая сушка (-15%)", n: "Оптимальный темп сжигания жира с сохранением силовых показателей." },
            { mult: 0.80, min: 1700, t: "Средняя сушка", b: "3. Средняя сушка (-20%)", n: "Выраженный рельеф. Держи 2.1 г белка/кг, клетчатку и электролиты." },
            { mult: 0.75, min: 1600, t: "Интенсивная сушка", b: "4. Интенсивная (-25%)", n: "⚠️ Повышенный дефицит. Следи за сном и самочувствием, не затягивай цикл." },
            { mult: 0.70, min: 1550, t: "Жёсткая сушка (Профи)", b: "5. Спорт-сушка (-30%)", n: "⚠️ Предельный безопасный дефицит (порог ≥ 1550 ккал/день). Только для опытных." }
        ];
        const s = cutSteps[Math.min(4, Math.max(0, step - 1))];
        const genderMinFloor = _wvProfile.gender === "female" ? 1350 : s.min;
        kcal = Math.max(genderMinFloor, Math.round(tdee * s.mult));

        title = s.t; badge = s.b; note = s.n;
    } else if (dir === "bulk") {
        const bulkSteps = [
            { mult: 1.08, t: "Плавный набор массы", b: "1. Плавный (+8%)", n: "Качественный рост сухой мышечной массы с минимальным процентом жира." },
            { mult: 1.15, t: "Уверенный набор массы", b: "2. Средний (+15%)", n: "Активный прогресс рабочих весов и объёмов при регулярных тренировках." },
            { mult: 1.24, t: "Форсированный набор", b: "3. Сильный (+24%)", n: "Увеличенный энергетический резерв для тяжёлых базовых циклов и сменного графика." },
            { mult: 1.35, t: "Спортивный профицит", b: "4. Атлет (+35% · 3500+)", n: "Высокий калораж для атлетов с быстрым обменом веществ и большим расходом энергии." },
            { mult: 1.50, t: "Максимум (Хардгейнер)", b: "5. Профи (+50% · 4000–5500+)", n: "Экстремальный профицит для тяжёлых силовых циклов. Контролируй качество пищи и ЖКТ." }
        ];
        const s = bulkSteps[Math.min(4, Math.max(0, step - 1))];
        kcal = Math.round(tdee * s.mult);
        title = s.t; badge = s.b; note = s.n;
    }

    const prot = Math.round(curW * (dir === "cut" ? 2.15 : 2.0));
    const fat = Math.round(curW * (dir === "cut" ? 0.85 : 1.05));
    const carbs = Math.max(90, Math.round((kcal - prot * 4 - fat * 9) / 4));
    return { tdee, kcal, title, badge, note, prot, fat, carbs };
}

function updateGoalPreview() {
    const dir = _wvGoalState.direction || "bulk";
    const step = parseInt(document.getElementById("goalIntensitySlider")?.value) || 1;
    const labels = dir === "cut"
        ? ["1. Лёгкая", "2. Мягкая", "3. Средняя", "4. Сильная", "5. Профи"]
        : ["1. Плавный", "2. Средний", "3. Сильный", "4. Атлет", "5. Профи"];
    labels.forEach((txt, idx) => {
        const el = document.getElementById(`goalStep${idx + 1}Text`);
        if (el) el.textContent = txt;
    });

    const m = _computeGoalMetrics(dir, step);
    const lbl = document.getElementById("goalIntensityLabel");
    const kEl = document.getElementById("goalCalcKcalVal");
    const mEl = document.getElementById("goalCalcMacrosVal");
    const nEl = document.getElementById("goalSafetyNote");
    if (lbl) lbl.textContent = m.badge;
    if (kEl) kEl.textContent = `${m.kcal} ккал`;
    if (mEl) mEl.textContent = `Белки: ${m.prot} г · Жиры: ${m.fat} г · Углеводы: ${m.carbs} г`;
    if (nEl) nEl.textContent = m.note;

    const hint = document.getElementById("goalTransitionHint");
    if (hint) {
        if (dir === "cut" && step >= 3) {
            hint.innerHTML = "🧬 <strong>Научный совет:</strong> если вы ранее не проходили жёсткую сушку, лучше выбрать <strong>1–2 мягкую ступень (-10…-15%)</strong> и растянуть путь на дольше. При резком дефиците подскакивает гормон голода <strong>грелин</strong> и падает <strong>лептин</strong> — плавный темп защищает от срывов и сохраняет мышцы.";
            hint.classList.remove("hidden");
        } else if (dir === "bulk" && step >= 4) {
            hint.innerHTML = "⚡ <strong>Совет по профициту:</strong> режимы <strong>4–5 (3500–5500+ ккал)</strong> рассчитаны на высокий расход энергии и тяжёлые тренировки. Если прирост веса превышает +0.5 кг в неделю, снизь ступень на 1 шаг, чтобы не набирать лишний жир.";
            hint.classList.remove("hidden");
        } else if (_wvGoalState.prevDirection === "cut" && dir === "bulk") {
            hint.textContent = "💡 Переход после сушки: начни с 1-й ступени (+8%) на 10–14 дней, чтобы избежать резкого отката воды.";
            hint.classList.remove("hidden");
        } else {
            hint.classList.add("hidden");
        }
    }
}


function _userStorageKey(baseKey) {
    const uid = _wvProfile?.id || localStorage.getItem("wv_user_id") || "default";
    return `${baseKey}_u${uid}`;
}

function _getGoalRegimeHistory() {
    let list = JSON.parse(localStorage.getItem(_userStorageKey("wv_goal_regimes")) || "[]");
    if (!Array.isArray(list)) list = [];
    return list.sort((a, b) => a.ts - b.ts);
}

function _recordGoalRegime(dir, targetW, customDateIso = null, explicitStartW = null) {
    const dateStr = customDateIso || new Date().toLocaleDateString("sv-SE");
    const ts = new Date(dateStr + "T00:00:00").getTime();
    let list = _getGoalRegimeHistory();
    const sameDayIdx = list.findIndex((r) => r.date === dateStr);
    const curW = explicitStartW !== null
        ? Number(explicitStartW)
        : Number(_getLatestWeightValue() || _wvProfile?.weight || 0);
    if (!curW || curW <= 0) return;

    const prevSameDir = [...list].reverse().find((r) => r.dir === dir && Number(r.startKg) > 0);
    const startKg = explicitStartW !== null
        ? Number(explicitStartW)
        : (sameDayIdx >= 0 && list[sameDayIdx].startKg ? list[sameDayIdx].startKg : (prevSameDir ? prevSameDir.startKg : curW));

    const entry = {
        date: dateStr,
        ts,
        dir,
        targetKg: Number(targetW) || curW,
        startKg: Number(startKg.toFixed(1))
    };
    if (sameDayIdx >= 0) list[sameDayIdx] = entry;
    else list.push(entry);

    list.sort((a, b) => a.ts - b.ts);
    localStorage.setItem(_userStorageKey("wv_goal_regimes"), JSON.stringify(list));
}

function _getCurrentPhaseStartWeight(curW, targetW) {
    if (!curW || curW <= 0) return 0;
    const dir = _wvGoalState?.direction || "recomp";
    const list = _getGoalRegimeHistory();
    const lastPhase = [...list].reverse().find((r) => r.dir === dir && Number(r.startKg) > 0);
    if (lastPhase) return Number(lastPhase.startKg);

    const series = _getWeightLogSeries();
    if (series.length > 0) {
        const vals = series
            .map((s) => Number(s.low ?? s.close ?? s.weight ?? s.value))
            .filter((v) => Number.isFinite(v) && v > 30);
        if (vals.length > 0) {
            const anchor = dir === "bulk" ? Math.min(...vals) : (dir === "cut" ? Math.max(...vals) : vals[0]);
            if (Math.abs(anchor - curW) >= 0.2) {
                _recordGoalRegime(dir, targetW, null, anchor);
                return anchor;
            }
        }
    }
    return curW;
}



function _resolveDayRegimeDir(dayTs, fallbackDir) {
    const list = _getGoalRegimeHistory();
    if (!list.length) return fallbackDir;
    let activeDir = list[0].dir || fallbackDir;
    for (let i = 0; i < list.length; i++) {
        if (list[i].ts <= dayTs + 43200000) {
            activeDir = list[i].dir;
        } else {
            break;
        }
    }
    return activeDir || fallbackDir;
}

function saveGoalSettings() {
    const dir = _wvGoalState.direction || "bulk";
    const step = parseInt(document.getElementById("goalIntensitySlider")?.value) || 1;
    const m = _computeGoalMetrics(dir, step);
    _wvGoalState = { direction: dir, intensity: step, prevDirection: dir, targetKcal: m.kcal };
    localStorage.setItem("wv_goal_state", JSON.stringify(_wvGoalState));
    _recordGoalRegime(dir, parseFloat(_wvProfile.targetWeight) || 70.0);
    _syncGoalCardsUI();
    renderSampleMenu();
    closeGoalModal();
    renderWeightTerminal();
}


function _syncGoalCardsUI() {
    const dir = _wvGoalState.direction || "bulk";
    const step = _wvGoalState.intensity || 1;
    const m = _computeGoalMetrics(dir, step);
    const curW = _getLatestWeightValue();
    const targetW = parseFloat(_wvProfile.targetWeight) || 70.0;
    const fc = _calcPhysiologyForecast(curW, targetW, dir, m.kcal, m.tdee);

    const tEl = document.getElementById("mainGoalTitle");
    const sEl = document.getElementById("mainGoalSub");
    const bEl = document.getElementById("heroDailyBurnVal");
    const ktEl = document.getElementById("heroKcalTargetSub");
    const rateEl = document.getElementById("heroWeeklyRateSub");
    const macEl = document.getElementById("macrosInfo");
    const gLbl = document.getElementById("goalLabel");

    const corrEl = document.getElementById("heroCorridorRange");
    const curWEl = document.getElementById("heroCurrentWeightInfo");
    if (corrEl && curW > 0) {
        corrEl.textContent = `${(curW - 0.5).toFixed(1)} – ${(curW + 0.5).toFixed(1)} кг`;
    }
    if (curWEl && curW > 0) {
        curWEl.textContent = `Сейчас: ${curW.toFixed(1)} кг`;
    }

    if (tEl) tEl.textContent = m.title;
    if (sEl) sEl.textContent = `Цель: ${targetW.toFixed(1)} кг`;
    if (bEl) bEl.textContent = `${m.tdee} ккал`;
    if (ktEl) ktEl.textContent = `Цель: ${m.kcal} ккал/день`;
    if (rateEl) {
        rateEl.textContent = fc.weeklyRate !== 0
            ? `Темп: ${fc.weeklyRate > 0 ? "+" : ""}${fc.weeklyRate} кг/нед`
            : "Темп: 0.0 кг/нед (баланс)";
    }
    if (macEl) macEl.textContent = `${m.prot}г / ${m.fat}г / ${m.carbs}г`;
    if (gLbl) gLbl.textContent = m.title;
}



// === БИРЖЕВОЙ ТЕРМИНАЛ «ЗЕЛЁНЫЙ КОРИДОР» (НЕОН WORKOUT VAULT + МОДЕЛЬ ХОЛЛА) ===
let _wtDays = 14;
let _wtChartType = "candles";
let _wtViewMode = "stage";

function openWeightModal() {
    const m = document.getElementById("weightTerminalModal");
    if (!m) return;
    m.classList.remove("hidden");
    m.style.display = "flex";
    setTimeout(renderWeightTerminal, 50);
}

function closeWeightModal() {
    const m = document.getElementById("weightTerminalModal");
    if (!m) return;
    m.classList.add("hidden");
    m.style.display = "none";
}

function toggleWeightChartType() {
    _wtChartType = _wtChartType === "candles" ? "line" : "candles";
    const btn = document.getElementById("wtChartTypeBtn");
    if (btn) btn.textContent = _wtChartType === "candles" ? "🕯 Свечи" : "📈 Линия";
    renderWeightTerminal();
}

function setWeightViewMode(mode) {
    _wtViewMode = mode;
    const sBtn = document.getElementById("wtModeStageBtn");
    const gBtn = document.getElementById("wtModeGoalBtn");
    if (sBtn && gBtn) {
        sBtn.style.background = mode === "stage" ? "#1e293b" : "transparent";
        sBtn.style.color = mode === "stage" ? "#00ff88" : "#94a3b8";
        sBtn.style.border = mode === "stage" ? "1px solid rgba(0,255,136,0.45)" : "none";
        gBtn.style.background = mode === "goal" ? "#1e293b" : "transparent";
        gBtn.style.color = mode === "goal" ? "#e879f9" : "#94a3b8";
        gBtn.style.border = mode === "goal" ? "1px solid rgba(217,70,239,0.5)" : "none";
    }
    if (mode === "goal" && _wtDays < 90) setWeightTimeframe(180);
    else renderWeightTerminal();
}

function setWeightTimeframe(days) {
    _wtDays = days;
    document.querySelectorAll(".wt-tf-btn").forEach(b => {
        const active = parseInt(b.dataset.days) === days;
        b.style.borderColor = active ? "#00ff88" : "#334155";
        b.style.color = active ? "#00ff88" : "#94a3b8";
    });
    renderWeightTerminal();
}

function _calcPhysiologyForecast(curW, targetW, dir, targetKcal, tdee) {
    const deltaW = targetW - curW;
    const dailyBalance = targetKcal - tdee;
    // Научная плотность ткани: ~6000 ккал/кг для качественной мышечной массы, ~7700 ккал/кг для жировой
    const kcalPerKg = deltaW >= 0 ? 6000 : 7700;
    const safeWeeklyMax = deltaW >= 0 ? curW * 0.0045 : curW * 0.0075;
    let rawWeekly = Math.abs(dailyBalance * 7) / kcalPerKg;
    if (Math.abs(deltaW) < 0.1 || dir === "hold") return { days: 0, weeks: 0, etaDate: "Цель достигнута", weeklyRate: 0 };
    if (rawWeekly < 0.08) rawWeekly = Math.min(safeWeeklyMax, 0.22);
    const effectiveWeekly = Math.min(rawWeekly, safeWeeklyMax);
    // Учёт метаболической адаптации (коэффициент замедления 1.12 по модели Холла)
    const weeks = Math.max(1, Math.round((Math.abs(deltaW) / effectiveWeekly) * 1.12));
    const days = weeks * 7;
    const eta = new Date();
    eta.setDate(eta.getDate() + days);
    const etaStr = eta.toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" });
    return { days, weeks, etaDate: etaStr, weeklyRate: Number((effectiveWeekly * Math.sign(deltaW)).toFixed(2)) };
}
function _getWeightLogSeries() {
    let logs = JSON.parse(localStorage.getItem("wv_weight_logs_v1") || "[]");
    if (!Array.isArray(logs)) logs = [];
    const curW = _getLatestWeightValue();
    if (logs.length === 0 || (logs.length <= 4 && Math.abs((logs[logs.length - 1]?.close || curW) - curW) > 3.5)) {
        const minW = parseFloat(_wvProfile.knownMinW) || +(curW - 0.3).toFixed(2);
        const maxW = parseFloat(_wvProfile.knownMaxW) || +(curW + 0.3).toFixed(2);
        const midW = +((minW + maxW) / 2).toFixed(2);
        const seed = [
            { date: new Date(Date.now() - 6 * 86400000).toLocaleDateString("sv-SE"), open: midW, high: maxW, low: minW, close: curW },
            { date: new Date(Date.now() - 3 * 86400000).toLocaleDateString("sv-SE"), open: curW, high: maxW, low: minW, close: curW },
            { date: new Date().toLocaleDateString("sv-SE"), open: curW, high: Math.max(curW, maxW), low: Math.min(curW, minW), close: curW }
        ];
        localStorage.setItem("wv_weight_logs_v1", JSON.stringify(seed));
        return seed;
    }
    return logs;
}



function _recordWeightBar(newW) {
    const todayIso = new Date().toLocaleDateString("sv-SE");
    const logs = _getWeightLogSeries();
    const last = logs[logs.length - 1];
    const nowTs = Date.now();
    if (last && last.date === todayIso) {
        last.high = Number(Math.max(last.high, newW).toFixed(2));
        last.low = Number(Math.min(last.low, newW).toFixed(2));
        last.close = Number(newW.toFixed(2));
        last.updatedAt = nowTs;
    } else {
        const prevClose = last ? last.close : newW;
        logs.push({
            date: todayIso,
            open: Number(prevClose.toFixed(2)),
            high: Number(Math.max(prevClose, newW).toFixed(2)),
            low: Number(Math.min(prevClose, newW).toFixed(2)),
            close: Number(newW.toFixed(2)),
            updatedAt: nowTs
        });
    }
    localStorage.setItem("wv_weight_logs_v1", JSON.stringify(logs));
    return logs;
}


function _seededNoise(seed) {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
}

let _wtZoomY = 1.0;
let _wtZoomX = 1.0;
let _wtScrollX = 0;
let _wtPinchStartDist = 0;
let _wtPinchStartZoomY = 1.0;
let _wtPinchStartZoomX = 1.0;
let _wtDragLastX = 0;
let _wtIsDragging = false;

function _resolveTerminalDirection(curW, targetW) {
  const dir = (_wvGoalState && _wvGoalState.direction) || "bulk";
  if (dir === "hold" || Math.abs(targetW - curW) <= 0.45) return "hold";
  if (dir === "cut" || targetW < curW - 0.45) return "cut";
  return "bulk";
}

function _buildGoalStageSteps(curW, targetW, dir, intensity, weeklyRate, startTs) {
  if (dir === "hold" || Math.abs(targetW - curW) <= 0.45) {
    const low = +(curW - 0.75).toFixed(2);
    const high = +(curW + 0.75).toFixed(2);
    return [{
      startTs,
      endTs: startTs + 28 * 86400000,
      low,
      high,
      dir: "hold",
      label: `${curW.toFixed(1)} кг`
    }];
  }

  const sign = dir === "bulk" ? 1 : -1;
  const totalDelta = Math.abs(targetW - curW);
  const stepSize = totalDelta <= 1.2 ? totalDelta : (dir === "bulk" ? 0.65 : 0.85);
  const numSteps = Math.max(1, Math.min(12, Math.ceil(totalDelta / stepSize)));
  const absRate = Math.max(0.15, Math.abs(weeklyRate || 0.25));
  const weeksPerStep = Math.max(1.5, Math.min(3.5, (stepSize / absRate) * (intensity >= 4 ? 0.8 : 1.0)));
  const msPerStep = Math.round(weeksPerStep * 7 * 86400000);

  const stages = [];
  let cursorW = curW;
  let cursorTs = startTs;

  for (let i = 0; i < numSteps; i++) {
    const isLast = i === numSteps - 1;
    const nextW = isLast ? targetW : +(cursorW + sign * stepSize).toFixed(2);
    const low = dir === "bulk" ? +(cursorW - 0.1).toFixed(2) : +(nextW - 0.1).toFixed(2);
    const high = dir === "bulk" ? +(nextW + 0.15).toFixed(2) : +(cursorW + 0.15).toFixed(2);
    const endTs = cursorTs + msPerStep;

    stages.push({
      startTs: cursorTs,
      endTs,
      fromW: cursorW,
      toW: nextW,
      low,
      high,
      dir,
      label: `${nextW.toFixed(1)} кг`
    });
    cursorW = nextW;
    cursorTs = endTs;
  }
  return stages;
}


function _generateMarketCandles(sortedWeights, daysWindow = 14) {
  const curW = _getLatestWeightValue();
  const targetW = Number(_wvProfile?.targetWeight || _wvProfile?.target_weight_kg || 70.0);
  const dir = _resolveTerminalDirection(curW, targetW);

  if (!sortedWeights || !sortedWeights.length) {
    return { candles: [], stages: [], support: curW, resistance: curW + 1.5, dir };
  }

  const now = new Date();
  const parsed = sortedWeights
    .map((w) => {
      const d = new Date(w.date || w.created_at || now);
      return { ts: d.getTime(), dateStr: (w.date || "").slice(0, 10), val: Number(w.close ?? w.weight_kg ?? w.weight ?? w.val) };
    })
    .filter((p) => !Number.isNaN(p.ts) && Number.isFinite(p.val) && p.val > 25)
    .sort((a, b) => a.ts - b.ts);

  if (!parsed.length) {
    return { candles: [], stages: [], support: curW, resistance: curW + 1.5, dir };
  }

  const byDay = new Map();
  parsed.forEach((p) => {
    const key = p.dateStr || new Date(p.ts).toISOString().slice(0, 10);
    byDay.set(key, p.val);
  });

  const effectiveDays = Math.max(2, Number(daysWindow) || 14);
  const startDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (effectiveDays - 1));

  let lastKnownMorning = Number(_wvProfile?.weight) || parsed[0].val;
  for (const p of parsed) {
    if (p.ts <= startDay.getTime()) lastKnownMorning = p.val;
  }

  const dayAnchors = [];
  for (let d = 0; d < effectiveDays; d++) {
    const dt = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + d);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    if (byDay.has(key)) lastKnownMorning = byDay.get(key);
    dayAnchors.push({ dt, key, morning: lastKnownMorning, isReal: byDay.has(key) });
  }

  const slotsPerDay = effectiveDays <= 14 ? 8 : (effectiveDays <= 30 ? 4 : (effectiveDays <= 90 ? 2 : 1));
  const fullCurve = [0.0, 0.35, 0.72, 1.05, 1.25, 1.15, 0.75, 0.32];
  const intradayCurve = slotsPerDay === 8
    ? fullCurve
    : (slotsPerDay === 4 ? [0.0, 0.65, 1.18, 0.45] : (slotsPerDay === 2 ? [0.0, 0.85] : [0.0]));

  const candles = [];
  let prevClose = dayAnchors[0].morning;

  for (let d = 0; d < dayAnchors.length; d++) {
    const currDay = dayAnchors[d];
    const nextMorning = d + 1 < dayAnchors.length ? dayAnchors[d + 1].morning : currDay.morning;
    const isToday = d === dayAnchors.length - 1;
    const maxSlots = isToday && slotsPerDay > 1
      ? Math.max(1, Math.min(slotsPerDay, Math.floor((now.getHours() / 24) * slotsPerDay) + 1))
      : slotsPerDay;

    for (let slot = 0; slot < maxSlots; slot++) {
      const hourStep = Math.floor(24 / slotsPerDay);
      const candleDate = new Date(currDay.dt.getFullYear(), currDay.dt.getMonth(), currDay.dt.getDate(), slot * hourStep, 0, 0);
      const seed = (d * 13 + slot * 7 + Math.round(currDay.morning * 10)) % 17;
      const jitter = ((seed - 8) / 8) * 0.14;

      let target;
      if (slot === 0 && slotsPerDay > 1) {
        target = currDay.morning;
      } else if (slot >= maxSlots - 2 && !isToday && slotsPerDay > 1) {
        const blend = 0.55;
        target = currDay.morning + intradayCurve[slot] * (1 - blend) + (nextMorning - currDay.morning) * blend + jitter;
      } else {
        target = currDay.morning + (intradayCurve[slot] || 0) + jitter;
      }

      const open = +prevClose.toFixed(2);
      const close = +target.toFixed(2);
      const wickUp = +(0.06 + (seed % 5) * 0.03).toFixed(2);
      const wickDown = slot === 0 ? 0.02 : +(0.06 + ((seed + 2) % 5) * 0.03).toFixed(2);
      const high = +(Math.max(open, close) + wickUp).toFixed(2);
      const low = +(Math.min(open, close) - wickDown).toFixed(2);

      candles.push({
        ts: candleDate.getTime(),
        label: candleDate.toLocaleDateString("ru-RU", { day: "2-digit", month: "short" }),
        open,
        high,
        low,
        close,
        volume: Math.max(0.08, +(high - low).toFixed(2)),
        isMorningAnchor: slot === 0 && currDay.isReal
      });
      prevClose = close;
    }
  }
       const latestLog = sortedWeights[sortedWeights.length - 1];
  if (candles.length > 0) {
    const morning8Am = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 8, 0, 0).getTime();
    const updatedTs = (latestLog && latestLog.updatedAt)
      ? Number(latestLog.updatedAt)
      : Math.min(Date.now(), morning8Am);
    const hoursPassed = Math.max(0, (Date.now() - updatedTs) / 3600000);
    const stepNum = Math.min(5, Math.max(1, parseInt(_wvGoalState?.intensity, 10) || 1));
    const maxGainByRegime = dir === "cut"
      ? Math.max(0.20, 0.45 - stepNum * 0.04)
      : (dir === "hold" ? 0.50 : (0.55 + stepNum * 0.10));
    const dayHour = now.getHours() + now.getMinutes() / 60;
    const dayCycle = dayHour >= 7
      ? Math.min(1, (dayHour - 7) / 15)
      : Math.max(0, 1 - (dayHour + 1) / 8);
    const postMealGain = hoursPassed < 0.75 ? 0 : +(maxGainByRegime * dayCycle).toFixed(2);
    const exactNow = +(curW + postMealGain).toFixed(2);
    const lc = candles[candles.length - 1];
    lc.close = exactNow;
    lc.high = +(Math.max(lc.open, exactNow) + (hoursPassed < 0.75 ? 0 : 0.05)).toFixed(2);
    lc.low = +(Math.min(lc.open, exactNow) - (hoursPassed < 0.75 ? 0 : 0.02)).toFixed(2);
  }





    const stages = [];
  let stageStartIdx = 0;
  let stageBase = dayAnchors[0].morning;
  let stageDir = _resolveDayRegimeDir(dayAnchors[0].dt.getTime(), dir);

      const makeBounds = (baseVal, phaseDir) => ({
    low: phaseDir === "cut" ? +(baseVal - 0.35).toFixed(2) : (phaseDir === "hold" ? +(baseVal - 0.35).toFixed(2) : +(baseVal - 0.15).toFixed(2)),
    high: phaseDir === "cut" ? +(baseVal + 1.48).toFixed(2) : (phaseDir === "hold" ? +(baseVal + 1.45).toFixed(2) : +(baseVal + 1.55).toFixed(2))
  });



  for (let d = 1; d < dayAnchors.length; d++) {
    const mVal = dayAnchors[d].morning;
    const dayDir = _resolveDayRegimeDir(dayAnchors[d].dt.getTime(), dir);
    const phaseChanged = dayDir !== stageDir;
    if (phaseChanged || Math.abs(mVal - stageBase) >= 0.45) {
      const b = makeBounds(stageBase, stageDir);
      stages.push({
        startIdx: stageStartIdx,
        endIdx: d * slotsPerDay,
        low: b.low,
        high: b.high,
        dir: stageDir,
        phaseSwitchTo: phaseChanged ? dayDir : null
      });
      stageStartIdx = d * slotsPerDay;
      stageBase = mVal;
      stageDir = dayDir;
    }
  }

  const finalBounds = makeBounds(stageBase, stageDir);
  stages.push({
    startIdx: stageStartIdx,
    endIdx: candles.length,
    low: finalBounds.low,
    high: finalBounds.high,
    dir: stageDir,
    phaseSwitchTo: null
  });

  const activeStage = stages[stages.length - 1];
  return {
    candles,
    stages,
    support: activeStage.low,
    resistance: activeStage.high,
    dir: stageDir
  };



}





function _drawTriColorZone(ctx, x1, x2, lowVal, highVal, yOf, dir) {
  const w = Math.max(2, x2 - x1);
  const yTop = yOf(highVal);
  const yBot = yOf(lowVal);
  const h = Math.max(6, yBot - yTop);
  const bandH = Math.min(14, Math.max(6, h * 0.22));

  if (dir === "hold") {
    // Поддержание: зелёный коридор с полупрозрачными янтарно-жёлтыми бортами сверху и снизу
    ctx.fillStyle = "rgba(16, 185, 129, 0.09)";
    ctx.fillRect(x1, yTop + bandH, w, Math.max(2, h - bandH * 2));

    ctx.fillStyle = "rgba(245, 158, 11, 0.18)";
    ctx.fillRect(x1, yTop, w, bandH);
    ctx.fillRect(x1, yBot - bandH, w, bandH);

    ctx.strokeStyle = "rgba(245, 158, 11, 0.55)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x1, yTop);
    ctx.lineTo(x2, yTop);
    ctx.moveTo(x1, yBot);
    ctx.lineTo(x2, yBot);
    ctx.stroke();
    return;
  }

  if (dir === "cut") {
    // Сушка: тонкая красная зона потолка сверху, зелёный коридор посередине, голубая зона пробоя снизу
    ctx.fillStyle = "rgba(239, 68, 68, 0.16)";
    ctx.fillRect(x1, yTop, w, bandH);
    ctx.strokeStyle = "rgba(239, 68, 68, 0.65)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x1, yTop);
    ctx.lineTo(x2, yTop);
    ctx.stroke();

    ctx.fillStyle = "rgba(16, 185, 129, 0.08)";
    ctx.fillRect(x1, yTop + bandH, w, Math.max(2, h - bandH * 2));

    ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
    ctx.fillRect(x1, yBot - bandH, w, bandH);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.65)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x1, yBot);
    ctx.lineTo(x2, yBot);
    ctx.stroke();
    return;
  }

  // Набор массы: голубая зона пробоя сверху, зелёный коридор посередине, тонкая красная зона поддержки снизу
  ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
  ctx.fillRect(x1, yTop, w, bandH);
  ctx.strokeStyle = "rgba(56, 189, 248, 0.65)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x1, yTop);
  ctx.lineTo(x2, yTop);
  ctx.stroke();

  ctx.fillStyle = "rgba(16, 185, 129, 0.08)";
  ctx.fillRect(x1, yTop + bandH, w, Math.max(2, h - bandH * 2));

  ctx.fillStyle = "rgba(239, 68, 68, 0.16)";
  ctx.fillRect(x1, yBot - bandH, w, bandH);
  ctx.strokeStyle = "rgba(239, 68, 68, 0.65)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x1, yBot);
  ctx.lineTo(x2, yBot);
  ctx.stroke();
}

let _wtPulseRaf = null;

function renderAnalyticsCards(entries = []) {
  const curW = Number(_getLatestWeightValue() || _wvProfile?.weight || currentNutritionPlan?.green_corridor?.current_weight_kg || 0);
  const targetW = Number(_wvProfile?.targetWeight || _wvProfile?.target_weight_kg || currentNutritionPlan?.green_corridor?.target_weight_kg || curW);
  const startW = _getCurrentPhaseStartWeight(curW, targetW);

  const curEl = document.getElementById("anWeightCurrent");
  const goalEl = document.getElementById("anWeightGoalBadge");
  const barEl = document.getElementById("anWeightProgressBar");
  const subEl = document.getElementById("anWeightSubtext");

  if (curEl) curEl.textContent = `${curW.toFixed(1)} кг`;
  if (goalEl) goalEl.textContent = `Цель: ${targetW.toFixed(1)} кг`;

  const totalSpan = Math.abs(targetW - startW);
  const doneSpan = targetW >= startW ? (curW - startW) : (startW - curW);
  const pct = totalSpan > 0.1 ? Math.min(100, Math.max(6, Math.round((doneSpan / totalSpan) * 100))) : 100;
  if (barEl) barEl.style.width = `${pct}%`;
  if (subEl) {
    const leftKg = +(targetW - curW).toFixed(1);
    subEl.textContent = leftKg === 0
      ? "Целевой вес достигнут! Режим удержания формы."
      : `Старт: ${startW.toFixed(1)} кг · До цели: ${leftKg > 0 ? "+" : ""}${leftKg} кг`;
  }

  const box = document.getElementById("topRecordsCards");
  if (!box) return;
  if (!Array.isArray(entries) || !entries.length) {
    box.innerHTML = `<div style="color:#64748b; font-size:12px;">Запиши первую тренировку — здесь появятся твои топ-3 движения.</div>`;
    return;
  }

  const stats = {};
  entries.forEach((item) => {
    const rawName = (item.exercise_name || item.exercise || item.name || "").trim();
    if (!rawName) return;
    const key = rawName.toLowerCase();
    const w = Number(item.weight_kg ?? item.weight ?? 0);
    const reps = Number(item.reps ?? 0);
    const sets = Number(item.sets ?? 1);
    const totalR = reps * Math.max(1, sets);
    if (!stats[key]) {
      stats[key] = { name: rawName, count: 0, maxWeight: 0, maxSessionReps: 0 };
    }
    stats[key].count += 1;
    if (w > stats[key].maxWeight) stats[key].maxWeight = w;
    if (totalR > stats[key].maxSessionReps) stats[key].maxSessionReps = totalR;
  });

  const top3 = Object.values(stats)
    .sort((a, b) => (b.count - a.count) || (b.maxWeight - a.maxWeight))
    .slice(0, 3);

  box.innerHTML = top3.map((ex, i) => {
    const mainMetric = ex.maxWeight > 0
      ? `Макс. вес: <strong style="color:#38bdf8;">${ex.maxWeight} кг</strong>`
      : `Макс. объём: <strong style="color:#00ff88;">${ex.maxSessionReps} повт.</strong>`;
    return `
      <div style="background:#0f172a; border:1px solid #1e293b; border-radius:12px; padding:10px 12px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <div style="font-size:13.5px; font-weight:800; color:#f8fafc;">#${i + 1} ${ex.name}</div>
          <div style="font-size:11.5px; color:#94a3b8; margin-top:2px;">${mainMetric}</div>
        </div>
        <span style="background:rgba(251,191,36,0.14); border:1px solid rgba(251,191,36,0.35); color:#fbbf24; border-radius:8px; padding:4px 8px; font-size:11px; font-weight:800;">
          ${ex.count} тр.
        </span>
      </div>`;
  }).join("");
}



function renderWeightTerminal() {
  const modal = document.getElementById("weightTerminalModal");
  const canvas = document.getElementById("weightTerminalCanvas")
    || document.getElementById("weightChartCanvas")
    || (modal ? modal.querySelector("canvas") : null);
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  if (!canvas.dataset.pinchBound) {
    canvas.dataset.pinchBound = "1";
    canvas.style.touchAction = "none";
    if (canvas.parentElement) canvas.parentElement.style.touchAction = "none";

    canvas.addEventListener("touchstart", (e) => {
      if (e.touches && e.touches.length === 2) {
        e.preventDefault();
        _wtIsDragging = false;
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        _wtPinchStartDist = Math.hypot(dx, dy);
        _wtPinchStartZoomY = _wtZoomY;
        _wtPinchStartZoomX = _wtZoomX;
      } else if (e.touches && e.touches.length === 1) {
        _wtIsDragging = true;
        _wtDragLastX = e.touches[0].clientX;
      }
    }, { passive: false });

    canvas.addEventListener("touchmove", (e) => {
      if (e.touches && e.touches.length === 2 && _wtPinchStartDist > 0) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        const ratio = dist / Math.max(10, _wtPinchStartDist);
        _wtZoomX = Math.min(2.6, Math.max(0.28, _wtPinchStartZoomX * ratio));
        _wtZoomY = Math.min(4.2, Math.max(0.65, _wtPinchStartZoomY / Math.sqrt(ratio)));
        renderWeightTerminal();
      } else if (e.touches && e.touches.length === 1 && _wtIsDragging) {
        e.preventDefault();
        const curX = e.touches[0].clientX;
        const deltaX = _wtDragLastX - curX;
        _wtDragLastX = curX;
        _wtScrollX += deltaX;
        renderWeightTerminal();
      }
    }, { passive: false });

    canvas.addEventListener("touchend", () => {
      _wtIsDragging = false;
    }, { passive: true });

    canvas.addEventListener("dblclick", () => {
      _wtZoomY = 1.0;
      _wtZoomX = 1.0;
      _wtScrollX = 0;
      renderWeightTerminal();
    });
  }

  const dpr = window.devicePixelRatio || 1;
  const wrap = document.getElementById("wtCanvasWrap");
  const rect = (wrap || canvas).getBoundingClientRect();
  const width = Math.max(300, rect.width || window.innerWidth || 360);
  const height = Math.max(280, rect.height || Math.round(window.innerHeight * 0.56) || 340);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const weights = _getWeightLogSeries();
  const daysWindow = Number(_wtDays || 14);
  const targetKg = Number(_wvProfile?.targetWeight || _wvProfile?.target_weight_kg || 70.0);
  const curW = _getLatestWeightValue();
  const goalDir = _resolveTerminalDirection(curW, targetKg);
  const goalStep = _wvGoalState?.intensity || 1;
  const m = _computeGoalMetrics(goalDir, goalStep);
  const fc = _calcPhysiologyForecast(curW, targetKg, goalDir, m.kcal, m.tdee);

  const { candles, stages, support, resistance } = _generateMarketCandles(weights, daysWindow);
  if (!candles.length) return;

  const firstW = candles[0].open;
  const chartLatestW = candles[candles.length - 1].close;
  const diffW = +(chartLatestW - firstW).toFixed(2);
  const diffSign = diffW > 0 ? "+" : "";
  const tickerEl = document.getElementById("wtTickerLine");
  if (tickerEl) {
    tickerEl.textContent = `${chartLatestW.toFixed(2)} кг (${diffSign}${diffW.toFixed(2)} кг) · Коридор: ${support.toFixed(1)}–${resistance.toFixed(1)} кг`;
  }

  const badgeEl = document.getElementById("wtBreakoutBadge");
  if (badgeEl) {
    if (goalDir === "hold") {
      badgeEl.textContent = `БАЛАНС ${support.toFixed(1)}–${resistance.toFixed(1)}`;
    } else if (goalDir === "cut") {
      badgeEl.textContent = curW <= support + 0.15 ? `ПРОБОЙ ВНИЗ ${support.toFixed(1)}` : `ПОТОЛОК ${resistance.toFixed(1)} · СУШКА`;
    } else {
      badgeEl.textContent = curW <= support + 0.15 ? `ПОДДЕРЖКА ${support.toFixed(1)} · РАЗВОРОТ` : `ЦЕЛЬ ЭТАПА ${resistance.toFixed(1)}`;
    }
  }
  const progEl = document.getElementById("wtEnergyProgressBox");
  if (progEl) {
    progEl.innerHTML = goalDir === "hold"
      ? `⚖️ <strong>Удержание веса (${curW.toFixed(1)} кг):</strong> стабильный коридор при норме <strong>${m.kcal} ккал/день</strong>.`
      : `🎯 <strong>Путь до ${targetKg.toFixed(1)} кг:</strong> ~${fc.weeks} нед. (ориентир <strong>${fc.etaDate}</strong>, темп ${fc.weeklyRate > 0 ? "+" : ""}${fc.weeklyRate} кг/нед) при норме <strong>${m.kcal} ккал/день</strong>.`;
  }

  const padLeft = 10;
  const padRight = 56;
  const padTop = 22;
  const padBottom = 26;
  const volHeight = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom - volHeight - 10;

  const isGoalMode = _wtViewMode === "goal";
  const futureStages = isGoalMode
    ? _buildGoalStageSteps(curW, targetKg, goalDir, goalStep, fc.weeklyRate, candles[candles.length - 1].ts)
    : [];

  let rawMin = Math.min(...candles.map((c) => c.low), ...stages.map((s) => s.low));
  let rawMax = Math.max(...candles.map((c) => c.high), ...stages.map((s) => s.high));
  if (isGoalMode || _wtZoomY > 1.35) {
    rawMin = Math.min(rawMin, targetKg - 0.5, ...futureStages.map((s) => s.low));
    rawMax = Math.max(rawMax, targetKg + 0.5, ...futureStages.map((s) => s.high));
  }

  const mid = (rawMin + rawMax) / 2;
  const baseHalfSpan = Math.max(2.35, (rawMax - rawMin) / 2 + 1.15);
  const halfSpan = baseHalfSpan * _wtZoomY;
  const minVal = mid - halfSpan;
  const maxVal = mid + halfSpan;
  const valRange = Math.max(0.8, maxVal - minVal);
  const yOf = (v) => padTop + ((maxVal - v) / valRange) * plotH;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
  ctx.lineWidth = 1;
  const gridSteps = 6;
  for (let i = 0; i <= gridSteps; i++) {
    const val = minVal + (valRange * i) / gridSteps;
    const y = yOf(val);
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();
  }

  const histCandles = isGoalMode ? candles.slice(-Math.min(candles.length, 24)) : candles;
  const rightAirPx = isGoalMode ? 0 : Math.min(48, Math.round(plotW * 0.13));
  const usableHistW = Math.max(80, plotW - rightAirPx);
  const baseHistW = isGoalMode ? Math.round(plotW * 0.34 * _wtZoomX) : Math.round(usableHistW * _wtZoomX);
  const baseStageW = isGoalMode ? Math.max(38, Math.round(112 * _wtZoomX)) : 0;
  const totalFutW = isGoalMode ? baseStageW * futureStages.length : 0;
  const totalContentW = Math.max(plotW, baseHistW + totalFutW + rightAirPx);

  const maxScroll = Math.max(0, totalContentW - plotW);
  if (_wtScrollX < 0) _wtScrollX = 0;
  if (_wtScrollX > maxScroll) _wtScrollX = maxScroll;

  const stepX = baseHistW / Math.max(1, histCandles.length);

  ctx.save();
  ctx.beginPath();
  ctx.rect(padLeft, 0, plotW, height);
  ctx.clip();

  const candleOffset = candles.length - histCandles.length;
    const phaseNames = { cut: "СУШКА", bulk: "МАССА", hold: "БАЛАНС" };
  stages.forEach((st) => {
    const sStart = Math.max(0, st.startIdx - candleOffset);
    const sEnd = Math.min(histCandles.length, st.endIdx - candleOffset);
    if (sEnd <= sStart) return;
    const x1 = padLeft + sStart * stepX - _wtScrollX;
    const x2 = padLeft + sEnd * stepX - _wtScrollX;
    if (x2 < padLeft || x1 > padLeft + plotW) return;
    _drawTriColorZone(ctx, x1, x2, st.low, st.high, yOf, st.dir || goalDir);

    if (st.phaseSwitchTo && x2 > padLeft + 12 && x2 < padLeft + plotW - 12) {
      ctx.save();
      ctx.strokeStyle = "rgba(251, 191, 36, 0.65)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x2, padTop);
      ctx.lineTo(x2, padTop + plotH);
      ctx.stroke();
      ctx.setLineDash([]);

      const tag = `↻ ${phaseNames[st.phaseSwitchTo] || "СМЕНА"}`;
      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 9px Inter, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(tag, x2 + 4, padTop + 12);
      ctx.restore();
    }
  });


  const targetY = yOf(targetKg);
  if (targetY >= padTop - 6 && targetY <= padTop + plotH + 6) {
    ctx.save();
    ctx.strokeStyle = goalDir === "cut" ? "#38bdf8" : "#10b981";
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padLeft, targetY);
    ctx.lineTo(padLeft + plotW, targetY);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = goalDir === "cut" ? "#7dd3fc" : "#34d399";
    ctx.font = "10px Inter, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`Цель: ${targetKg.toFixed(1)} кг`, padLeft + 6, Math.max(padTop + 11, targetY - 5));
  }

  const bodyW = Math.max(2.0, Math.min(5.6, stepX * 0.46));
  const maxVol = Math.max(...histCandles.map((c) => c.volume), 0.2);
  const volTop = height - padBottom - volHeight;

  if (_wtChartType === "line") {
    ctx.strokeStyle = "#00ff88";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    histCandles.forEach((c, idx) => {
      const cx = padLeft + idx * stepX + stepX / 2 - _wtScrollX;
      const cy = yOf(c.close);
      if (idx === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
  }

  histCandles.forEach((c, idx) => {
    const cx = padLeft + idx * stepX + stepX / 2 - _wtScrollX;
    if (cx < padLeft - 15 || cx > padLeft + plotW + 15) return;
    const isBull = c.close >= c.open;
    const color = isBull ? "#10b981" : "#c084fc";

    if (_wtChartType !== "line") {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx, yOf(c.high));
      ctx.lineTo(cx, yOf(c.low));
      ctx.stroke();

      const yOpen = yOf(c.open);
      const yClose = yOf(c.close);
      const topBody = Math.min(yOpen, yClose);
      const hBody = Math.max(2, Math.abs(yClose - yOpen));
      ctx.fillStyle = color;
      ctx.fillRect(cx - bodyW / 2, topBody, bodyW, hBody);
    }

    const vH = (c.volume / maxVol) * (volHeight - 8);
    ctx.fillStyle = isBull ? "rgba(16, 185, 129, 0.30)" : "rgba(192, 132, 252, 0.30)";
    ctx.fillRect(cx - bodyW / 2, volTop + volHeight - vH, bodyW, vH);
  });
  if (isGoalMode && futureStages.length > 0) {
    const futStartX = padLeft + baseHistW - _wtScrollX;
    ctx.save();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.38)";
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(futStartX, padTop);
    ctx.lineTo(futStartX, padTop + plotH);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = goalDir === "cut" ? "#38bdf8" : "#e879f9";
    ctx.lineWidth = 2;
    ctx.beginPath();

    let lastLabelRight = -999;
    futureStages.forEach((fs, idx) => {
      const fx1 = futStartX + idx * baseStageW;
      const fx2 = fx1 + baseStageW;
      _drawTriColorZone(ctx, fx1, fx2, fs.low, fs.high, yOf, fs.dir);

      const yFrom = yOf(fs.fromW ?? curW);
      const yTo = yOf(fs.toW ?? curW);
      const breakX = fx1 + baseStageW * 0.22;
      if (idx === 0) ctx.moveTo(fx1, yFrom);
      ctx.lineTo(breakX, yTo);
      ctx.lineTo(fx2, yTo);

      const centerX = (fx1 + fx2) / 2;
      if (baseStageW >= 44 || idx % 2 === 0 || idx === futureStages.length - 1) {
        const dtStr = new Date(fs.endTs).toLocaleDateString("ru-RU", { day: "2-digit", month: "short" });
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "bold 10px Inter, sans-serif";
        ctx.textAlign = "center";
        const lblY = goalDir === "cut"
          ? Math.min(padTop + plotH - 6, yOf(fs.low) + 12)
          : Math.max(padTop + 11, yOf(fs.high) - 5);
        ctx.fillText(fs.label, centerX, lblY);

        if (centerX - 24 > lastLabelRight) {
          ctx.fillStyle = "#94a3b8";
          ctx.font = "10px Inter, sans-serif";
          ctx.fillText(dtStr, centerX, height - 8);
          lastLabelRight = centerX + 24;
        }
      }
    });
    ctx.stroke();
    ctx.restore();
  }

  const lastIdx = histCandles.length - 1;
  const lastCandle = histCandles[lastIdx];
  const lastX = padLeft + lastIdx * stepX + stepX / 2 - _wtScrollX;
  const lastY = yOf(lastCandle.close);

  ctx.save();
  ctx.strokeStyle = "#10b981";
  ctx.lineWidth = 1.25;
  ctx.setLineDash([2, 4]);
  ctx.beginPath();
  ctx.moveTo(Math.max(padLeft, lastX), lastY);
  ctx.lineTo(padLeft + plotW, lastY);
  ctx.stroke();
  ctx.restore();

  if (lastX >= padLeft && lastX <= padLeft + plotW) {
    const pulsePhase = (performance.now() % 1800) / 1800;
    const haloRadius = 4 + pulsePhase * 9;
    const haloAlpha = Math.max(0, 0.72 * (1 - pulsePhase));

    ctx.save();


        ctx.beginPath();
    ctx.arc(lastX, lastY, haloRadius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(57, 255, 20, ${haloAlpha.toFixed(3)})`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(lastX, lastY, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = "#39ff14";
    ctx.fill();

        ctx.beginPath();
    ctx.arc(lastX, lastY, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();
  }

  const labelStep = Math.max(1, Math.floor(histCandles.length / (isGoalMode ? 2 : 4)));
  ctx.fillStyle = "#8a94a6";
  ctx.font = "11px Inter, sans-serif";
  ctx.textAlign = "center";
  let prevHistDateX = -999;
  for (let i = labelStep; i < histCandles.length - 1; i += labelStep) {
    const cx = padLeft + i * stepX + stepX / 2 - _wtScrollX;
    if (cx > padLeft + 22 && cx < padLeft + plotW - 22 && cx - 28 > prevHistDateX) {
      ctx.fillText(histCandles[i].label, cx, height - 8);
      prevHistDateX = cx + 28;
    }
  }

  ctx.restore();

  ctx.fillStyle = "#8a94a6";
  ctx.font = "11px Inter, sans-serif";
  ctx.textAlign = "left";
  for (let i = 0; i <= gridSteps; i++) {
    const val = minVal + (valRange * i) / gridSteps;
    const y = yOf(val);
    ctx.fillText(val.toFixed(1), padLeft + plotW + 6, y + 4);
  }


  if (targetY >= padTop - 6 && targetY <= padTop + plotH + 6) {
    ctx.fillStyle = "#090e16";
    ctx.fillRect(padLeft + plotW + 3, targetY - 10, padRight - 5, 20);
    ctx.fillStyle = goalDir === "cut" ? "rgba(56, 189, 248, 0.24)" : "rgba(16, 185, 129, 0.24)";
    ctx.fillRect(padLeft + plotW + 3, targetY - 10, padRight - 5, 20);
    ctx.strokeStyle = goalDir === "cut" ? "#38bdf8" : "#10b981";
    ctx.lineWidth = 1;
    ctx.strokeRect(padLeft + plotW + 3, targetY - 10, padRight - 5, 20);

    ctx.fillStyle = goalDir === "cut" ? "#7dd3fc" : "#34d399";
    ctx.font = "bold 10px Inter, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`${targetKg.toFixed(1)}`, padLeft + plotW + 7, targetY + 3);
  }

  ctx.fillStyle = "#10b981";
  ctx.fillRect(padLeft + plotW + 3, lastY - 9, padRight - 5, 18);
  ctx.fillStyle = "#04130d";
  ctx.font = "bold 11px Inter, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(lastCandle.close.toFixed(1), padLeft + plotW + 7, lastY + 4);

  if (modal && !modal.classList.contains("hidden") && !_wtPulseRaf) {
    _wtPulseRaf = requestAnimationFrame(() => {
      _wtPulseRaf = null;
      renderWeightTerminal();
    });
  }
}







async function submitNewWeightPoint() {
    const inp = document.getElementById("wtNewWeightInput");
    const val = parseFloat(inp?.value);
    if (!val || val < 35 || val > 250) return;
    _wvProfile.weight = val;
    localStorage.setItem("wv_profile_v49", JSON.stringify(_wvProfile));
    _recordWeightBar(val);
    if (typeof weightHistory !== "undefined" && Array.isArray(weightHistory)) {
        weightHistory.push({ date: new Date().toISOString(), weight: val });
    }
    inp.value = "";
    _syncGoalCardsUI();
    renderWeightTerminal();
    try {
        await fetch("/coach/ask", {
            method: "POST",
            headers: authHeaders(),
            body: JSON.stringify({ message: `Мой вес ${val}` })
        });
        await Promise.all([loadSupport(), loadNutrition()]);
    } catch (e) {}
}

async function checkAndOpenOnboarding() {
    if (!token) return;
    try {
        const res = await fetch("/auth/me", { headers: authHeaders() });
        if (!res.ok) return;
        const prof = await res.json();
                if (prof.id) {
            _wvProfile.id = prof.id;
            localStorage.setItem("wv_user_id", String(prof.id));
        }

        const prevW = parseFloat(_wvProfile.weight) || 0;
        if (prof.weight_kg) _wvProfile.weight = prof.weight_kg;
        if (prof.target_weight_kg) _wvProfile.targetWeight = prof.target_weight_kg;
        if (prof.height_cm) _wvProfile.height = prof.height_cm;
        if (prof.age) _wvProfile.age = prof.age;
        _wvProfile.gender = prof.gender || _wvProfile.gender || "male";
        if (prof.goal) {
            const mappedDir = prof.goal === "recomp" ? "hold" : prof.goal;
            _wvGoalState.direction = mappedDir;
            localStorage.setItem("wv_goal_state", JSON.stringify(_wvGoalState));
        }
        localStorage.setItem("wv_profile_v49", JSON.stringify(_wvProfile));
        if (prof.work_schedule && !localStorage.getItem("wv_shift_mode_v1")) {
            localStorage.setItem("wv_shift_mode_v1", prof.work_schedule);
        }
        if (!localStorage.getItem("wv_shift_anchor_2x2")) {
            localStorage.setItem("wv_shift_anchor_2x2", new Date().toLocaleDateString("sv-SE"));
        }
        if (prof.weight_kg) {
            _recordWeightBar(prof.weight_kg);
        }
        _syncGoalCardsUI();
        if (typeof loadNutrition === "function") loadNutrition();

        renderWeightTerminal();


        if (prof.is_onboarded === false) {
            const m = document.getElementById("onboardingWelcomeModal");
            if (m) {
                const nameInp = document.getElementById("obNameInput");
                if (nameInp && prof.username) nameInp.value = prof.username;
                m.classList.remove("hidden");
                m.style.display = "flex";
            }
        }
    } catch (e) {}
}

async function submitOnboardingWizard() {
    const minW = parseFloat(document.getElementById("obMinWeightInput")?.value) || null;
    const maxW = parseFloat(document.getElementById("obMaxWeightInput")?.value) || null;
    const payload = {
        full_name: (document.getElementById("obNameInput")?.value || "").trim() || "Атлет",
        gender: document.getElementById("obGenderSelect")?.value || "male",
        age: parseInt(document.getElementById("obAgeInput")?.value) || 35,
        height_cm: parseFloat(document.getElementById("obHeightInput")?.value) || 168,
        weight_kg: parseFloat(document.getElementById("obWeightInput")?.value) || 60.0,
        target_weight_kg: parseFloat(document.getElementById("obTargetInput")?.value) || 57.0,
        work_type: document.getElementById("obWorkTypeSelect")?.value || "mixed",
        work_schedule: document.getElementById("obScheduleSelect")?.value || "2/2",
        goal: document.getElementById("obGoalSelect")?.value || "recomp",
        experience_years: parseFloat(document.getElementById("obExperienceSelect")?.value) || 0.2,
        workouts_per_week: 3
    };
    const res = await fetch("/auth/onboarding", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(payload)
    });
    if (res.ok) {
        const actMap = { sedentary: 1.375, mixed: 1.55, physical: 1.725, sport: 1.95 };
        _wvProfile = {
            age: payload.age,
            height: payload.height_cm,
            weight: payload.weight_kg,
            targetWeight: payload.target_weight_kg,
            gender: payload.gender,
            activity: actMap[payload.work_type] || 1.55,
            knownMinW: minW,
            knownMaxW: maxW
        };
        localStorage.setItem("wv_profile_v49", JSON.stringify(_wvProfile));

        const startDir = payload.goal === "recomp" ? "hold" : payload.goal;
        const startIntensity = payload.goal === "cut" ? 2 : 1;
        const mCalc = _computeGoalMetrics(startDir, startIntensity);
        _wvGoalState = {
            direction: startDir,
            intensity: startIntensity,
            prevDirection: startDir,
            targetKcal: mCalc.kcal
        };
        localStorage.setItem("wv_goal_state", JSON.stringify(_wvGoalState));
        _recordGoalRegime(startDir, Number(payload.target_weight_kg || 70));



        localStorage.removeItem("wv_weight_logs_v1");
        _recordWeightBar(payload.weight_kg);
        const m = document.getElementById("onboardingWelcomeModal");
        if (m) { m.classList.add("hidden"); m.style.display = "none"; }
        _syncGoalCardsUI();
        renderWeightTerminal();
        await Promise.all([loadSupport(), loadNutrition()]);
    }
}

const LEGEND_QUOTES_POOL = [
    "«Сила не приходит от побед. Твоя борьба развивает твою силу». — Арнольд Шварценеггер",
    "«Железо никогда не врёт. Двести фунтов — это всегда двести фунтов». — Генри Роллинз",
    "«Стимулируй мышцу, а не уничтожай её. Рост происходит во время восстановления». — Ли Хейни",
    "«Дисциплина — это решение делать то, чего очень не хочется делать, чтобы достичь того, чего очень хочется достичь». — Джон Максвелл",
    "«Последние три-четыре повторения — вот что заставляет мышцу расти. Это отделяет чемпиона от всех остальных». — Арнольд Шварценеггер",
    "«Тяжёлая тренировка должна быть короткой, интенсивной и редкой». — Майк Ментцер",
    "«Не считай дни — сделай так, чтобы каждый день считался». — Мохаммед Али",
    "«Успех в зале строится не на одном подвиге, а на сотне спокойных, системных тренировок». — Дориан Йейтс",
    "«Терпение и постоянство побеждают любую генетику». — Фрэнк Зейн",
    "«Никто не поднимет эту штангу за тебя. Либо ты делаешь шаг к грифу, либо остаёшься там же». — Том Платц",
    "«Тело достигает всего, во что верит разум». — Наполеон Хилл",
    "«Самая тяжёлая тренировка — та, на которую ты не пришёл. Всё остальное — просто работа». — Ронни Колеман"
];

function _initClubCardAndDailyQuote() {
    const qBox = document.getElementById("dailyQuoteBox");
    if (qBox) {
        const dayIndex = Math.floor(Date.now() / 86400000) % LEGEND_QUOTES_POOL.length;
        qBox.textContent = LEGEND_QUOTES_POOL[dayIndex];
    }
    const rawUser = (_wvProfile.fullName || document.getElementById("profileModalName")?.textContent || localStorage.getItem("wv_username") || "АТЛЕТ").trim();
    const parts = rawUser.split(/\s+/);
    const fName = _wvProfile.firstName || parts[0] || "АТЛЕТ";
    const lName = _wvProfile.lastName !== undefined ? _wvProfile.lastName : parts.slice(1).join(" ");
    const cardDisplay = (_wvProfile.showLastNameOnCard && lName) ? `${fName} ${lName}` : fName;

    let hash = 0;
    for (let i = 0; i < rawUser.length; i++) hash = ((hash << 5) - hash) + rawUser.charCodeAt(i);
    const numId = String(Math.abs(hash % 8999) + 1001);
    const codeStr = `WV-${numId}-2026`;

    const holderEl = document.getElementById("clubCardHolderName");
    if (holderEl) holderEl.textContent = `АТЛЕТ • ${cardDisplay.toUpperCase()}`;
    const metaEl = document.getElementById("clubCardMemberCode");
    if (metaEl) metaEl.textContent = `ID: ${codeStr}`;
    const numEl = document.getElementById("clubBarcodeNumberText");
    if (numEl) numEl.textContent = codeStr;

    const svgBox = document.getElementById("clubBarcodeSvgBox");
    if (svgBox) {
        let bars = "";
        let x = 2;
        const seedStr = codeStr + rawUser;
        for (let i = 0; i < 46; i++) {
            const code = seedStr.charCodeAt(i % seedStr.length) + i * 7;
            const w = (code % 3 === 0) ? 3 : ((code % 2 === 0) ? 2 : 1);
            if (i % 2 === 0) bars += `<rect x="${x}" y="0" width="${w}" height="42" fill="#0f172a"/>`;
            x += w + 1.5;
        }
        svgBox.innerHTML = `<svg viewBox="0 0 ${Math.ceil(x)} 42" style="height:42px; max-width:100%;">${bars}</svg>`;
    }
}



function initV49Modules() {
     if (typeof applyAppTranslations === "function") applyAppTranslations(localStorage.getItem("wv_lang") || "ru");


    _syncAvatarUI();
    _initClubCardAndDailyQuote();
    _syncGoalCardsUI();
    renderWeightTerminal();
    checkAndOpenOnboarding();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initV49Modules);
} else {
    initV49Modules();
}

// === АВТО-ТРЕКЕР КАЛОРИЙ И КБЖУ ПО ТЕКУЩЕМУ ВРЕМЕНИ ДНЯ (v95) ===
function openKcalAutoModal() {
    const m = document.getElementById("kcalAutoModal");
    if (!m) return;
    renderKcalAutoModal();
    m.classList.remove("hidden");
    m.style.display = "flex";
}

function closeKcalAutoModal() {
    const m = document.getElementById("kcalAutoModal");
    if (!m) return;
    m.classList.add("hidden");
    m.style.display = "none";
}

function renderKcalAutoModal() {

    const dir = _wvGoalState?.direction || "bulk";
    const step = parseInt(_wvGoalState?.intensity) || 1;
    const m = _computeGoalMetrics(dir, step);
    const now = new Date();
    const timeStr = now.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

    const shares = dir === "cut"
        ? [0.24, 0.32, 0.15, 0.21, 0.08]
        : (dir === "hold" ? [0.25, 0.33, 0.15, 0.20, 0.07] : [0.25, 0.33, 0.15, 0.20, 0.07]);

    const schedule = [
        { name: "Завтрак", at: 9.0, share: shares[0] },
        { name: "Обед", at: 13.5, share: shares[1] },
        { name: "Полдник", at: 16.5, share: shares[2] },
        { name: "Ужин", at: 19.5, share: shares[3] },
        { name: "На ночь", at: 22.0, share: shares[4] }
    ];


    const effStates = _getEffectiveMealStates();
    const hasManualOverrides = Object.keys(_getMealOverridesToday()).length > 0;
    let doneShare = 0;
    let nextMeal = null;

    const timelineHtml = schedule.map((s, idx) => {
        const passed = Boolean(effStates[idx]);
        if (passed) doneShare += s.share;
        else if (!nextMeal) nextMeal = s;
        const mKcal = Math.round(m.kcal * s.share);
        const timeSub = ` (после ${String(Math.floor(s.at)).padStart(2, "0")}:${s.at % 1 ? "30" : "00"})`;
        return `<div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px solid #1e293b; color:${passed ? "#34d399" : "#94a3b8"};">` +
            `<span>${passed ? "✓" : "○"} <strong>${s.name}</strong>${timeSub}</span>` +
            `<span>${mKcal} ккал</span></div>`;
    }).join("");

    const estKcal = Math.round(m.kcal * doneShare);
    const remKcal = Math.max(0, m.kcal - estKcal);
    const remProt = Math.max(0, Math.round(m.prot * (1 - doneShare)));
    const remFat = Math.max(0, Math.round(m.fat * (1 - doneShare)));
    const remCarbs = Math.max(0, Math.round(m.carbs * (1 - doneShare)));
    const pct = Math.min(100, Math.round(doneShare * 100));

    document.getElementById("kcalAutoTimeBadge").textContent = hasManualOverrides
        ? `СИНХРОНИЗИРОВАНО С МЕНЮ • ${pct}% ДНЯ`
        : `АВТО-РАСЧЁТ НА ${timeStr} • ${pct}% ДНЯ`;
    document.getElementById("kcalAutoConsumedVal").textContent = `${hasManualOverrides ? "" : "~"}${estKcal} / ${m.kcal} ккал`;
    document.getElementById("kcalAutoProgressBar").style.width = `${pct}%`;
    document.getElementById("kcalAutoMealsTimeline").innerHTML = timelineHtml;

    document.getElementById("kcalAutoMacrosGrid").innerHTML =
        `<div style="background:#0f172a; padding:6px; border-radius:8px; border:1px solid #1e293b;"><div style="color:#94a3b8; font-size:10px;">Осталось Б</div><strong style="color:#34d399;">${remProt} г</strong></div>` +
        `<div style="background:#0f172a; padding:6px; border-radius:8px; border:1px solid #1e293b;"><div style="color:#94a3b8; font-size:10px;">Осталось Ж</div><strong style="color:#fbbf24;">${remFat} г</strong></div>` +
        `<div style="background:#0f172a; padding:6px; border-radius:8px; border:1px solid #1e293b;"><div style="color:#94a3b8; font-size:10px;">Осталось У</div><strong style="color:#38bdf8;">${remCarbs} г</strong></div>`;

    const tipEl = document.getElementById("kcalAutoSmartTip");
    if (remKcal === 0) {
        tipEl.innerHTML = `🏁 <strong>План дня закрыт (${m.kcal} ккал)!</strong> Организм получил полную норму на восстановление и рост.`;
    } else {
        const milkHint = remCarbs >= 60 ? " Для лёгкости ЖКТ часть углеводов удобно закрыть протеином на 350 мл молока (~210 ккал)." : "";
        tipEl.innerHTML = `⚡ <strong>До конца дня осталось добрать ~${remKcal} ккал</strong> (Б: ${remProt} г / У: ${remCarbs} г). Ближайший приём: <strong>${nextMeal ? nextMeal.name : "Ужин"}</strong>.${milkHint}`;
    }
}


// === УНИВЕРСАЛЬНЫЙ ОРГАНАЙЗЕР ГРАФИКОВ (ЧАСТЬ 1/2) ===
let _shiftCalYear = new Date().getFullYear();
let _shiftCalMonth = new Date().getMonth();
let _shiftSelectedDate = new Date().toLocaleDateString("sv-SE");
const _ruProdCalCache = {};

async function _ensureRuProdCalendar(year) {
    const key = `wv_ru_prod_cal_${year}`;
    if (_ruProdCalCache[year]) return _ruProdCalCache[year];
    const saved = localStorage.getItem(key);
    if (saved && saved.length >= 365) { _ruProdCalCache[year] = saved; return saved; }
    try {
        const apiUrl = "https://" + "isdayoff.ru/api/getdata?year=" + year + "&pre=0";
        const res = await fetch(apiUrl);

        if (res.ok) {
            const raw = (await res.text()).trim();
            if (/^[0124]{365,366}$/.test(raw)) { localStorage.setItem(key, raw); _ruProdCalCache[year] = raw; return raw; }
        }
    } catch (e) {}
    return null;
}

function _isOfficialRuNonWorkingDay(dateStr) {
    const [yStr, mStr, dStr] = dateStr.split("-");
    const year = parseInt(yStr, 10);
    const dt = new Date(year, parseInt(mStr, 10) - 1, parseInt(dStr, 10));
    const mapStr = _ruProdCalCache[year] || localStorage.getItem(`wv_ru_prod_cal_${year}`);
    if (mapStr && mapStr.length >= 365) {
        const dayIdx = Math.round((dt - new Date(year, 0, 1)) / 86400000);
        if (mapStr[dayIdx] === "1") return true;
        if (mapStr[dayIdx] === "0" || mapStr[dayIdx] === "2") return false;
    }
    const baseHolidays = ["01-01","01-02","01-03","01-04","01-05","01-06","01-07","01-08","02-23","03-08","05-01","05-09","06-12","11-04"];
    return dt.getDay() === 0 || dt.getDay() === 6 || baseHolidays.includes(`${mStr}-${dStr}`);
}

function _isRuStateHolidayBadge(dateStr) {
    const baseHolidays = ["01-01","01-02","01-03","01-04","01-05","01-06","01-07","01-08","02-23","03-08","05-01","05-09","06-12","11-04"];
    return baseHolidays.includes(dateStr.slice(5));
}

async function openShiftPlannerModal() {
    const m = document.getElementById("shiftPlannerModal");
    if (!m) return;
    const mode = localStorage.getItem("wv_shift_mode_v1") || "5/2";
    const modeSel = document.getElementById("shiftModeSelect");
    if (modeSel) modeSel.value = mode;
    const anchorInp = document.getElementById("shiftAnchorDateInp");
    if (anchorInp) anchorInp.value = localStorage.getItem("wv_shift_anchor_2x2") || new Date().toLocaleDateString("sv-SE");
    _toggleShiftAnchorVisibility(mode);
    m.classList.remove("hidden");
    m.style.display = "flex";
    renderShiftPlannerCalendar();
    await _ensureRuProdCalendar(_shiftCalYear);
    renderShiftPlannerCalendar();
}

function closeShiftPlannerModal() {
    const m = document.getElementById("shiftPlannerModal");
    if (m) { m.classList.add("hidden"); m.style.display = "none"; }
}
// === УНИВЕРСАЛЬНЫЙ ОРГАНАЙЗЕР ГРАФИКОВ (ЧАСТЬ 2/2) ===
function _toggleShiftAnchorVisibility(mode) {
    const wrap = document.getElementById("shiftAnchorWrap");
    if (wrap) wrap.style.display = ["2/2", "3/3", "1/3"].includes(mode) ? "flex" : "none";
}

function changeShiftScheduleMode(mode) {
    localStorage.setItem("wv_shift_mode_v1", mode);
    _toggleShiftAnchorVisibility(mode);
    renderShiftPlannerCalendar();
}

function setShiftAnchorDate(dateIso) {
    if (dateIso) { localStorage.setItem("wv_shift_anchor_2x2", dateIso); renderShiftPlannerCalendar(); }
}

async function changeShiftCalMonth(delta) {
    _shiftCalMonth += delta;
    if (_shiftCalMonth < 0) { _shiftCalMonth = 11; _shiftCalYear--; }
    else if (_shiftCalMonth > 11) { _shiftCalMonth = 0; _shiftCalYear++; }
    renderShiftPlannerCalendar();
    await _ensureRuProdCalendar(_shiftCalYear);
    renderShiftPlannerCalendar();
}

function _getDayWorkStatus(dateStr) {
    const mode = localStorage.getItem("wv_shift_mode_v1") || "5/2";
    const isHoliday = _isRuStateHolidayBadge(dateStr);
    if (mode === "free") return { isWork: false, isHoliday };
    if (mode === "5/2") return { isWork: !_isOfficialRuNonWorkingDay(dateStr), isHoliday };
    const anchor = localStorage.getItem("wv_shift_anchor_2x2") || new Date().toLocaleDateString("sv-SE");
    const diff = Math.round((new Date(dateStr + "T00:00:00") - new Date(anchor + "T00:00:00")) / 86400000);
    if (mode === "2/2") { const m = ((diff % 4) + 4) % 4; return { isWork: m === 0 || m === 1, isHoliday }; }
    if (mode === "3/3") { const m = ((diff % 6) + 6) % 6; return { isWork: m >= 0 && m <= 2, isHoliday }; }
    if (mode === "1/3") { const m = ((diff % 4) + 4) % 4; return { isWork: m === 0, isHoliday }; }
    return { isWork: false, isHoliday };
}

function selectShiftDay(dateStr) { _shiftSelectedDate = dateStr; renderShiftPlannerCalendar(); }

function addShiftDayTask() {
    const inp = document.getElementById("shiftNewTaskInput");
    const txt = (inp?.value || "").trim();
    if (!txt) return;
    const allTasks = JSON.parse(localStorage.getItem("wv_daily_tasks_v1") || "{}");
    if (!Array.isArray(allTasks[_shiftSelectedDate])) allTasks[_shiftSelectedDate] = [];
    allTasks[_shiftSelectedDate].push({ text: txt, done: false });
    localStorage.setItem("wv_daily_tasks_v1", JSON.stringify(allTasks));
    inp.value = "";
    renderShiftPlannerCalendar();
}

function toggleShiftTask(idx) {
    const allTasks = JSON.parse(localStorage.getItem("wv_daily_tasks_v1") || "{}");
    if (allTasks[_shiftSelectedDate]?.[idx]) {
        allTasks[_shiftSelectedDate][idx].done = !allTasks[_shiftSelectedDate][idx].done;
        localStorage.setItem("wv_daily_tasks_v1", JSON.stringify(allTasks));
        renderShiftPlannerCalendar();
    }
}

function deleteShiftTask(idx) {
    const allTasks = JSON.parse(localStorage.getItem("wv_daily_tasks_v1") || "{}");
    if (allTasks[_shiftSelectedDate]) {
        allTasks[_shiftSelectedDate].splice(idx, 1);
        localStorage.setItem("wv_daily_tasks_v1", JSON.stringify(allTasks));
        renderShiftPlannerCalendar();
    }
}

function renderShiftPlannerCalendar() {
    const grid = document.getElementById("shiftCalendarGrid");
    const title = document.getElementById("shiftCalMonthTitle");
    if (!grid || !title) return;

    const monthsRu = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
    title.textContent = `${monthsRu[_shiftCalMonth]} ${_shiftCalYear}`;

    const allTasks = JSON.parse(localStorage.getItem("wv_daily_tasks_v1") || "{}");
    const schedMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
    const workoutDates = new Set(allWorkoutsCache.map(w => w.created_at ? new Date(w.created_at).toLocaleDateString("sv-SE") : ""));
    const firstDay = new Date(_shiftCalYear, _shiftCalMonth, 1).getDay();
    const startOffset = firstDay === 0 ? 6 : firstDay - 1;
    const daysInMonth = new Date(_shiftCalYear, _shiftCalMonth + 1, 0).getDate();

    grid.innerHTML = "";
    for (let i = 0; i < startOffset; i++) grid.innerHTML += `<div></div>`;

    for (let day = 1; day <= daysInMonth; day++) {
        const dStr = `${_shiftCalYear}-${String(_shiftCalMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const st = _getDayWorkStatus(dStr);
        const hasWorkout = workoutDates.has(dStr);
        const hasPlan = !hasWorkout && Array.isArray(schedMap[dStr]) && schedMap[dStr].length > 0;
        const hasTasks = Array.isArray(allTasks[dStr]) && allTasks[dStr].length > 0;

        let bg = "#0f172a", border = "1px solid #1e293b", color = "#e2e8f0";
        if (st.isHoliday && !st.isWork) { bg = "rgba(244,63,94,0.16)"; border = "1px solid rgba(244,63,94,0.5)"; color = "#fda4af"; }
        else if (st.isWork) { bg = "rgba(245,158,11,0.16)"; border = "1px solid rgba(245,158,11,0.5)"; color = "#fbbf24"; }
        if (dStr === _shiftSelectedDate) border = "2px solid #00ff88";

        const dots = [
            hasWorkout ? `<span style="width:4px;height:4px;border-radius:50%;background:#34d399;"></span>` : "",
            hasPlan ? `<span style="width:4px;height:4px;border-radius:50%;background:#c084fc;"></span>` : "",
            hasTasks ? `<span style="width:4px;height:4px;border-radius:50%;background:#38bdf8;"></span>` : ""
        ].join("");

        grid.innerHTML += `<button type="button" onclick="selectShiftDay('${dStr}')" style="background:${bg}; border:${border}; border-radius:9px; padding:5px 2px; cursor:pointer; color:${color}; font-size:12px; font-weight:700;"><div>${day}</div><div style="display:flex; justify-content:center; gap:2px; height:5px; margin-top:2px;">${dots}</div></button>`;
    }

    const parts = _shiftSelectedDate.split("-");
    const selSt = _getDayWorkStatus(_shiftSelectedDate);
    const statusLabel = selSt.isWork ? (selSt.isHoliday ? "🟠 Смена в праздник" : "🟠 Рабочий день") : (selSt.isHoliday ? "🔴 Гос. праздник РФ" : "🟢 Выходной день");
    const hdr = document.getElementById("shiftSelectedDayHeader");
    if (hdr) hdr.textContent = `${parts[2]}.${parts[1]}.${parts[0]} • ${statusLabel}`;

    const listEl = document.getElementById("shiftDayTasksList");
    if (listEl) {
        const dayTasks = allTasks[_shiftSelectedDate] || [];
        listEl.innerHTML = dayTasks.length === 0
            ? `<div style="color:#64748b; font-size:11.5px;">Задач на этот день пока нет.</div>`
            : dayTasks.map((t, idx) => `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; padding:5px 0; border-bottom:1px solid #1e293b;"><label style="display:flex; align-items:center; gap:7px; cursor:pointer; flex:1; margin:0; text-decoration:${t.done ? "line-through" : "none"}; color:${t.done ? "#64748b" : "#f1f5f9"};"><input type="checkbox" ${t.done ? "checked" : ""} onchange="toggleShiftTask(${idx})" style="width:15px; height:15px; margin:0; accent-color:#00ff88;"><span>${escapeHtml(t.text)}</span></label><button type="button" onclick="deleteShiftTask(${idx})" style="background:none; border:none; color:#fb7185; cursor:pointer; font-size:13px;">✕</button></div>`).join("");
    }
}
async function syncScheduledPlansFromServer() {
    if (!token || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
    try {
        const localMap = JSON.parse(localStorage.getItem("wv_scheduled_plans") || "{}");
        const res = await fetch("/workouts/scheduled-plans", { headers: authHeaders() });
        if (!res.ok) return;
        const data = await res.json();
        const serverMap = data.plans || {};
        const merged = { ...serverMap, ...localMap };
        localStorage.setItem("wv_scheduled_plans", JSON.stringify(merged));
        if (Object.keys(localMap).length > 0) {
            await fetch("/workouts/scheduled-plans", {
                method: "PUT",
                headers: authHeaders(),
                body: JSON.stringify({ plans: merged })
            });
        }
        renderCalendar();
        renderCalDayDetails(selectedDateStr);
    } catch (e) {}
}

const _origSetItem = localStorage.setItem.bind(localStorage);
localStorage.setItem = function(key, val) {
    _origSetItem(key, val);
    if (key === "wv_scheduled_plans" && token && navigator.onLine !== false) {
        try {
            fetch("/workouts/scheduled-plans", {
                method: "PUT",
                headers: authHeaders(),
                body: JSON.stringify({ plans: JSON.parse(val || "{}") })
            }).catch(() => {});
        } catch (e) {}
    }
};

window.addEventListener("load", () => { setTimeout(syncScheduledPlansFromServer, 600); });
// Авто-перевод динамических блоков (меню, карточки цели, наставник и цитаты)
const _origSyncGoalCardsUI_i18n = _syncGoalCardsUI;
_syncGoalCardsUI = function() {
    _origSyncGoalCardsUI_i18n();
    if (typeof applyAppTranslations === "function") {
        applyAppTranslations(localStorage.getItem("wv_lang") || "ru");
    }
};

const _origRenderSampleMenu_i18n = renderSampleMenu;
renderSampleMenu = function() {
    _origRenderSampleMenu_i18n();
    if (typeof applyAppTranslations === "function") {
        applyAppTranslations(localStorage.getItem("wv_lang") || "ru");
    }
};

const _origLoadSupport_i18n = loadSupport;
loadSupport = async function() {
    await _origLoadSupport_i18n();
    if (typeof applyAppTranslations === "function") {
        applyAppTranslations(localStorage.getItem("wv_lang") || "ru");
    }
};
const _origLoadAnalytics_i18n = loadAnalytics;
loadAnalytics = async function() {
    await _origLoadAnalytics_i18n();
    if (typeof applyAppTranslations === "function") {
        applyAppTranslations(localStorage.getItem("wv_lang") || "ru");
    }
};

const _origRenderCalDayDetails_i18n = renderCalDayDetails;
renderCalDayDetails = function(dateStr) {
    _origRenderCalDayDetails_i18n(dateStr);
    if (typeof applyAppTranslations === "function") {
        applyAppTranslations(localStorage.getItem("wv_lang") || "ru");
    }
};

