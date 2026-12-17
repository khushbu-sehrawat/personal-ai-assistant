
const {
    EVENTS,
    subscribe,
    publishEvent
} = require("./knowledge-events");

const {
    notifyReportCreated,
    notifyReportUpdated,
    notifyReportDeleted,
    rebuildKnowledgeIndex
} = require("./knowledge-maintenance");

let initialized = false;
let subscriptions = [];

function safelyHandle(eventName, handler) {
    return subscribe(eventName, async (event) => {
        try {
            await handler(event);
        } catch (error) {
            console.error(
                `JARVIS event handler failed (${eventName}):`,
                error.message
            );

            publishEvent(EVENTS.MAINTENANCE_FAILED, {
                sourceEvent: eventName,
                error: error.message
            });
        }
    });
}

function initializeKnowledgeEventHandlers() {
    if (initialized) {
        return {
            success: true,
            message: "Knowledge event handlers are already initialized."
        };
    }

    subscriptions = [
        safelyHandle(EVENTS.REPORT_CREATED, async (event) => {
            const reportId = event.payload.reportId;

            const result = notifyReportCreated(reportId);

            if (result.success) {
                publishEvent(EVENTS.INDEX_INVALIDATED, {
                    reason: "report_created",
                    reportId
                });
            }
        }),

        safelyHandle(EVENTS.REPORT_UPDATED, async (event) => {
            const reportId = event.payload.reportId;

            const result = notifyReportUpdated(reportId);

            if (result.success) {
                publishEvent(EVENTS.INDEX_INVALIDATED, {
                    reason: "report_updated",
                    reportId
                });
            }
        }),

        safelyHandle(EVENTS.REPORT_DELETED, async (event) => {
            const reportId = event.payload.reportId;

            const result = notifyReportDeleted(reportId);

            if (result.success) {
                publishEvent(EVENTS.INDEX_INVALIDATED, {
                    reason: "report_deleted",
                    reportId
                });
            }
        }),

        safelyHandle(EVENTS.MAINTENANCE_STARTED, async () => {
            console.log("JARVIS knowledge maintenance started.");
        }),

        safelyHandle(EVENTS.MAINTENANCE_COMPLETED, async (event) => {
            publishEvent(EVENTS.INDEX_REBUILT, {
                result: event.payload.result || null
            });
        })
    ];

    initialized = true;

    return {
        success: true,
        message: "Knowledge event handlers initialized.",
        subscribedEvents: subscriptions.map(item => item.event)
    };
}

function shutdownKnowledgeEventHandlers() {
    for (const subscription of subscriptions) {
        subscription.unsubscribe();
    }

    subscriptions = [];
    initialized = false;

    return {
        success: true,
        message: "Knowledge event handlers shut down."
    };
}

async function rebuildFromEvent(reason = "event_request") {
    publishEvent(EVENTS.MAINTENANCE_STARTED, {
        reason
    });

    try {
        const result = await rebuildKnowledgeIndex({
            reason
        });

        if (!result.success) {
            publishEvent(EVENTS.MAINTENANCE_FAILED, {
                reason,
                message: result.message
            });

            return result;
        }

        publishEvent(EVENTS.MAINTENANCE_COMPLETED, {
            reason,
            result: result.maintenance
        });

        return result;

    } catch (error) {
        publishEvent(EVENTS.MAINTENANCE_FAILED, {
            reason,
            error: error.message
        });

        throw error;
    }
}

function getHandlerStatus() {
    return {
        success: true,
        initialized,
        activeSubscriptions: subscriptions.length,
        subscribedEvents: subscriptions.map(item => item.event)
    };
}

module.exports = {
    initializeKnowledgeEventHandlers,
    shutdownKnowledgeEventHandlers,
    rebuildFromEvent,
    getHandlerStatus
};
