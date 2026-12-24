
const taskManager = require("./task-manager");

function normalizeText(value) {
    return String(value || "").trim().replace(/\s+/g, " ");
}

function getPriority(text) {
    const match = text.match(/\b(high|medium|low)\s+priority\b/i);
    return match ? match[1].toLowerCase() : "medium";
}

function cleanTitle(value) {
    return normalizeText(value)
        .replace(/\s+(?:with\s+)?(?:high|medium|low)\s+priority\b/ig, "")
        .replace(/[.!?]+$/, "")
        .trim();
}

function findTask(searchTitle, status = "all") {
    const query = normalizeText(searchTitle).toLowerCase();

    if (!query) return null;

    return taskManager.getTasks(status).find(task =>
        task.title.toLowerCase().includes(query)
    ) || null;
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

            const tasks = taskManager.getTasks(status);

            if (!tasks.length) {
                return `You have no ${status === "all" ? "" : status + " "}tasks right now.`;
            }

            return "Here are your tasks:\n\n" +
                tasks.map((task, index) =>
                    `${index + 1}. ${task.title} — ${task.priority} priority — ${task.status}`
                ).join("\n");
        }

        // CREATE TASK
        const createPatterns = [
            // Create a high priority task named Prepare Java viva
            /^(?:jarvis[, ]*)?(?:please\s+)?(?:add|create|make)\s+(?:(?:a|an)\s+)?(?:(high|medium|low)\s+priority\s+)?(?:new\s+)?task\s+(?:named|called|titled)\s+(.+)$/i,

            // Create a task to revise Java
            /^(?:jarvis[, ]*)?(?:please\s+)?(?:add|create|make)\s+(?:(?:a|an)\s+)?(?:(high|medium|low)\s+priority\s+)?(?:new\s+)?task\s+(?:to\s+)?(.+)$/i,

            // Add revise Java to my tasks
            /^(?:jarvis[, ]*)?(?:please\s+)?(?:add|create|make)\s+(.+?)\s+to\s+my\s+tasks$/i
        ];

        let createMatch = null;
        let title = "";
        let priority = getPriority(text);

        for (let index = 0; index < createPatterns.length; index++) {
            createMatch = text.match(createPatterns[index]);

            if (createMatch) {
                if (index < 2) {
                    priority = createMatch[1]
                        ? createMatch[1].toLowerCase()
                        : priority;

                    title = cleanTitle(createMatch[2]);
                } else {
                    title = cleanTitle(createMatch[1]);
                }

                break;
            }
        }

        if (createMatch) {
            if (!title) {
                return "Please tell me the task title.";
            }

            const descriptionMatch = text.match(
                /\bdescription\s*:\s*(.+)$/i
            );

            const task = taskManager.createTask({
                title,
                description: descriptionMatch
                    ? normalizeText(descriptionMatch[1])
                    : "",
                priority
            });

            if (!task || !task.id) {
                throw new Error("Task creation could not be verified.");
            }

            return `Task created successfully: "${task.title}" with ${task.priority} priority.`;
        }

        // COMPLETE TASK
        const completeMatch = text.match(
            /^(?:jarvis[, ]*)?(?:please\s+)?(?:mark|complete|finish)\s+(?:the\s+)?(?:task\s+)?(.+?)(?:\s+as\s+completed)?$/i
        );

        if (completeMatch) {
            const searchTitle = normalizeText(completeMatch[1])
                .replace(/^["']|["']$/g, "");

            const task = findTask(searchTitle, "pending");

            if (!task) {
                return `I couldn't find a pending task matching "${searchTitle}".`;
            }

            const completed = taskManager.completeTask(task.id);

            if (!completed || completed.status !== "completed") {
                throw new Error("Task completion could not be verified.");
            }

            return `Done! "${completed.title}" has been marked as completed.`;
        }

        // DELETE TASK
        const deleteMatch = text.match(
            /^(?:jarvis[, ]*)?(?:please\s+)?(?:delete|remove)\s+(?:the\s+)?(?:task\s+)?(.+)$/i
        );

        if (deleteMatch) {
            const searchTitle = normalizeText(deleteMatch[1])
                .replace(/^["']|["']$/g, "");

            const task = findTask(searchTitle);

            if (!task) {
                return `I couldn't find a task matching "${searchTitle}".`;
            }

            const deleted = taskManager.deleteTask(task.id);

            if (!deleted) {
                throw new Error("Task deletion could not be verified.");
            }

            return `Task "${task.title}" has been deleted.`;
        }

        return null;

    } catch (error) {
        console.error("JARVIS task-chat error:", error);

        return `I couldn't complete that task operation. ${error.message}`;
    }
}

module.exports = { handleTaskChat };
