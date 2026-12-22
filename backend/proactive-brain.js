
"use strict";

/*
 * JARVIS PROACTIVE AI BRAIN
 * Feature 7 of 7
 *
 * Combines all six previous intelligence modules.
 * Produces task recommendations, warnings,
 * productivity insights and daily priorities.
 *
 * This module does not modify or complete tasks.
 */

const {
    rankTasks,
    getNextRecommendedTask,
    buildTaskInsights
} = require("./task-intelligence");

const {
    generateDeadlineAlerts,
    getReminderSummary
} = require("./task-reminder-engine");

const {
    analyzeDependencies,
    getRecommendedTaskOrder,
    detectDependencyCycles
} = require("./task-dependency-engine");

const {
    generateProductivityReport
} = require("./productivity-analytics");

const {
    buildDailyPlan
} = require("./daily-planner");

const {
    getAllTaskMetadata
} = require("./task-metadata-store");

function safeCall(name, callback, fallback) {
    try {
        return callback();
    } catch (error) {
        return {
            ...fallback,
            error: `${name}: ${error.message}`
        };
    }
}

function isCompleted(task) {
    return (
        Number(task.progress) >= 100 ||
        task.status === "completed" ||
        task.state === "completed" ||
        task.completed === true
    );
}

function createRecommendation(type, priority, title, message, data = {}) {
    return {
        type,
        priority,
        title,
        message,
        data
    };
}

/*
 * Collect all intelligence reports.
 */
function collectIntelligence(options = {}) {
    const tasks = getAllTaskMetadata();

    const ranking = safeCall(
        "Task ranking",
        () => rankTasks(tasks),
        { tasks: [] }
    );

    const nextTask = safeCall(
        "Next recommended task",
        () => getNextRecommendedTask(tasks),
        { task: null }
    );

    const insights = safeCall(
        "Task insights",
        () => buildTaskInsights(tasks),
        {}
    );

    const reminders = safeCall(
        "Deadline alerts",
        () => generateDeadlineAlerts({
            now: options.now
        }),
        { success: false, count: 0, alerts: [] }
    );

    const reminderSummary = safeCall(
        "Reminder summary",
        () => getReminderSummary(),
        { total: 0, overdue: 0, critical: 0, upcoming: 0 }
    );

    const dependencies = safeCall(
        "Dependency analysis",
        () => analyzeDependencies(),
        {
            totalTasks: 0,
            blockedTasks: [],
            readyTasks: [],
            completedTasks: []
        }
    );

    const dependencyOrder = safeCall(
        "Dependency order",
        () => getRecommendedTaskOrder(),
        { success: false, order: [], cycles: [] }
    );

    const cycles = safeCall(
        "Dependency cycle detection",
        () => detectDependencyCycles(),
        { hasCycles: false, cycles: [] }
    );

    const productivity = safeCall(
        "Productivity report",
        () => generateProductivityReport({
            now: options.now
        }),
        {}
    );

    const dailyPlan = safeCall(
        "Daily planner",
        () => buildDailyPlan({
            now: options.now,
            startTime: options.startTime,
            endTime: options.endTime
        }),
        { success: false, schedule: [], unscheduled: [] }
    );

    return {
        generatedAt: new Date(
            options.now || Date.now()
        ).toISOString(),
        totalTasks: tasks.length,
        ranking,
        nextTask,
        insights,
        reminders,
        reminderSummary,
        dependencies,
        dependencyOrder,
        cycles,
        productivity,
        dailyPlan
    };
}

/*
 * Generate recommendations based on intelligence reports.
 */
