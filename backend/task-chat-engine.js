
const taskManager = require("./task-manager");

function normalizeText(value) {
    return String(value || "").trim().replace(/\s+/g, " ");
}

function findPriority(text) {
    const match = text.match(/\b(high|medium|low)\s+priority\b/i);
    return match ? match[1].toLowerCase() : "medium";
}

function cleanTaskTitle(value) {
    return normalizeText(value)
        .replace(/\s+(?:with\s+)?(?:high|medium|low)\s+priority\b/i, "")
        .replace(/\s+(?:and\s+)?(?:with\s+)?description\s*:.+$/i, "")
        .replace(/[.!?]+$/, "")
        .trim();
}

function safeGetTasks(status = "all") {
    const tasks = taskManager.getTasks(status);
    return Array.isArray(tasks) ? tasks : [];
}

function handleTaskChat(message) {
    if (typeof message !== "string" || !message.trim()) {
        return null;
    }

    const text = normalizeText(message);

    try {
        // SHOW TASKS
        const showMatch = text.match(
            /^(?:jarvis[, ]*)?(?:please\s+)?(?:show|list|display|view)\s+(?:(?:my|all|pending|incomplete|completed|done)\s+)*(?:tasks?|task list)$/i
        );

        if (showMatch) {
            const status = /\b(pending|incomplete)\b/i.test(text)
                ? "pending"
                : /\b(completed|done|finished)\b/i.test(text)
                    ? "completed"
                    : "all";

            const tasks = safeGetTasks(status);

            if (!tasks.length) {
                return `You have no ${status === "all" ? "" : status + " "}tasks right now.`;
            }

            return "Here are your tasks:\n\n" +
                tasks.map((task, index) =>
                    `${index + 1}. ${task.title} — ${task.priority || "medium"} priority — ${task.status}`
                ).join("\n");
        }

        // CREATE TASK
        const createPatterns = [
            /^(?:jarvis[, ]*)?(?:please\s+)?(?:add|create|make)\s+(?:a\s+)?(?:new\s+)?task\s+(?:named|called|titled)\s+(.+)$/i,
            /^(?:jarvis[, ]*)?(?:please\s+)?(?:add|create|make)\s+(?:a\s+)?(?:new\s+)?task\s+(?:to\s+)?(.+)$/i,
            /^(?:jarvis[, ]*)?(?:please\s+)?(?:add|create|make)\s+(.+?)\s+to\s+my\s+tasks$/i
        ];

        let createMatch = null;

        for (const pattern of createPatterns) {
            createMatch = text.match(pattern);
            if (createMatch) break;
        }

        if (createMatch) {
            const title = cleanTaskTitle(createMatch[1]);
            const priority = findPriority(text);

            if (!title) {
                return "Please tell me the task title.";
            }

            const descriptionMatch = text.match(
                /\bdescription\s*:\s*(.+)$/i
            );

            const payload = {
                title,
                priority
            };

            if (descriptionMatch) {
                payload.description = normalizeText(descriptionMatch[1]);
            }

            const task = taskManager.createTask(payload);

            if (!task || !task.id) {
                throw new Error("The task manager did not confirm task creation.");
            }

            return `Task created successfully: "${task.title}" with ${task.priority || priority} priority.`;
        }

        // COMPLETE TASK
        const completeMatch = text.match(
            /^(?:jarvis[, ]*)?(?:please\s+)?(?:mark|complete|finish)\s+(?:the\s+)?(?:task\s+)?(.+?)(?:\s+as\s+completed)?$/i
        );

        if (completeMatch) {
            const searchTitle = normalizeText(completeMatch[1])
                .replace(/^["']|["']$/g, "");

            const match = safeGetTasks("pending").find(task =>
                task.title.toLowerCase().includes(searchTitle.toLowerCase())
            );

            if (!match) {
                return `I couldn't find a pending task matching "${searchTitle}".`;
            }

            const completed = taskManager.completeTask(match.id);

            if (!completed) {
                throw new Error("The task manager could not complete the task.");
            }

            return `Done! "${match.title}" has been marked as completed.`;
        }

        // DELETE TASK
        const deleteMatch = text.match(
            /^(?:jarvis[, ]*)?(?:please\s+)?(?:delete|remove)\s+(?:the\s+)?(?:task\s+)?(.+)$/i
        );

        if (deleteMatch) {
            const searchTitle = normalizeText(deleteMatch[1])
                .replace(/^["']|["']$/g, "");

            const match = safeGetTasks().find(task =>
                task.title.toLowerCase().includes(searchTitle.toLowerCase())
            );

            if (!match) {
                return `I couldn't find a task matching "${searchTitle}".`;
            }

            const deleted = taskManager.deleteTask(match.id);

            if (deleted === false) {
                throw new Error("The task manager could not delete the task.");
            }

            return `Task "${match.title}" has been deleted.`;
        }

        return null;

    } catch (error) {
        console.error("JARVIS task-chat error:", error);

        return `I couldn't complete that task operation. ${error.message}`;
    }
}

module.exports = { handleTaskChat };
