
const {
    buildIndex,
    getIndexStatus,
    invalidateIndex
} = require("./knowledge-index");

const {
    getResearchReports
} = require("./research-history");

const MAX_MAINTENANCE_LOGS = 100;

let maintenanceLogs = [];
let maintenanceRunning = false;
let lastMaintenance = null;

function addLog(action, status, details = {}) {
    const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        action,
        status,
        details,
        timestamp: new Date().toISOString()
    };

    maintenanceLogs.unshift(entry);

    if (maintenanceLogs.length > MAX_MAINTENANCE_LOGS) {
        maintenanceLogs = maintenanceLogs.slice(
            0,
            MAX_MAINTENANCE_LOGS
        );
    }

    return entry;
}

function getReportCount() {
    const reports = getResearchReports(100);

    return Array.isArray(reports) ? reports.length : 0;
}

function getMaintenanceStatus() {
    return {
        success: true,
        running: maintenanceRunning,
        lastMaintenance,
        index: getIndexStatus(),
        reportCount: getReportCount(),
        recentLogs: maintenanceLogs.slice(0, 10)
    };
}

async function rebuildKnowledgeIndex(options = {}) {
    if (maintenanceRunning) {
        return {
            success: false,
            message: "Knowledge maintenance is already running."
        };
    }

    maintenanceRunning = true;

    const startedAt = new Date().toISOString();

    try {
        const previousStatus = getIndexStatus();

        const result = buildIndex();

        lastMaintenance = {
            startedAt,
            completedAt: new Date().toISOString(),
            reason: options.reason || "manual_rebuild",
            previousReportCount: previousStatus.reportCount,
            currentReportCount: result.reportCount,
            indexedTerms: result.termCount
        };

        addLog("rebuild_index", "completed", lastMaintenance);

        return {
            success: true,
            message: "Knowledge index rebuilt successfully.",
            maintenance: lastMaintenance,
            index: result
        };

    } catch (error) {
        addLog("rebuild_index", "failed", {
            error: error.message
        });

        throw error;

    } finally {
        maintenanceRunning = false;
    }
}

function invalidateKnowledgeIndex(reason = "data_changed") {
    if (maintenanceRunning) {
        return {
            success: false,
            message: "Cannot invalidate the index while maintenance is running."
        };
    }

    const result = invalidateIndex();

    addLog("invalidate_index", "completed", {
        reason
    });

    return result;
}

function notifyReportCreated(reportId) {
    const result = invalidateKnowledgeIndex("report_created");

    addLog("report_created", "recorded", {
        reportId: reportId || null
    });

    return result;
}

function notifyReportUpdated(reportId) {
    const result = invalidateKnowledgeIndex("report_updated");

    addLog("report_updated", "recorded", {
        reportId: reportId || null
    });

    return result;
}

function notifyReportDeleted(reportId) {
    const result = invalidateKnowledgeIndex("report_deleted");

    addLog("report_deleted", "recorded", {
        reportId: reportId || null
    });

    return result;
}

function getMaintenanceLogs(limit = 20) {
    const safeLimit = Math.max(
        1,
        Math.min(100, Number(limit) || 20)
    );

    return {
        success: true,
        total: maintenanceLogs.length,
        logs: maintenanceLogs.slice(0, safeLimit)
    };
}

function resetMaintenanceLogs() {
    maintenanceLogs = [];

    return {
        success: true,
        message: "Maintenance logs cleared."
    };
}

module.exports = {
    getMaintenanceStatus,
    rebuildKnowledgeIndex,
    invalidateKnowledgeIndex,
    notifyReportCreated,
    notifyReportUpdated,
    notifyReportDeleted,
    getMaintenanceLogs,
    resetMaintenanceLogs
};
