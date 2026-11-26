
"use strict";

// Панель администратора «Женщины Победы»
(() => {
    const config = window.WOMEN_VICTORY_CONFIG || {};

    const loginSection = document.getElementById("adminLogin");
    const dashboard = document.getElementById("adminDashboard");
    const loginForm = document.getElementById("adminLoginForm");
    const loginButton = document.getElementById("adminLoginButton");
    const status = document.getElementById("adminStatus");
    const submissions = document.getElementById("adminSubmissions");

    function showMessage(message) {
        status.textContent = message;
    }

    // Проверяем публичные настройки
    let supabaseClient;

    try {
        const functionUrl = new URL(config.functionUrl);

        if (
            functionUrl.protocol !== "https:" ||
            !functionUrl.hostname.endsWith(".supabase.co") ||
            !config.supabasePublishableKey?.startsWith("sb_publishable_") ||
            !window.supabase
        ) {
            throw new Error("Не заполнены настройки Supabase");
        }

        supabaseClient = window.supabase.createClient(
            functionUrl.origin,
            config.supabasePublishableKey,
            {
                auth: {
                    persistSession: false,
                    autoRefreshToken: false,
                    detectSessionInUrl: false
                }
            }
        );
    } catch {
        showMessage("Не удалось подключить Supabase. Проверьте js/config.js.");
        loginButton.disabled = true;
        return;
    }

    // Отправляем запрос в защищённую серверную функцию
    async function moderatorRequest(body) {
        const { data, error } = await supabaseClient.functions.invoke(
            "moderate-heroine",
            { body }
        );

        if (error) {
            let message = error.message || "Ошибка сервера";

            if (error.context?.json) {
                try {
                    const details = await error.context.json();
                    message = details.error || details.message || message;
                } catch {
                    // Используем стандартный текст ошибки
                }
            }

            throw new Error(message);
        }

        if (!data || data.success !== true) {
            throw new Error(data?.error || "Неожиданный ответ сервера");
        }

        return data;
    }

    // Безопасно выводим текст заявки
    function addField(card, label, value) {
        if (value === null || value === undefined || value === "") {
            return;
        }

        const paragraph = document.createElement("p");
        const heading = document.createElement("strong");

        heading.textContent = label + ": ";
        paragraph.append(heading, document.createTextNode(String(value)));

        card.appendChild(paragraph);
    }

    function createSubmissionCard(item) {
        const card = document.createElement("article");
        card.className = "submission-card";

        const title = document.createElement("h3");
        title.textContent = item.full_name;
        card.appendChild(title);

        const date = document.createElement("p");
        date.className = "submission-meta";
        date.textContent = "Получена: " +
            new Date(item.created_at).toLocaleString("ru-RU");
        card.appendChild(date);

        const years = [
            item.birth_year ?? "?",
            item.death_year ?? "?"
        ].join("–");

        addField(card, "Годы жизни", years);
        addField(card, "Роль в годы войны", item.war_role);
        addField(card, "История", item.story);
        addField(card, "Источники", item.source_details);
        addField(card, "Контактная почта", item.contact_email);

        if (item.photo_url) {
            try {
                const url = new URL(item.photo_url);

                if (url.protocol === "https:") {
                    const paragraph = document.createElement("p");
                    const link = document.createElement("a");

                    link.href = url.href;
                    link.textContent = "Посмотреть фотографию";
                    link.target = "_blank";
                    link.rel = "noopener noreferrer";

                    paragraph.appendChild(link);
                    card.appendChild(paragraph);
                }
            } catch {
                // Некорректную ссылку не показываем
            }
        }

        const actions = document.createElement("div");
        actions.className = "submission-buttons";

        const approveButton = document.createElement("button");
        approveButton.type = "button";
        approveButton.className = "button-approve";
        approveButton.textContent = "Одобрить";

        const rejectButton = document.createElement("button");
        rejectButton.type = "button";
        rejectButton.className = "button-reject";
        rejectButton.textContent = "Отклонить";

        approveButton.addEventListener("click", () => {
            moderateSubmission(item, "approve");
        });

        rejectButton.addEventListener("click", () => {
            moderateSubmission(item, "reject");
        });

        actions.append(approveButton, rejectButton);
        card.appendChild(actions);

        return card;
    }

    function displaySubmissions(items) {
        submissions.replaceChildren();

        if (!Array.isArray(items) || items.length === 0) {
            const empty = document.createElement("p");
            empty.className = "empty-state";
            empty.textContent = "Новых заявок пока нет.";
            submissions.appendChild(empty);
            return;
        }

        for (const item of items) {
            submissions.appendChild(createSubmissionCard(item));
        }
    }

    // Загружаем истории со статусом pending
    async function loadSubmissions() {
        showMessage("Загружаем заявки...");

        const result = await moderatorRequest({
            action: "list"
        });

        displaySubmissions(result.submissions);
        showMessage("");
    }

    // Одобряем или отклоняем историю
    async function moderateSubmission(item, action) {
        const approving = action === "approve";
        const operation = approving ? "одобрить" : "отклонить";

        const confirmed = window.confirm(
            `Вы действительно хотите ${operation} историю «${item.full_name}»?`
        );

        if (!confirmed) return;

        const buttons = submissions.querySelectorAll("button");
        buttons.forEach(button => {
            button.disabled = true;
        });

        showMessage("Сохраняем решение...");

        try {
            await moderatorRequest({
                action,
                id: item.id
            });

            await loadSubmissions();

            showMessage(
                approving
                    ? "История одобрена. Публикация в каталоге пока не настроена."
                    : "История отклонена."
            );
        } catch (error) {
            showMessage(error.message || "Не удалось изменить статус.");
        } finally {
            buttons.forEach(button => {
                button.disabled = false;
            });
        }
    }

    // Вход администратора
    loginForm.addEventListener("submit", async event => {
        event.preventDefault();

        loginButton.disabled = true;
        loginButton.textContent = "Входим...";
        showMessage("Проверяем учётную запись...");

        try {
            const email = document.getElementById("adminEmail").value.trim();
            const password = document.getElementById("adminPassword").value;

            const { error } = await supabaseClient.auth.signInWithPassword({
                email,
                password
            });

            if (error) {
                throw new Error("Не удалось войти. Проверьте почту и пароль.");
            }

            // Если пользователь не администратор,
            // сервер не позволит загрузить заявки
            await loadSubmissions();

            loginForm.reset();
            loginSection.hidden = true;
            dashboard.hidden = false;

        } catch (error) {
            await supabaseClient.auth.signOut();
            showMessage(error.message || "Ошибка авторизации.");
        } finally {
            loginButton.disabled = false;
            loginButton.textContent = "Войти";
        }
    });

    // Обновление списка
    document.getElementById("adminRefresh")
        .addEventListener("click", async () => {
            try {
                await loadSubmissions();
            } catch (error) {
                showMessage(error.message || "Ошибка загрузки заявок.");
            }
        });

    // Выход из панели
    document.getElementById("adminLogout")
        .addEventListener("click", async () => {
            await supabaseClient.auth.signOut();

            dashboard.hidden = true;
            loginSection.hidden = false;
            submissions.replaceChildren();

            showMessage("Вы вышли из панели администратора.");
        });
})();
