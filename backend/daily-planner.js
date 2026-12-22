
"use strict";

/*
 * JARVIS DAILY PLANNER
 * Feature 6 of 7
 *
 * Creates a suggested daily schedule using:
 * - Task priorities
 * - Deadlines
 * - Task dependencies
 * - Estimated durations
 * - Available working hours
 *
 * This module generates plans but does not
 * automatically modify or complete tasks.
 */

const {
    getAllTaskMetadata
} = require("./task-metadata-store");

const {
    analyzeDependencies,
    getRecommendedTaskOrder
} = require("./task-dependency-engine");

const PRIORITY_WEIGHT = {
    critical: 100,
    high: 75,
    medium: 50,
    low: 25
};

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

function getDeadline(task) {
    if (!task.deadline) return null;

    const date = new Date(task.deadline);

    return Number.isNaN(date.getTime())
        ? null
        : date;
}

function getPriority(task) {
    return String(
        task.priority || "medium"
    ).toLowerCase();
}

function getDuration(task, options) {
    const estimated = Number(
        task.estimatedDurationMinutes ||
        task.estimatedMinutes ||
        task.durationMinutes
    );

    if (
        Number.isFinite(estimated) &&
        estimated > 0
    ) {
        return Math.ceil(estimated);
    }

    const defaults = options.defaultDurations || {};

    const priority = getPriority(task);

    const fallback = {
        critical: 90,
        high: 60,
        medium: 45,
        low: 30
    };

    return Number(defaults[priority]) > 0
        ? Number(defaults[priority])
        : fallback[priority] || 45;
}

function getDeadlineScore(task, now) {
    const deadline = getDeadline(task);

    if (!deadline) return 0;

    const hours = (
        deadline.getTime() - now.getTime()
    ) / 3600000;

    if (hours < 0) return 120;
    if (hours <= 24) return 100;
    if (hours <= 72) return 75;
    if (hours <= 168) return 50;

    return 10;
}

function getTaskScore(task, now) {
    const priority = getPriority(task);

    const priorityScore =
        PRIORITY_WEIGHT[priority] || 50;

    const deadlineScore =
        getDeadlineScore(task, now);

    const progress = Math.max(
        0,
        Math.min(100, Number(task.progress) || 0)
    );

    const remainingWorkBonus =
        progress > 0 && progress < 100 ? 10 : 0;

    return (
        priorityScore +
        deadlineScore +
        remainingWorkBonus
    );
}

function formatTime(date) {
    return date.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
    });
}

function addMinutes(date, minutes) {
    return new Date(
        date.getTime() + minutes * 60000
    );
}

function validateTime(value, fallback) {
    const input = value || fallback;

    if (
        typeof input !== "string" ||
        !/^([01]\d|2[0-3]):([0-5]\d)$/.test(input)
    ) {
        throw new Error(
            `Invalid time "${input}". Use HH:MM format.`
        );
    }

    const [hours, minutes] = input
        .split(":")
        .map(Number);

    return {
        hours,
        minutes
    };
}

function setTime(base, time) {
    const parsed = validateTime(time, "09:00");
    const result = new Date(base);

    result.setHours(
        parsed.hours,
        parsed.minutes,
        0,
        0
    );

    return result;
}

