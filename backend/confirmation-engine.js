
const crypto = require("node:crypto");

const pendingConfirmations = new Map();

const CONFIRMATION_TIMEOUT_MS = 5 * 60 * 1000;

function requestConfirmation({
    sessionId,
    action,
    description,
    payload
}) {
    if (!sessionId || !action || !description || !payload) {
        throw new Error("Confirmation details are incomplete.");
    }

    const id = crypto.randomUUID();

    pendingConfirmations.set(id, {
        id,
        sessionId,
        action,
        description,
        payload,
        createdAt: Date.now(),
        expiresAt: Date.now() + CONFIRMATION_TIMEOUT_MS
    });

    return {
        id,
        action,
        description,
        expiresAt: new Date(
            Date.now() + CONFIRMATION_TIMEOUT_MS
        ).toISOString()
    };
}

function getPendingConfirmation(id, sessionId) {
    const item = pendingConfirmations.get(id);

    if (!item) {
        return null;
    }

    if (item.sessionId !== sessionId) {
        return null;
    }

    if (Date.now() > item.expiresAt) {
        pendingConfirmations.delete(id);
        return null;
    }

    return item;
}

function consumeConfirmation(id, sessionId) {
    const item = getPendingConfirmation(id, sessionId);

    if (!item) {
        return null;
    }

    pendingConfirmations.delete(id);

    return item;
}

function cancelConfirmation(id, sessionId) {
    const item = getPendingConfirmation(id, sessionId);

    if (!item) {
        return false;
    }

    pendingConfirmations.delete(id);

    return true;
}

module.exports = {
    requestConfirmation,
    getPendingConfirmation,
    consumeConfirmation,
    cancelConfirmation
};
