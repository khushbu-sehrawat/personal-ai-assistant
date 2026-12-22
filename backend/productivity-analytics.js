
"use strict";

/*
 * JARVIS PRODUCTIVITY ANALYTICS
 * Feature 5 of 7
 *
 * Analyzes task completion, workload,
 * productivity trends and activity streaks.
 */

const {
    getAllTaskMetadata
} = require("./task-metadata-store");

function getTasks() {
    return getAllTaskMetadata();
}

function isCompleted(task) {
    return (
        Number(task.progress) >= 100 ||
        task.status === "completed" ||
        task.state === "completed" ||
        task.completed === true
    );
}

function getDate(value) {
    if (!value) return null;

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? null
        : date;
}

function getCompletionDate(task) {
    return getDate(
        task.completedAt ||
        task.completed_at ||
        task.updatedAt ||
        task.updated_at
    );
}

function getCreationDate(task) {
    return getDate(
        task.createdAt ||
        task.created_at
    );
}

function getDeadline(task) {
    return getDate(task.deadline);
}

function getDateKey(date) {
    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
    ].join("-");
}

function getStartOfDay(date) {
    const result = new Date(date);

    result.setHours(0, 0, 0, 0);

    return result;
}

function getDaysAgo(date, days) {
    const result = getStartOfDay(date);

    result.setDate(result.getDate() - days);

    return result;
}

/*
 * Overall productivity statistics.
 */
function getOverallAnalytics(options = {}) {
    const tasks = getTasks();

    const now = options.now
        ? new Date(options.now)
        : new Date();

    if (Number.isNaN(now.getTime())) {
        throw new Error("Invalid current date.");
    }

    const completed = tasks.filter(isCompleted);
    const pending = tasks.filter(
        task => !isCompleted(task)
    );

    const overdue = pending.filter(task => {
        const deadline = getDeadline(task);

        return deadline && deadline < now;
    });

    const progressTotal = tasks.reduce(
        (sum, task) => {
            const progress = Number(task.progress) || 0;

            return sum + Math.max(
                0,
                Math.min(100, progress)
            );
        },
        0
    );

    const completionRate = tasks.length
        ? Math.round(
            completed.length / tasks.length * 100
        )
        : 0;

    const averageProgress = tasks.length
        ? Math.round(progressTotal / tasks.length)
        : 0;

    return {
        totalTasks: tasks.length,
        completed: completed.length,
        pending: pending.length,
        overdue: overdue.length,
        completionRate,
        averageProgress,
        generatedAt: now.toISOString()
    };
}

/*
 * Productivity grouped by completion date.
 */
function getDailyProductivity(days = 7, options = {}) {
    const safeDays = Math.max(
        1,
        Math.min(Number(days) || 7, 365)
    );

    const now = options.now
        ? new Date(options.now)
        : new Date();

    if (Number.isNaN(now.getTime())) {
        throw new Error("Invalid current date.");
    }

    const tasks = getTasks();
    const completedTasks = tasks.filter(isCompleted);

    const daily = [];

    for (let offset = safeDays - 1; offset >= 0; offset--) {
        const date = getDaysAgo(now, offset);
        const key = getDateKey(date);

        const count = completedTasks.filter(task => {
            const completedAt = getCompletionDate(task);

            return completedAt &&
                getDateKey(completedAt) === key;
        }).length;

        daily.push({
            date: key,
            completed: count
        });
    }

    return {
        periodDays: safeDays,
        totalCompleted: daily.reduce(
            (sum, day) => sum + day.completed,
            0
        ),
        daily
    };
}

/*
 * Weekly productivity summary.
 */
function getWeeklyProductivity(options = {}) {
    const now = options.now
        ? new Date(options.now)
        : new Date();

    if (Number.isNaN(now.getTime())) {
        throw new Error("Invalid current date.");
    }

    const start = getDaysAgo(now, 6);
    const tasks = getTasks();

    const completedThisWeek = tasks.filter(task => {
        if (!isCompleted(task)) return false;

        const completedAt = getCompletionDate(task);

        return completedAt &&
            completedAt >= start &&
            completedAt <= now;
    });

    const createdThisWeek = tasks.filter(task => {
        const createdAt = getCreationDate(task);

        return createdAt &&
            createdAt >= start &&
            createdAt <= now;
    });

    return {
        completed: completedThisWeek.length,
        created: createdThisWeek.length,
        netTaskChange:
            createdThisWeek.length -
            completedThisWeek.length,
        averageCompletedPerDay: Number(
            (completedThisWeek.length / 7).toFixed(2)
        ),
        periodStart: start.toISOString(),
        periodEnd: now.toISOString()
    };
}

/*
 * Workload grouped by priority.
 */
function getPriorityBreakdown() {
    const tasks = getTasks();

    const result = {
        critical: 0,
        high: 0,
        medium: 0,
        low: 0,
        unspecified: 0
    };

    for (const task of tasks) {
        if (isCompleted(task)) continue;

        const priority = String(
            task.priority || "unspecified"
        ).toLowerCase();

        if (Object.hasOwn(result, priority)) {
            result[priority]++;
        } else {
            result.unspecified++;
        }
    }

    return result;
}

/*
 * Calculate the current completion streak.
 *
 * A day counts when at least one task
 * was completed on that day.
 */
function getProductivityStreak(options = {}) {
    const now = options.now
        ? new Date(options.now)
        : new Date();

    if (Number.isNaN(now.getTime())) {
        throw new Error("Invalid current date.");
    }

    const tasks = getTasks();

    const activeDays = new Set();

    for (const task of tasks) {
        if (!isCompleted(task)) continue;

        const date = getCompletionDate(task);

        if (date) {
            activeDays.add(getDateKey(date));
        }
    }

    let streak = 0;
    const cursor = getStartOfDay(now);

    // Allow the streak to continue if no task
    // has been completed yet today.
    if (!activeDays.has(getDateKey(cursor))) {
        cursor.setDate(cursor.getDate() - 1);
    }

    while (activeDays.has(getDateKey(cursor))) {
        streak++;

        cursor.setDate(cursor.getDate() - 1);
    }

    return {
        currentStreak: streak,
        activeDays: activeDays.size
    };
}

/*
 * Generate a human-readable productivity report.
 */
function generateProductivityReport(options = {}) {
    const overall = getOverallAnalytics(options);
    const weekly = getWeeklyProductivity(options);
    const streak = getProductivityStreak(options);
    const priority = getPriorityBreakdown();

    let message;

    if (overall.totalTasks === 0) {
        message = "No tasks found. Add some tasks to begin tracking productivity.";
    } else if (overall.overdue > 0) {
        message = `You have ${overall.overdue} overdue task(s). Consider prioritizing them.`;
    } else if (overall.completionRate >= 80) {
        message = "Excellent progress! Your task completion rate is strong.";
    } else if (overall.completionRate >= 50) {
        message = "Good progress. Keep working through your pending tasks.";
    } else {
        message = "Let's build momentum by completing a few pending tasks.";
    }

    return {
        overall,
        weekly,
        streak,
        priority,
        message
    };
}

module.exports = {
    getOverallAnalytics,
    getDailyProductivity,
    getWeeklyProductivity,
    getPriorityBreakdown,
    getProductivityStreak,
    generateProductivityReport
};
