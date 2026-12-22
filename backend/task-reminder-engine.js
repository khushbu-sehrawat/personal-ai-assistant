
"use strict";

/*
 * JARVIS SMART REMINDER ENGINE
 * Feature 3 of 7
 *
 * Works with task-metadata-store.js from Feature 2.
 * Persistent alerts, snoozing and acknowledgement.
 */

const fs = require("node:fs");
const path = require("node:path");

const {
    getAllTaskMetadata
} = require("./task-metadata-store");

const DATA_DIRECTORY = path.join(__dirname, "data");
const DATA_FILE = path.join(
    DATA_DIRECTORY,
    "task-reminders.json"
);

const ALERT_WINDOWS = {
    overdue: 0,
    critical: 24,
    upcoming: 72
};

function ensureStorage() {
    if (!fs.existsSync(DATA_DIRECTORY)) {
        fs.mkdirSync(DATA_DIRECTORY, { recursive: true });
    }

    if (!fs.existsSync(DATA_FILE)) {
        fs.writeFileSync(
            DATA_FILE,
            JSON.stringify({
                reminders: {},
                history: []
            }, null, 2),
            "utf8"
        );
    }
}

function readStorage() {
    ensureStorage();

    const data = JSON.parse(
        fs.readFileSync(DATA_FILE, "utf8")
    );

    if (
        !data ||
        typeof data !== "object" ||
        !data.reminders ||
        !Array.isArray(data.history)
    ) {
        throw new Error("Invalid reminder database.");
    }

    return data;
}

function writeStorage(data) {
    ensureStorage();

    const tempFile = DATA_FILE + ".tmp";

    fs.writeFileSync(
        tempFile,
        JSON.stringify(data, null, 2),
        "utf8"
    );

    fs.renameSync(tempFile, DATA_FILE);
}

function getAlertType(deadline, now) {
    const difference = deadline.getTime() - now.getTime();
    const hours = difference / 3600000;

    if (hours < 0) {
        return "overdue";
    }

    if (hours <= ALERT_WINDOWS.critical) {
        return "critical";
    }

    if (hours <= ALERT_WINDOWS.upcoming) {
        return "upcoming";
    }

    return null;
}

function getAlertMessage(task, type, deadline) {
    const title = task.title || task.taskId;

    if (type === "overdue") {
        return `Task "${title}" is overdue.`;
    }

    if (type === "critical") {
        return `Task "${title}" is due within 24 hours.`;
    }

    return `Task "${title}" is due soon.`;
}

function makeReminderId(taskId, type) {
    return `${taskId}::${type}`;
}

function isReminderSuppressed(reminder, now) {
    if (!reminder) return false;

    if (reminder.status === "dismissed") {
        return true;
    }

    if (reminder.status === "acknowledged") {
        return true;
    }

    if (reminder.snoozedUntil) {
        const snoozeTime = new Date(
            reminder.snoozedUntil
        ).getTime();

        if (
            Number.isFinite(snoozeTime) &&
            snoozeTime > now.getTime()
        ) {
            return true;
        }
    }

    return false;
}

function generateDeadlineAlerts(options = {}) {
    const now = options.now
        ? new Date(options.now)
        : new Date();

    if (Number.isNaN(now.getTime())) {
        throw new Error("Invalid current date.");
    }

    const tasks = getAllTaskMetadata();
    const storage = readStorage();

    const alerts = [];

    for (const task of tasks) {
        if (!task.deadline) continue;

        if (task.progress >= 100) continue;

        const deadline = new Date(task.deadline);

        if (Number.isNaN(deadline.getTime())) {
            continue;
        }

        const type = getAlertType(deadline, now);

        if (!type) continue;

        const reminderId = makeReminderId(
            task.taskId,
            type
        );

        const existing = storage.reminders[reminderId];

        if (isReminderSuppressed(existing, now)) {
            continue;
        }

        const alert = {
            id: reminderId,
            taskId: task.taskId,
            title: task.title || task.taskId,
            type,
            priority: task.priority,
            deadline: deadline.toISOString(),
            message: getAlertMessage(
                task,
                type,
                deadline
            ),
            generatedAt: now.toISOString()
        };

        alerts.push(alert);

        if (!existing) {
            storage.reminders[reminderId] = {
                id: reminderId,
                taskId: task.taskId,
                type,
                status: "active",
                createdAt: now.toISOString(),
                acknowledgedAt: null,
                snoozedUntil: null
            };

            storage.history.unshift({
                event: "created",
                reminderId,
                taskId: task.taskId,
                type,
                timestamp: now.toISOString()
            });
        } else {
            existing.status = "active";
        }
    }

    storage.history = storage.history.slice(0, 500);

    writeStorage(storage);

    return {
        success: true,
        generatedAt: now.toISOString(),
        count: alerts.length,
        alerts: alerts.sort((a, b) => {
            const order = {
                overdue: 0,
                critical: 1,
                upcoming: 2
            };

            return order[a.type] - order[b.type];
        })
    };
}

