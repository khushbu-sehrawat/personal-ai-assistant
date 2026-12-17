
const taskManager = require("./task-manager");

function handleTaskChat(message) {
    if (typeof message !== "string" || !message.trim()) {
        return null;
    }

    const text = message.trim();

    // SHOW TASKS
    if (/\b(show|list|display|view)\b.*\b(tasks|task list|pending tasks|completed tasks)\b/i.test(text)) {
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
    const createMatch = text.match(
        /^(?:jarvis[, ]*)?(?:please )?(?:add|create|make|remember)\s+(?:a\s+)?task\s+(?:to\s+)?(.+)$/i
    );

    if (createMatch) {
        const title = createMatch[1]
            .replace(/\s+(?:with|at)\s+(?:high|medium|low)\s+priority$/i, "")
            .trim();

        if (!title) return "Please tell me the task title.";

        const priorityMatch = text.match(/\b(high|medium|low)\s+priority\b/i);
        const priority = priorityMatch
            ? priorityMatch[1].toLowerCase()
            : "medium";

        const task = taskManager.createTask({
            title,
            priority
        });

        return `Task created successfully: "${task.title}" with ${task.priority} priority.`;
    }

    // COMPLETE TASK
    const completeMatch = text.match(
        /^(?:jarvis[, ]*)?(?:mark|complete|finish)\s+(.+?)(?:\s+as\s+completed)?$/i
    );

    if (
        completeMatch &&
        /\b(complete|completed|finish|finished|mark)\b/i.test(text)
    ) {
        const searchTitle = completeMatch[1]
            .replace(/^task\s+/i, "")
            .trim();

        const match = taskManager.getTasks("pending").find(task =>
            task.title.toLowerCase().includes(searchTitle.toLowerCase())
        );

        if (!match) {
            return `I couldn't find a pending task matching "${searchTitle}".`;
        }

        taskManager.completeTask(match.id);

        return `Done! "${match.title}" has been marked as completed.`;
    }

    // DELETE TASK
    const deleteMatch = text.match(
        /^(?:jarvis[, ]*)?(?:delete|remove)\s+(?:the\s+)?(?:task\s+)?(.+)$/i
    );

    if (deleteMatch) {
        const searchTitle = deleteMatch[1].trim();

        const match = taskManager.getTasks().find(task =>
            task.title.toLowerCase().includes(searchTitle.toLowerCase())
        );

        if (!match) {
            return `I couldn't find a task matching "${searchTitle}".`;
        }

        taskManager.deleteTask(match.id);

        return `Task "${match.title}" has been deleted.`;
    }

    return null;
}

module.exports = { handleTaskChat };
