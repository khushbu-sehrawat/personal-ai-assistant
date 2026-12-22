
"use strict";

/*
 * JARVIS TASK INTELLIGENCE ENGINE
 * Feature 1: Smart task prioritization and insights.
 *
 * Works with task arrays from the existing task engine.
 * Does not modify or delete existing tasks.
 */

const PRIORITY_WEIGHTS = {
    critical: 100,
    high: 70,
    medium: 40,
    low: 15
};

function safeDate(value) {
    if (!value) return null;

    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? null : date;
}

function getTaskStatus(task) {
    return String(
        task.status ||
        task.state ||
        (task.completed ? "completed" : "pending")
    ).toLowerCase();
}

function isCompleted(task) {
    const status = getTaskStatus(task);

    return [
        "completed",
        "complete",
        "done",
        "finished"
    ].includes(status);
}

function getPriority(task) {
    const value = String(
        task.priority || task.urgency || "medium"
    ).toLowerCase();

    return PRIORITY_WEIGHTS[value] !== undefined
        ? value
        : "medium";
}

function getDueDate(task) {
    return safeDate(
        task.dueAt ||
        task.dueDate ||
        task.deadline ||
        task.due_at
    );
}

function calculateTaskScore(task, now = new Date()) {
    if (!task || typeof task !== "object") {
        return 0;
    }

    if (isCompleted(task)) {
        return 0;
    }

    let score = PRIORITY_WEIGHTS[getPriority(task)];

    const dueDate = getDueDate(task);

    if (dueDate) {
        const hoursRemaining =
            (dueDate.getTime() - now.getTime()) / 3600000;

        if (hoursRemaining < 0) {
            score += 100;
        } else if (hoursRemaining <= 24) {
            score += 80;
        } else if (hoursRemaining <= 72) {
            score += 50;
        } else if (hoursRemaining <= 168) {
            score += 25;
        }
    }

    const createdAt = safeDate(
        task.createdAt || task.created_at
    );

    if (createdAt) {
        const ageInDays =
            (now.getTime() - createdAt.getTime()) /
            86400000;

        if (ageInDays >= 7) score += 10;
        if (ageInDays >= 14) score += 10;
    }

    if (task.important === true || task.starred === true) {
        score += 20;
    }

    return score;
}

function getUrgency(task, now = new Date()) {
    if (isCompleted(task)) return "completed";

    const dueDate = getDueDate(task);

    if (dueDate && dueDate < now) {
        return "overdue";
    }

    const score = calculateTaskScore(task, now);

    if (score >= 150) return "critical";
    if (score >= 100) return "urgent";
    if (score >= 65) return "high";
    return "normal";
}

function rankTasks(tasks, options = {}) {
    if (!Array.isArray(tasks)) {
        throw new TypeError("Tasks must be an array.");
    }

    const now = options.now
        ? new Date(options.now)
        : new Date();

    const includeCompleted =
        options.includeCompleted === true;

    return tasks
        .filter(task =>
            includeCompleted || !isCompleted(task)
        )
        .map(task => ({
            ...task,
            intelligence: {
                score: calculateTaskScore(task, now),
                urgency: getUrgency(task, now),
                priority: getPriority(task),
                dueDate: getDueDate(task)
                    ? getDueDate(task).toISOString()
                    : null
            }
        }))
        .sort((a, b) => {
            return (
                b.intelligence.score -
                a.intelligence.score
            );
        });
}

function buildTaskInsights(tasks, options = {}) {
    if (!Array.isArray(tasks)) {
        throw new TypeError("Tasks must be an array.");
    }

    const now = options.now
        ? new Date(options.now)
        : new Date();

    const active = tasks.filter(task => !isCompleted(task));
    const completed = tasks.filter(isCompleted);

    const overdue = active.filter(task => {
        const dueDate = getDueDate(task);
        return dueDate && dueDate < now;
    });

    const dueToday = active.filter(task => {
        const dueDate = getDueDate(task);

        if (!dueDate) return false;

        return dueDate.toDateString() === now.toDateString();
    });

    const urgent = active.filter(task => {
        return getUrgency(task, now) === "urgent" ||
            getUrgency(task, now) === "critical" ||
            getUrgency(task, now) === "overdue";
    });

    const ranked = rankTasks(active, { now });

    const completionRate = tasks.length
        ? Math.round(
            (completed.length / tasks.length) * 100
        )
        : 0;

    return {
        generatedAt: now.toISOString(),

        totals: {
            all: tasks.length,
            active: active.length,
            completed: completed.length,
            overdue: overdue.length,
            dueToday: dueToday.length,
            urgent: urgent.length
        },

        completionRate,

        nextRecommendedTask: ranked[0] || null,

        overdueTasks: overdue,

        dueTodayTasks: dueToday,

        urgentTasks: urgent,

        rankedTasks: ranked
    };
}

function getNextRecommendedTask(tasks, options = {}) {
    const ranked = rankTasks(tasks, options);

    return ranked.length ? ranked[0] : null;
}

module.exports = {
    calculateTaskScore,
    getUrgency,
    rankTasks,
    buildTaskInsights,
    getNextRecommendedTask
};