function acknowledgeReminder(reminderId) {
    if (
        typeof reminderId !== "string" ||
        !reminderId.trim()
    ) {
        throw new Error("A reminder ID is required.");
    }

    const storage = readStorage();
    const reminder = storage.reminders[reminderId];

    if (!reminder) {
        return {
            success: false,
            message: "Reminder not found."
        };
    }

    const now = new Date().toISOString();

    reminder.status = "acknowledged";
    reminder.acknowledgedAt = now;
    reminder.snoozedUntil = null;

    storage.history.unshift({
        event: "acknowledged",
        reminderId,
        timestamp: now
    });

    storage.history = storage.history.slice(0, 500);

    writeStorage(storage);

    return {
        success: true,
        reminder
    };
}

function snoozeReminder(reminderId, minutes = 60) {
    if (
        typeof reminderId !== "string" ||
        !reminderId.trim()
    ) {
        throw new Error("A reminder ID is required.");
    }

    const duration = Number(minutes);

    if (
        !Number.isFinite(duration) ||
        duration < 1 ||
        duration > 10080
    ) {
        throw new Error(
            "Snooze duration must be between 1 and 10080 minutes."
        );
    }

    const storage = readStorage();
    const reminder = storage.reminders[reminderId];

    if (!reminder) {
        return {
            success: false,
            message: "Reminder not found."
        };
    }

    const now = new Date();
    const snoozedUntil = new Date(
        now.getTime() + duration * 60000
    );

    reminder.status = "snoozed";
    reminder.snoozedUntil = snoozedUntil.toISOString();

    storage.history.unshift({
        event: "snoozed",
        reminderId,
        minutes: duration,
        timestamp: now.toISOString()
    });

    storage.history = storage.history.slice(0, 500);

    writeStorage(storage);

    return {
        success: true,
        reminder,
        snoozedUntil: reminder.snoozedUntil
    };
}

function dismissReminder(reminderId) {
    if (
        typeof reminderId !== "string" ||
        !reminderId.trim()
    ) {
        throw new Error("A reminder ID is required.");
    }

    const storage = readStorage();
    const reminder = storage.reminders[reminderId];

    if (!reminder) {
        return {
            success: false,
            message: "Reminder not found."
        };
    }

    reminder.status = "dismissed";
    reminder.dismissedAt = new Date().toISOString();

    storage.history.unshift({
        event: "dismissed",
        reminderId,
        timestamp: reminder.dismissedAt
    });

    storage.history = storage.history.slice(0, 500);

    writeStorage(storage);

    return {
        success: true,
        reminder
    };
}

function getReminderHistory(limit = 50) {
    const safeLimit = Math.max(
        1,
        Math.min(Number(limit) || 50, 200)
    );

    const storage = readStorage();

    return storage.history.slice(0, safeLimit);
}

function getActiveReminders() {
    const storage = readStorage();

    return Object.values(storage.reminders).filter(
        reminder => reminder.status === "active"
    );
}

function getReminderSummary() {
    const active = getActiveReminders();

    return {
        total: active.length,
        overdue: active.filter(
            item => item.type === "overdue"
        ).length,
        critical: active.filter(
            item => item.type === "critical"
        ).length,
        upcoming: active.filter(
            item => item.type === "upcoming"
        ).length
    };
}

module.exports = {
    generateDeadlineAlerts,
    acknowledgeReminder,
    snoozeReminder,
    dismissReminder,
    getReminderHistory,
    getActiveReminders,
    getReminderSummary
};