function buildDailyPlan(options = {}) {
    const now = options.now
        ? new Date(options.now)
        : new Date();

    if (Number.isNaN(now.getTime())) {
        throw new Error("Invalid current date.");
    }

    const startTime = options.startTime || "09:00";
    const endTime = options.endTime || "17:00";

    const start = setTime(now, startTime);
    const end = setTime(now, endTime);

    if (end <= start) {
        throw new Error(
            "End time must be later than start time."
        );
    }

    const breakMinutes = Number(
        options.breakMinutes ?? 10
    );

    const breakAfterMinutes = Number(
        options.breakAfterMinutes ?? 90
    );

    if (
        !Number.isFinite(breakMinutes) ||
        breakMinutes < 0 ||
        breakMinutes > 120
    ) {
        throw new Error("Invalid break duration.");
    }

    if (
        !Number.isFinite(breakAfterMinutes) ||
        breakAfterMinutes < 1
    ) {
        throw new Error("Invalid break interval.");
    }

    const availableMinutes = Math.floor(
        (end.getTime() - start.getTime()) / 60000
    );

    const tasks = getTasks();
    const taskMap = new Map(
        tasks.map(task => [String(task.taskId), task])
    );

    const dependencyAnalysis = analyzeDependencies();
    const dependencyOrder = getRecommendedTaskOrder();

    if (!dependencyOrder.success) {
        return {
            success: false,
            message: "Cannot build a safe plan because circular dependencies exist.",
            cycles: dependencyOrder.cycles,
            schedule: [],
            unscheduled: []
        };
    }

    const blockedIds = new Set(
        dependencyAnalysis.blockedTasks.map(
            task => String(task.taskId)
        )
    );

    const candidates = dependencyOrder.order
        .map(item => taskMap.get(String(item.taskId)))
        .filter(Boolean)
        .filter(task => !isCompleted(task))
        .filter(task => !blockedIds.has(String(task.taskId)));

    const sorted = candidates.sort((a, b) => {
        const scoreDifference =
            getTaskScore(b, now) -
            getTaskScore(a, now);

        if (scoreDifference !== 0) {
            return scoreDifference;
        }

        const aDeadline = getDeadline(a);
        const bDeadline = getDeadline(b);

        if (aDeadline && bDeadline) {
            return aDeadline - bDeadline;
        }

        if (aDeadline) return -1;
        if (bDeadline) return 1;

        return 0;
    });

    const schedule = [];
    const unscheduled = [];

    let cursor = new Date(start);
    let workSinceBreak = 0;
    let totalScheduledMinutes = 0;

    for (const task of sorted) {
        const duration = getDuration(task, options);

        if (duration > availableMinutes) {
            unscheduled.push({
                taskId: task.taskId,
                title: task.title || task.taskId,
                reason: "Task duration exceeds the available workday."
            });

            continue;
        }

        if (
            schedule.length > 0 &&
            workSinceBreak >= breakAfterMinutes
        ) {
            cursor = addMinutes(cursor, breakMinutes);

            schedule.push({
                type: "break",
                title: "Take a short break",
                start: formatTime(
                    addMinutes(cursor, -breakMinutes)
                ),
                end: formatTime(cursor),
                durationMinutes: breakMinutes
            });

            workSinceBreak = 0;
        }

        const taskEnd = addMinutes(cursor, duration);

        if (taskEnd > end) {
            unscheduled.push({
                taskId: task.taskId,
                title: task.title || task.taskId,
                reason: "Not enough time remaining in today's schedule."
            });

            continue;
        }

        const deadline = getDeadline(task);

        schedule.push({
            type: "task",
            taskId: task.taskId,
            title: task.title || task.taskId,
            priority: getPriority(task),
            start: formatTime(cursor),
            end: formatTime(taskEnd),
            durationMinutes: duration,
            deadline: deadline
                ? deadline.toISOString()
                : null,
            priorityScore: getTaskScore(task, now)
        });

        cursor = taskEnd;
        workSinceBreak += duration;
        totalScheduledMinutes += duration;
    }

    const blockedTasks = dependencyAnalysis.blockedTasks.map(
        task => ({
            taskId: task.taskId,
            title: task.title,
            reason: task.missingDependencies.length
                ? "Missing dependencies."
                : "Waiting for prerequisite tasks."
        })
    );

    return {
        success: true,
        generatedAt: now.toISOString(),
        workingHours: {
            start: startTime,
            end: endTime,
            availableMinutes
        },
        summary: {
            scheduledTasks: schedule.filter(
                item => item.type === "task"
            ).length,
            scheduledWorkMinutes: totalScheduledMinutes,
            unscheduledTasks: unscheduled.length,
            blockedTasks: blockedTasks.length,
            remainingMinutes:
                availableMinutes -
                Math.floor(
                    (cursor.getTime() - start.getTime()) / 60000
                )
        },
        schedule,
        unscheduled,
        blockedTasks
    };
}

/*
 * Build a quick daily overview.
 */
function getDailyPlanSummary(options = {}) {
    const plan = buildDailyPlan(options);

    if (!plan.success) {
        return plan;
    }

    return {
        success: true,
        message: `${plan.summary.scheduledTasks} task(s) scheduled, ${plan.summary.unscheduledTasks} unscheduled and ${plan.summary.blockedTasks} blocked.`,
        summary: plan.summary,
        workingHours: plan.workingHours
    };
}

module.exports = {
    buildDailyPlan,
    getDailyPlanSummary
};