function generateRecommendations(intelligence) {
    const recommendations = [];

    const alerts = intelligence.reminders.alerts || [];

    for (const alert of alerts) {
        if (alert.type === "overdue") {
            recommendations.push(
                createRecommendation(
                    "overdue_task",
                    "critical",
                    "Overdue task",
                    alert.message,
                    {
                        taskId: alert.taskId
                    }
                )
            );
        } else if (alert.type === "critical") {
            recommendations.push(
                createRecommendation(
                    "urgent_deadline",
                    "high",
                    "Deadline approaching",
                    alert.message,
                    {
                        taskId: alert.taskId
                    }
                )
            );
        }
    }

    const blocked =
        intelligence.dependencies.blockedTasks || [];

    for (const task of blocked) {
        recommendations.push(
            createRecommendation(
                "blocked_task",
                "medium",
                "Task blocked",
                `${task.title} cannot proceed until its dependencies are resolved.`,
                {
                    taskId: task.taskId,
                    blockers: task.blockers,
                    missingDependencies: task.missingDependencies
                }
            )
        );
    }

    if (intelligence.cycles.hasCycles) {
        recommendations.push(
            createRecommendation(
                "dependency_cycle",
                "critical",
                "Circular dependencies detected",
                "Some tasks depend on each other in a cycle. Fix these dependencies before following the recommended task order.",
                {
                    cycles: intelligence.cycles.cycles
                }
            )
        );
    }

    const overdueCount =
        intelligence.productivity.overall?.overdue || 0;

    if (overdueCount > 0) {
        recommendations.push(
            createRecommendation(
                "overdue_workload",
                "high",
                "Overdue workload",
                `You have ${overdueCount} overdue task(s). Consider reviewing your schedule.`,
                {
                    overdueCount
                }
            )
        );
    }

    const completionRate =
        intelligence.productivity.overall?.completionRate;

    if (
        Number.isFinite(completionRate) &&
        completionRate < 30 &&
        intelligence.totalTasks > 0
    ) {
        recommendations.push(
            createRecommendation(
                "low_completion_rate",
                "medium",
                "Build completion momentum",
                "Your completion rate is below 30%. Try completing one small pending task to build momentum.",
                {
                    completionRate
                }
            )
        );
    }

    const dailyPlan = intelligence.dailyPlan;

    if (
        dailyPlan.success &&
        dailyPlan.unscheduled?.length > 0
    ) {
        recommendations.push(
            createRecommendation(
                "overloaded_schedule",
                "medium",
                "Your day is overloaded",
                `${dailyPlan.unscheduled.length} task(s) could not fit into your planned working hours.`,
                {
                    unscheduledTasks: dailyPlan.unscheduled
                }
            )
        );
    }

    const nextTask = intelligence.nextTask;

    if (nextTask && nextTask.task) {
        recommendations.push(
            createRecommendation(
                "next_task",
                "high",
                "Recommended next task",
                `Consider working on ${nextTask.task.title || nextTask.task.taskId} next.`,
                {
                    task: nextTask.task
                }
            )
        );
    }

    const priorityOrder = {
        critical: 0,
        high: 1,
        medium: 2,
        low: 3
    };

    recommendations.sort((a, b) => {
        return (
            priorityOrder[a.priority] -
            priorityOrder[b.priority]
        );
    });

    return recommendations;
}

/*
 * Main proactive brain.
 */
function getProactiveBriefing(options = {}) {
    const intelligence = collectIntelligence(options);

    const recommendations =
        generateRecommendations(intelligence);

    return {
        success: true,
        generatedAt: intelligence.generatedAt,
        overview: {
            totalTasks: intelligence.totalTasks,
            reminders: intelligence.reminderSummary,
            blockedTasks:
                intelligence.dependencies.blockedTasks?.length || 0,
            readyTasks:
                intelligence.dependencies.readyTasks?.length || 0,
            completionRate:
                intelligence.productivity.overall?.completionRate ?? 0
        },
        recommendations,
        intelligence
    };
}

/*
 * Answer common productivity questions.
 */
function answerProductivityQuestion(question, options = {}) {
    if (
        typeof question !== "string" ||
        !question.trim()
    ) {
        throw new Error("A question is required.");
    }

    const normalized = question.toLowerCase();

    const briefing = getProactiveBriefing(options);

    if (
        normalized.includes("next task") ||
        normalized.includes("what should i do") ||
        normalized.includes("what to do next")
    ) {
        const nextTask = briefing.intelligence.nextTask;

        return {
            success: true,
            answer: nextTask?.task
                ? `I recommend working on ${nextTask.task.title || nextTask.task.taskId} next.`
                : "I couldn't identify a recommended next task.",
            data: nextTask
        };
    }

    if (
        normalized.includes("deadline") ||
        normalized.includes("due today") ||
        normalized.includes("overdue")
    ) {
        return {
            success: true,
            answer: `You have ${briefing.overview.reminders.overdue} overdue, ${briefing.overview.reminders.critical} urgent and ${briefing.overview.reminders.upcoming} upcoming reminder(s).`,
            data: briefing.intelligence.reminders
        };
    }

    if (
        normalized.includes("blocked") ||
        normalized.includes("dependency")
    ) {
        return {
            success: true,
            answer: `${briefing.overview.blockedTasks} task(s) are blocked and ${briefing.overview.readyTasks} task(s) are ready to start.`,
            data: briefing.intelligence.dependencies
        };
    }

    if (
        normalized.includes("productivity") ||
        normalized.includes("progress") ||
        normalized.includes("performance")
    ) {
        return {
            success: true,
            answer: briefing.intelligence.productivity.message ||
                "Here is your productivity report.",
            data: briefing.intelligence.productivity
        };
    }

    if (
        normalized.includes("plan my day") ||
        normalized.includes("daily plan") ||
        normalized.includes("schedule")
    ) {
        return {
            success: true,
            answer: "Here is your suggested daily schedule.",
            data: briefing.intelligence.dailyPlan
        };
    }

    return {
        success: true,
        answer: "Here is your current JARVIS productivity briefing.",
        data: briefing
    };
}

/*
 * Compact overview for dashboards.
 */
function getProactiveDashboardData(options = {}) {
    const briefing = getProactiveBriefing(options);

    return {
        success: briefing.success,
        generatedAt: briefing.generatedAt,
        overview: briefing.overview,
        recommendations: briefing.recommendations
    };
}

module.exports = {
    collectIntelligence,
    generateRecommendations,
    getProactiveBriefing,
    answerProductivityQuestion,
    getProactiveDashboardData
};
