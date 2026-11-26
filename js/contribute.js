"use strict";

// Все изменения ограничены экраном «Предложить историю».
const contributionForm = document.getElementById("contributeForm");
const contributionSubmit = document.getElementById("contributeSubmit");
const contributionStatus = document.getElementById("contributeStatus");
const captchaHelp = document.getElementById("contributeCaptchaHelp");
const contributionCaptcha = document.getElementById("contributeTurnstile");
const contributionSuccess = document.getElementById("contributeSuccess");
const config = window.WOMEN_VICTORY_CONFIG || {};

let contributionReturnScreen = welcome;
let captchaToken = "";
let captchaWidgetId = null;
let captchaLoadPromise = null;
let formSending = false;

function contributionIsConfigured() {
    try {
        const endpoint = new URL(config.functionUrl);
        return endpoint.protocol === "https:" &&
            endpoint.hostname.endsWith(".supabase.co") &&
            endpoint.pathname.endsWith("/functions/v1/submit-heroine") &&
            typeof config.turnstileSiteKey === "string" &&
            config.turnstileSiteKey.trim().length > 10;
    } catch {
        return false;
    }
}

function contributionNotice(message) {
    contributionStatus.textContent = message;
}

function loadCaptchaLibrary() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (captchaLoadPromise) return captchaLoadPromise;
    captchaLoadPromise = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        s.async = true;
        s.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile не загрузился"));
        s.onerror = () => reject(new Error("Нет доступа к проверке Cloudflare"));
        document.head.appendChild(s);
    }).catch(error => {
        captchaLoadPromise = null;
        throw error;
    });
    return captchaLoadPromise;
}

async function showContribution(fromScreen) {
    contributionReturnScreen = fromScreen;
    contributionNotice("");
    contributionSuccess.hidden = true;
    contributionForm.hidden = false;
    showScreen(contribute);

    if (!contributionIsConfigured()) {
        captchaHelp.textContent = "Форма готова для просмотра. Для отправки заявок необходимо заполнить публичные настройки в js/config.js.";
        contributionSubmit.disabled = true;
        return;
    }

    contributionSubmit.disabled = false;
    captchaHelp.textContent = "Загружаем проверку безопасности...";
    try {
        const turnstile = await loadCaptchaLibrary();
        if (captchaWidgetId === null) {
            captchaWidgetId = turnstile.render(contributionCaptcha, {
                sitekey: config.turnstileSiteKey,
                action: "submit_heroine",
                theme: "light",
                callback: token => { captchaToken = token; captchaHelp.textContent = "Проверка пройдена."; },
                "expired-callback": () => { captchaToken = ""; captchaHelp.textContent = "Проверка истекла. Пройдите её ещё раз."; },
                "error-callback": () => { captchaToken = ""; captchaHelp.textContent = "Не удалось пройти проверку. Обновите страницу и попробуйте снова."; }
            });
        }
        captchaHelp.textContent = captchaToken ? "Проверка пройдена." : "Пройдите проверку безопасности, чтобы отправить историю.";
    } catch (error) {
        captchaToken = "";
        captchaHelp.textContent = "Проверка Cloudflare недоступна. Проверьте подключение к интернету.";
        contributionSubmit.disabled = true;
    }
}

document.getElementById("suggestStoryButton").addEventListener("click", () => showContribution(welcome));
document.getElementById("catalogSuggestButton").addEventListener("click", () => showContribution(catalog));
document.getElementById("contributeBackButton").addEventListener("click", () => showScreen(contributionReturnScreen));
document.getElementById("contributeHomeButton").addEventListener("click", () => showScreen(welcome));

function getOptionalYear(input) {
    if (!input.value.trim()) return null;
    const year = Number(input.value);
    return Number.isInteger(year) && year >= 1800 && year <= 2026 ? year : NaN;
}

contributionForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (formSending) return;
    if (!contributionIsConfigured()) { contributionNotice("Отправка пока не настроена."); return; }
    if (!contributionForm.reportValidity()) return;

    const birthYear = getOptionalYear(document.getElementById("submissionBirthYear"));
    const deathYear = getOptionalYear(document.getElementById("submissionDeathYear"));
    if (Number.isNaN(birthYear) || Number.isNaN(deathYear) ||
        (birthYear !== null && deathYear !== null && deathYear < birthYear)) {
        contributionNotice("Пожалуйста, проверьте годы жизни.");
        return;
    }
    if (!captchaToken) { contributionNotice("Сначала пройдите проверку Cloudflare."); return; }

    const fd = new FormData(contributionForm);
    const payload = {
        full_name: String(fd.get("full_name") || "").trim(),
        birth_year: birthYear,
        death_year: deathYear,
        war_role: String(fd.get("war_role") || "").trim(),
        story: String(fd.get("story") || "").trim(),
        source_details: String(fd.get("source_details") || "").trim(),
        photo_url: String(fd.get("photo_url") || "").trim(),
        contact_email: String(fd.get("contact_email") || "").trim(),
        captcha_token: captchaToken
    };

    // Валидация на клиенте удобна, но сервер проверяет всё повторно.
    if (payload.photo_url && !payload.photo_url.startsWith("https://")) {
        contributionNotice("Ссылка на фотографию должна начинаться с https://");
        return;
    }

    formSending = true;
    contributionSubmit.disabled = true;
    contributionSubmit.textContent = "Отправляем...";
    contributionNotice("Отправляем заявку на проверку...");

    try {
        const response = await fetch(config.functionUrl, {
            method: "POST",
            mode: "cors",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        let result = {};
        try { result = await response.json(); } catch { /* показываем общую ошибку */ }

        if (!response.ok || result.success !== true) {
            throw new Error(result.error || `Сервис вернул ошибку (${response.status}).`);
        }
        contributionForm.reset();
        contributionForm.hidden = true;
        contributionSuccess.hidden = false;
        contributionNotice("");
        window.scrollTo(0, 0);
    } catch (error) {
        contributionNotice(error instanceof TypeError
            ? "Не удалось связаться с Supabase. Проверьте интернет и настройки функции."
            : (error.message || "Не удалось отправить заявку."));
    } finally {
        formSending = false;
        contributionSubmit.disabled = false;
        contributionSubmit.textContent = "Отправить на проверку →";
        captchaToken = "";
        if (window.turnstile && captchaWidgetId !== null) {
            window.turnstile.reset(captchaWidgetId);
        }
    }
});
