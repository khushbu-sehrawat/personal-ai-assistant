
const {
    searchKnowledge,
    getKnowledgeLibrary,
    getKnowledgeItem,
    getKnowledgeOverview,
    saveKnowledgeToMemory,
    removeKnowledgeFromMemory
} = require("./knowledge-engine");

const {
    searchIndex,
    getIndexStatus
} = require("./knowledge-index");

const {
    rebuildKnowledgeIndex,
    getMaintenanceStatus,
    getMaintenanceLogs
} = require("./knowledge-maintenance");

const {
    EVENTS,
    publishEvent,
    getEventHistory,
    getEventStats
} = require("./knowledge-events");

const {
    initializeKnowledgeEventHandlers,
    shutdownKnowledgeEventHandlers,
    rebuildFromEvent,
    getHandlerStatus
} = require("./knowledge-event-handlers");

let serviceInitialized = false;

function initializeKnowledgeService() {
    if (serviceInitialized) {
        return {
            success: true,
            message: "Knowledge service is already initialized.",
            status: getKnowledgeServiceStatus()
        };
    }

    const handlers = initializeKnowledgeEventHandlers();

    if (!handlers.success) {
        return handlers;
    }

    serviceInitialized = true;

    return {
        success: true,
        message: "JARVIS Knowledge Service initialized.",
        status: getKnowledgeServiceStatus()
    };
}

function shutdownKnowledgeService() {
    shutdownKnowledgeEventHandlers();

    serviceInitialized = false;

    return {
        success: true,
        message: "JARVIS Knowledge Service shut down."
    };
}

function getKnowledgeServiceStatus() {
    return {
        success: true,
        initialized: serviceInitialized,
        index: getIndexStatus(),
        maintenance: getMaintenanceStatus(),
        handlers: getHandlerStatus(),
        events: getEventStats()
    };
}

async function search(query, options = {}) {
    if (typeof query !== "string" || !query.trim()) {
        return {
            success: false,
            message: "A search query is required."
        };
    }

    const limit = Math.min(
        20,
        Math.max(1, Number(options.limit) || 5)
    );

    const indexedResults = searchIndex(query, { limit });

    const researchResults = await searchKnowledge(query, {
        limit
    });

    return {
        success: true,
        query,
        indexed: indexedResults,
        research: researchResults
    };
}

async function list(options = {}) {
    return getKnowledgeLibrary(options);
}

async function getItem(id) {
    if (!id) {
        return {
            success: false,
            message: "A knowledge item ID is required."
        };
    }

    return getKnowledgeItem(id);
}

async function getOverview() {
    const overview = await getKnowledgeOverview();

    return {
        success: true,
        overview,
        service: getKnowledgeServiceStatus()
    };
}

async function saveToMemory(id, options = {}) {
    if (!id) {
        return {
            success: false,
            message: "A knowledge item ID is required."
        };
    }

    return saveKnowledgeToMemory(id, {
        overwrite: options.overwrite === true
    });
}

async function removeFromMemory(id) {
    if (!id) {
        return {
            success: false,
            message: "A knowledge item ID is required."
        };
    }

    return removeKnowledgeFromMemory(id);
}

async function rebuildIndex(reason = "manual_service_request") {
    return rebuildKnowledgeIndex({ reason });
}

async function rebuildFromKnowledgeEvent(reason = "service_event_request") {
    return rebuildFromEvent(reason);
}

function notifyReportCreated(reportId) {
    return publishEvent(EVENTS.REPORT_CREATED, {
        reportId
    });
}

function notifyReportUpdated(reportId) {
    return publishEvent(EVENTS.REPORT_UPDATED, {
        reportId
    });
}

function notifyReportDeleted(reportId) {
    return publishEvent(EVENTS.REPORT_DELETED, {
        reportId
    });
}

function getActivity(options = {}) {
    return {
        success: true,
        events: getEventHistory({
            limit: options.limit || 20,
            event: options.event
        }),
        maintenance: getMaintenanceLogs(
            options.limit || 20
        )
    };
}

module.exports = {
    initializeKnowledgeService,
    shutdownKnowledgeService,
    getKnowledgeServiceStatus,

    search,
    list,
    getItem,
    getOverview,

    saveToMemory,
    removeFromMemory,

    rebuildIndex,
    rebuildFromKnowledgeEvent,

    notifyReportCreated,
    notifyReportUpdated,
    notifyReportDeleted,

    getActivity
};
