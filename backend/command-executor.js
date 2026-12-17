
const tasks = require("./task-engine");

const {
    requestConfirmation,
    consumeConfirmation
} = require("./confirmation-engine");

function normalize(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");
}

function formatList(items, emptyMessage) {
    if (!Array.isArray(items) || items.length === 0) {
        return emptyMessage;
    }

    return items.map((item, index) => {
        const title = item.title || item.name || "Untitled";
        const status = item.status ? ` (${item.status})` : "";
        return `${index + 1}. ${title}${status}`;
    }).join("\n");
}

function findTask(title, taskList) {
    const target = normalize(title);

    return taskList.find(task =>
        normalize(task.title) === target
    ) || taskList.find(task =>
        normalize(task.title).includes(target)
    );
}

function executeCommand(command, sessionId = "default") {
    if (!command || !command.action) {
        return {
            success: false,
            reply: "I couldn't identify the requested action."
        };
    }

    switch (command.action) {
        case "task.create": {
            if (!command.title) {
                return {
                    success: false,
                    reply: "What task would you like me to add?"
                };
            }

            const task = tasks.createTask(command.title);

            return {
                success: true,
                action: command.action,
                data: task,
                reply: `I've added "${command.title}" to your task list.`
            };
        }

        case "task.list": {
            const taskList = tasks.listTasks("all");

            return {
                success: true,
                action: command.action,
                data: taskList,
                reply: formatList(
                    taskList,
                    "Your task list is empty right now."
                )
            };
        }

        case "task.complete": {
            if (!command.title) {
                return {
                    success: false,
                    reply: "Which task should I mark as completed?"
                };
            }

            const pendingTasks = tasks.listTasks("pending");
            const task = findTask(command.title, pendingTasks);

            if (!task) {
                return {
                    success: false,
                    action: command.action,
                    reply: `I couldn't find a pending task matching "${command.title}".`
                };
            }

            tasks.finishTask(task.id);

            return {
                success: true,
                action: command.action,
                data: task,
                reply: `I've marked "${task.title}" as completed.`
            };
        }

        case "task.delete": {
            if (!command.title) {
                return {
                    success: false,
                    reply: "Which task would you like me to delete?"
                };
            }

            const allTasks = tasks.listTasks("all");
            const task = findTask(command.title, allTasks);

            if (!task) {
                return {
                    success: false,
                    action: command.action,
                    reply: `I couldn't find a task matching "${command.title}".`
                };
            }

            const confirmation = requestConfirmation({
                sessionId,
                action: "task.delete",
                description: `Delete the task "${task.title}"?`,
                payload: {
                    taskId: task.id,
                    taskTitle: task.title
                }
            });

            return {
                success: true,
                action: command.action,
                confirmationRequired: true,
                confirmation,
                reply: `Before I delete "${task.title}", please confirm.`
            };
        }

        case "reminder.create": {
            if (!command.title || !command.dueAt) {
                return {
                    success: false,
                    reply: "Tell me what to remind you about and when."
                };
            }

            const reminder = tasks.createReminder(
                command.title,
                command.dueAt
            );

            return {
                success: true,
                action: command.action,
                data: reminder,
                reply: `I've created a reminder for "${command.title}".`
            };
        }

        case "reminder.list": {
            const reminders = tasks.listReminders("all");

            return {
                success: true,
                action: command.action,
                data: reminders,
                reply: formatList(
                    reminders,
                    "You don't have any reminders yet."
                )
            };
        }

        default:
            return {
                success: false,
                action: command.action,
                reply: "I recognise that command, but its execution handler isn't available yet."
            };
    }
}

function confirmCommand(confirmationId, sessionId = "default") {
    const confirmation = consumeConfirmation(
        confirmationId,
        sessionId
    );

    if (!confirmation) {
        return {
            success: false,
            reply: "That confirmation has expired or is no longer available."
        };
    }

    if (confirmation.action === "task.delete") {
        const { taskId, taskTitle } = confirmation.payload;

        tasks.removeTask(taskId);

        return {
            success: true,
            action: "task.delete",
            reply: `I've deleted "${taskTitle}".`
        };
    }

    return {
        success: false,
        reply: "I don't have an execution handler for that confirmation."
    };
}

module.exports = {
    executeCommand,
    confirmCommand
};
