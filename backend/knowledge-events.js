
const EventEmitter = require("node:events");

const eventBus = new EventEmitter();

// Allow multiple JARVIS modules to subscribe to events.
eventBus.setMaxListeners(50);

const EVENTS = Object.freeze({
    REPORT_CREATED: "knowledge:report-created",
    REPORT_UPDATED: "knowledge:report-updated",
    REPORT_DELETED: "knowledge:report-deleted",
    INDEX_INVALIDATED: "knowledge:index-invalidated",
    INDEX_REBUILT: "knowledge:index-rebuilt",
    MAINTENANCE_STARTED: "knowledge:maintenance-started",
    MAINTENANCE_COMPLETED: "knowledge:maintenance-completed",
    MAINTENANCE_FAILED: "knowledge:maintenance-failed"
});

const eventHistory = [];
const MAX_HISTORY = 200;

function recordEvent(eventName, payload = {}) {
    const event = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        event: eventName,
        payload,
        timestamp: new Date().toISOString()
    };

    eventHistory.unshift(event);

    if (eventHistory.length > MAX_HISTORY) {
        eventHistory.length = MAX_HISTORY;
    }

    return event;
}

function publishEvent(eventName, payload = {}) {
    if (!Object.values(EVENTS).includes(eventName)) {
        throw new Error(`Unknown JARVIS event: ${eventName}`);
    }

    const event = recordEvent(eventName, payload);

    eventBus.emit(eventName, event);

    return {
        success: true,
        event
    };
}

function subscribe(eventName, listener) {
    if (!Object.values(EVENTS).includes(eventName)) {
        throw new Error(`Unknown JARVIS event: ${eventName}`);
    }

    if (typeof listener !== "function") {
        throw new TypeError("Event listener must be a function.");
    }

    eventBus.on(eventName, listener);

    return {
        success: true,
        event: eventName,
        unsubscribe: () => unsubscribe(eventName, listener)
    };
}

function subscribeOnce(eventName, listener) {
    if (!Object.values(EVENTS).includes(eventName)) {
        throw new Error(`Unknown JARVIS event: ${eventName}`);
    }

    if (typeof listener !== "function") {
        throw new TypeError("Event listener must be a function.");
    }

    eventBus.once(eventName, listener);

    return {
        success: true,
        event: eventName
    };
}

function unsubscribe(eventName, listener) {
    eventBus.off(eventName, listener);

    return {
        success: true,
        event: eventName
    };
}

function getEventHistory(options = {}) {
    const limit = Math.max(
        1,
        Math.min(100, Number(options.limit) || 20)
    );

    const requestedEvent = options.event;

    let events = eventHistory;

    if (requestedEvent) {
        events = events.filter(
            item => item.event === requestedEvent
        );
    }

    return {
        success: true,
        total: events.length,
        events: events.slice(0, limit)
    };
}

function clearEventHistory() {
    eventHistory.length = 0;

    return {
        success: true,
        message: "Event history cleared."
    };
}

function getEventStats() {
    const counts = {};

    for (const eventName of Object.values(EVENTS)) {
        counts[eventName] = eventHistory.filter(
            item => item.event === eventName
        ).length;
    }

    return {
        success: true,
        totalEvents: eventHistory.length,
        registeredEventTypes: Object.keys(EVENTS).length,
        listeners: eventBus.eventNames().reduce((total, name) => {
            return total + eventBus.listenerCount(name);
        }, 0),
        counts
    };
}

module.exports = {
    EVENTS,
    publishEvent,
    subscribe,
    subscribeOnce,
    unsubscribe,
    getEventHistory,
    clearEventHistory,
    getEventStats
};
