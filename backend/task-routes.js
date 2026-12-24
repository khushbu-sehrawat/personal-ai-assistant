
"use strict";

const express = require("express");
const router = express.Router();

// Import the actual task engine, not the chat handler.
const taskManager = require("./task-engine");

const metadataStore = require("./task-metadata-store");
const intelligence = require("./task-intelligence");
const dependencies = require("./task-dependency-engine");
const reminders = require("./task-reminder-engine");
const planner = require("./daily-planner");
const analytics = require("./productivity-analytics");
const proactive = require("./proactive-brain");

function handle(res, callback) {
    try {
        return res.json({
            success: true,
            ...callback()
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            error: error.message
        });
    }
}

// TASKS
router.get("/", (req, res) => {
    handle(res, () => ({
        tasks: taskManager.listTasks(req.query.status || "all")
    }));
});

router.post("/", (req, res) => {
    handle(res, () => ({
        task: taskManager.createTask(req.body)
    }));
});

router.patch("/:id/complete", (req, res) => {
    handle(res, () => {
        const task = taskManager.finishTask(req.params.id);

        if (!task) {
            throw new Error("Task not found.");
        }

        return { task };
    });
});

router.delete("/:id", (req, res) => {
    handle(res, () => {
        const deleted = taskManager.removeTask(req.params.id);

        if (!deleted) {
            throw new Error("Task not found.");
        }

        metadataStore.deleteTaskMetadata(req.params.id);

        return { deleted: true };
    });
});

// TASK METADATA
router.get("/:id/metadata", (req, res) => {
    handle(res, () => ({
        metadata: metadataStore.getTaskMetadata(req.params.id)
    }));
});

router.patch("/:id/metadata", (req, res) => {
    handle(res, () => ({
        result: metadataStore.saveTaskMetadata(
            req.params.id,
            req.body
        )
    }));
});

// TASK INTELLIGENCE
router.get("/intelligence/ranked", (req, res) => {
    handle(res, () => ({
        tasks: intelligence.rankTasks(
            metadataStore.getAllTaskMetadata()
        )
    }));
});

router.get("/intelligence/insights", (req, res) => {
    handle(res, () => ({
        insights: intelligence.buildTaskInsights(
            metadataStore.getAllTaskMetadata()
        )
    }));
});

router.get("/intelligence/next-task", (req, res) => {
    handle(res, () => ({
        recommendation: intelligence.getNextRecommendedTask(
            metadataStore.getAllTaskMetadata()
        )
    }));
});

// TASK DEPENDENCIES
router.get("/dependencies/summary", (req, res) => {
    handle(res, () => dependencies.getDependencySummary());
});

router.get("/dependencies/analysis", (req, res) => {
    handle(res, () => dependencies.analyzeDependencies());
});

router.get("/dependencies/order", (req, res) => {
    handle(res, () => dependencies.getRecommendedTaskOrder());
});

router.get("/:id/dependencies", (req, res) => {
    handle(res, () => ({
        blockage: dependencies.explainTaskBlockage(req.params.id),
        dependents: dependencies.getDependentTasks(req.params.id)
    }));
});

// DEADLINE REMINDERS
router.get("/deadline-reminders", (req, res) => {
    handle(res, () => ({
        reminders: reminders.getActiveReminders()
    }));
});

router.get("/deadline-reminders/summary", (req, res) => {
    handle(res, () => reminders.getReminderSummary());
});

router.post("/deadline-reminders/generate", (req, res) => {
    handle(res, () => reminders.generateDeadlineAlerts());
});

router.patch("/deadline-reminders/:id/acknowledge", (req, res) => {
    handle(res, () => ({
        result: reminders.acknowledgeReminder(req.params.id)
    }));
});

router.patch("/deadline-reminders/:id/dismiss", (req, res) => {
    handle(res, () => reminders.dismissReminder(req.params.id)
    ));
});

// DAILY PLANNER
router.get("/planner", (req, res) => {
    handle(res, () => ({
        plan: planner.buildDailyPlan({
            startTime: req.query.startTime,
            endTime: req.query.endTime
        })
    }));
});

router.get("/planner/summary", (req, res) => {
    handle(res, () => ({
        summary: planner.getDailyPlanSummary({
            startTime: req.query.startTime,
            endTime: req.query.endTime
        })
    }));
});

// PRODUCTIVITY ANALYTICS
router.get("/analytics/overall", (req, res) => {
    handle(res, () => ({
        analytics: analytics.getOverallAnalytics()
    }));
});

router.get("/analytics/daily", (req, res) => {
    handle(res, () => ({
        analytics: analytics.getDailyProductivity(
            Number(req.query.days) || 7
        )
    }));
});

router.get("/analytics/weekly", (req, res) => {
    handle(res, () => ({
        analytics: analytics.getWeeklyProductivity()
    }));
});

router.get("/analytics/report", (req, res) => {
    handle(res, () => ({
        report: analytics.generateProductivityReport()
    }));
});

// PROACTIVE JARVIS
router.get("/proactive/briefing", (req, res) => {
    handle(res, () => proactive.getProactiveBriefing());
});

router.get("/proactive/dashboard", (req, res) => {
    handle(res, () => proactive.getProactiveDashboardData());
});

router.post("/proactive/ask", (req, res) => {
    handle(res, () => ({
        answer: proactive.answerProductivityQuestion(
            req.body.question
        )
    }));
});

module.exports = router;
