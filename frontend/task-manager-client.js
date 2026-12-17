const API_URL = "/api/task-manager";

const taskForm = document.getElementById("taskForm");
const taskList = document.getElementById("taskList");
const filter = document.getElementById("filter");
const message = document.getElementById("message");

const totalCount = document.getElementById("totalCount");
const pendingCount = document.getElementById("pendingCount");
const completedCount = document.getElementById("completedCount");

async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
        throw new Error(data.error || "Something went wrong.");
    }

    return data;
}

function showMessage(text, isError = false) {
    message.textContent = text;
    message.style.color = isError ? "#ff8585" : "#aaa";
}

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function formatDate(value) {
    if (!value) return "No due date";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Invalid date";
    }

    return date.toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

function renderTasks(tasks) {
    taskList.innerHTML = "";

    totalCount.textContent = tasks.length;
    pendingCount.textContent =
        tasks.filter(task => task.status === "pending").length;
    completedCount.textContent =
        tasks.filter(task => task.status === "completed").length;

    if (tasks.length === 0) {
        taskList.innerHTML = `
            <div class="empty">
                No tasks found. Add your first task above.
            </div>
        `;
        return;
    }

    tasks.forEach(task => {
        const card = document.createElement("article");

        card.className = `task-card ${
            task.status === "completed" ? "completed" : ""
        }`;

        card.innerHTML = `
            <div class="task-info">
                <h3>${escapeHTML(task.title)}</h3>
                <p>${escapeHTML(task.description || "No description")}</p>

                <div class="task-meta">
                    <span class="tag">${escapeHTML(task.priority)} priority</span>
                    <span class="tag">${escapeHTML(task.status)}</span>
                    <span class="tag">${escapeHTML(formatDate(task.due_date))}</span>
                </div>
            </div>

            <div class="task-actions">
                ${
                    task.status === "pending"
                        ? `<button class="complete-btn" data-action="complete"
                            data-id="${Number(task.id)}">Complete</button>`
                        : ""
                }

                <button class="delete-btn" data-action="delete"
                    data-id="${Number(task.id)}">Delete</button>
            </div>
        `;

        taskList.appendChild(card);
    });
}

async function loadTasks() {
    try {
        showMessage("Loading tasks...");

        const status = filter.value;
        const data = await apiRequest(
            `${API_URL}?status=${encodeURIComponent(status)}`
        );

        renderTasks(data.tasks);
        showMessage("");
    } catch (error) {
        showMessage(error.message, true);
        taskList.innerHTML = `
            <div class="empty">
                Could not load tasks. Check that JARVIS is running
                and the Task Manager API is connected.
            </div>
        `;
    }
}

taskForm.addEventListener("submit", async event => {
    event.preventDefault();

    const button = document.getElementById("submitButton");

    const title = document.getElementById("title").value.trim();
    const description =
        document.getElementById("description").value.trim();
    const priority = document.getElementById("priority").value;
    const dateValue = document.getElementById("dueDate").value;

    if (!title) {
        showMessage("Please enter a task title.", true);
        return;
    }

    let due_date = null;

    if (dateValue) {
        const date = new Date(dateValue);

        if (Number.isNaN(date.getTime())) {
            showMessage("Please enter a valid due date.", true);
            return;
        }

        due_date = date.toISOString();
    }

    try {
        button.disabled = true;
        button.textContent = "Adding...";

        await apiRequest(API_URL, {
            method: "POST",
            body: JSON.stringify({
                title,
                description,
                priority,
                due_date
            })
        });

        taskForm.reset();
        document.getElementById("priority").value = "medium";

        showMessage("Task added successfully.");
        await loadTasks();
    } catch (error) {
        showMessage(error.message, true);
    } finally {
        button.disabled = false;
        button.textContent = "+ Add task";
    }
});

taskList.addEventListener("click", async event => {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;

    try {
        button.disabled = true;

        if (action === "complete") {
            await apiRequest(`${API_URL}/${id}/complete`, {
                method: "PATCH"
            });

            showMessage("Task completed.");
        }

        if (action === "delete") {
            const confirmed = confirm(
                "Are you sure you want to delete this task?"
            );

            if (!confirmed) {
                button.disabled = false;
                return;
            }

            await apiRequest(`${API_URL}/${id}`, {
                method: "DELETE"
            });

            showMessage("Task deleted.");
        }

        await loadTasks();
    } catch (error) {
        showMessage(error.message, true);
        button.disabled = false;
    }
});

filter.addEventListener("change", loadTasks);

loadTasks();