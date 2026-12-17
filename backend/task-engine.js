
const database = require("./database");

function validateTitle(title) {
    return (
        typeof title === "string" &&
        title.trim().length > 0 &&
        title.trim().length <= 300
    );
}

function createTask(title, description = "") {
    if (!validateTitle(title)) {
        throw new Error("A valid task title is required.");
    }

    if (typeof description !== "string" || description.length > 2000) {
        throw new Error("Invalid task description.");
    }

    return database.createTask(title, description);
}

function listTasks(status = "all") {
    if (!["all", "pending", "completed"].includes(status)) {
        throw new Error("Invalid task status.");
    }

    return database.getTasks(status);
}

function finishTask(id) {
    return database.completeTask(id);
}

function removeTask(id) {
    return database.deleteTask(id);
}

function createReminder(title, dueAt) {
    if (!validateTitle(title)) {
        throw new Error("A valid reminder title is required.");
    }

    if (typeof dueAt !== "string" || !dueAt.trim()) {
        throw new Error("A reminder date and time are required.");
    }

    const timestamp = Date.parse(dueAt);

    if (!Number.isFinite(timestamp)) {
        throw new Error("Invalid reminder date and time.");
    }

    if (timestamp <= Date.now()) {
        throw new Error("Please choose a future date and time.");
    }

    return database.createReminder(
        title.trim(),
        new Date(timestamp).toISOString()
    );
}

function listReminders(status = "all") {
    if (!["all", "pending", "triggered", "dismissed"].includes(status)) {
        throw new Error("Invalid reminder status.");
    }

    return database.getReminders(status);
}

function getDueReminders() {
    return database.getDueReminders();
}

function acknowledgeReminder(id) {
    return database.acknowledgeReminder(id);
}

function dismissReminder(id) {
    return database.dismissReminder(id);
}

function removeReminder(id) {
    return database.deleteReminder(id);
}

module.exports = {
    createTask,
    listTasks,
    finishTask,
    removeTask,
    createReminder,
    listReminders,
    getDueReminders,
    acknowledgeReminder,
    dismissReminder,
    removeReminder
};
