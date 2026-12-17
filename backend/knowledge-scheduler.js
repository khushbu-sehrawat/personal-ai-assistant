
const {
    rebuildKnowledgeIndex,
    getMaintenanceStatus
} = require("./knowledge-maintenance");

const DEFAULT_INTERVAL = 30 * 60 * 1000; // 30 minutes

let schedulerTimer = null;
let schedulerEnabled = false;
let schedulerRunning = false;
let schedulerInterval = DEFAULT_INTERVAL;
let lastRun = null;
let nextRun = null;
let lastError = null;

function getSchedulerStatus() {
    return {
        success: true,
        enabled: schedulerEnabled,
        running: schedulerRunning,
        intervalMs: schedulerInterval,
        intervalMinutes: schedulerInterval / 60000,
        lastRun,
        nextRun,
        lastError,
        maintenance: getMaintenanceStatus()
    };
}

async function runScheduledMaintenance() {
    if (schedulerRunning) {
        return {
            success: false,
            message: "A scheduled maintenance operation is already running."
        };
    }

    schedulerRunning = true;
    lastRun = new Date().toISOString();
    lastError = null;

    try {
        const result = await rebuildKnowledgeIndex({
            reason: "scheduled_maintenance"
        });

        return result;

    } catch (error) {
        lastError = {
            message: error.message,
            timestamp: new Date().toISOString()
        };

        console.error(
            "JARVIS scheduled knowledge maintenance failed:",
            error.message
        );

        return {
            success: false,
            message: "Scheduled maintenance failed.",
            error: error.message
        };

    } finally {
        schedulerRunning = false;

        if (schedulerEnabled) {
            nextRun = new Date(
                Date.now() + schedulerInterval
            ).toISOString();
        }
    }
}

function scheduleNextRun() {
    if (!schedulerEnabled) {
        return;
    }

    clearTimeout(schedulerTimer);

    nextRun = new Date(
        Date.now() + schedulerInterval
    ).toISOString();

    schedulerTimer = setTimeout(async () => {
        await runScheduledMaintenance();
        scheduleNextRun();
    }, schedulerInterval);

    // Do not keep Node.js alive only because of this timer.
    if (typeof schedulerTimer.unref === "function") {
        schedulerTimer.unref();
    }
}

function startScheduler(options = {}) {
    const requestedInterval = Number(
        options.intervalMinutes
    );

    if (options.intervalMinutes !== undefined) {
        if (
            !Number.isFinite(requestedInterval) ||
            requestedInterval < 5 ||
            requestedInterval > 1440
        ) {
            return {
                success: false,
                message: "Interval must be between 5 and 1440 minutes."
            };
        }

        schedulerInterval = requestedInterval * 60 * 1000;
    }

    if (schedulerEnabled) {
        return {
            success: true,
            message: "Knowledge scheduler is already running.",
            scheduler: getSchedulerStatus()
        };
    }

    schedulerEnabled = true;
    scheduleNextRun();

    return {
        success: true,
        message: "Knowledge scheduler started.",
        scheduler: getSchedulerStatus()
    };
}

function stopScheduler() {
    schedulerEnabled = false;

    if (schedulerTimer) {
        clearTimeout(schedulerTimer);
        schedulerTimer = null;
    }

    nextRun = null;

    return {
        success: true,
        message: "Knowledge scheduler stopped.",
        scheduler: getSchedulerStatus()
    };
}

function updateSchedulerInterval(intervalMinutes) {
    const value = Number(intervalMinutes);

    if (
        !Number.isFinite(value) ||
        value < 5 ||
        value > 1440
    ) {
        return {
            success: false,
            message: "Interval must be between 5 and 1440 minutes."
        };
    }

    schedulerInterval = value * 60 * 1000;

    if (schedulerEnabled) {
        scheduleNextRun();
    }

    return {
        success: true,
        message: "Scheduler interval updated.",
        scheduler: getSchedulerStatus()
    };
}

async function runMaintenanceNow() {
    return runScheduledMaintenance();
}

function shutdownScheduler() {
    stopScheduler();

    return {
        success: true,
        message: "Knowledge scheduler shut down."
    };
}

module.exports = {
    startScheduler,
    stopScheduler,
    getSchedulerStatus,
    updateSchedulerInterval,
    runMaintenanceNow,
    shutdownScheduler
};
