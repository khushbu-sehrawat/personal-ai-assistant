
const crypto = require("node:crypto");
const store = require("./approval-store");

const APPROVAL_TTL = 30 * 60 * 1000;
const MAX_PENDING = 200;

const PROTECTED_ACTIONS = new Set([
    "email.send",
    "email.forward",
    "email.delete",
    "application.submit",
    "purchase.make",
    "file.delete",
    "account.change",
    "external.publish",
    "message.send",
    "calendar.cancel"
]);

function normalizeAction(action) {
    if (typeof action !== "string" || !action.trim()) {
        throw new Error("A valid action name is required.");
    }

    return action.trim().toLowerCase();
}

function isProtectedAction(action) {
    const normalized = normalizeAction(action);

    return PROTECTED_ACTIONS.has(normalized) ||
        normalized.startsWith("external.") ||
        normalized.startsWith("payment.") ||
        normalized.startsWith("account.");
}

function cleanApproval(approval) {
    if (!approval) return null;

    const { createdAtMs, ...safeApproval } = approval;
    return safeApproval;
}

function recordHistory(entry) {
    return store.addHistory({
        ...entry,
        recordedAt: new Date().toISOString()
    });
}

function expireOldApprovals() {
    const now = Date.now();
    const pending = store.getPending();

    for (const approval of pending) {
        const createdAt = new Date(approval.createdAt).getTime();

        if (!Number.isFinite(createdAt) || now - createdAt > APPROVAL_TTL) {
            store.removePending(approval.id);

            recordHistory({
                id: approval.id,
                action: approval.action,
                status: "expired",
                reason: "Approval request expired."
            });
        }
    }
}

function requestApproval({
    action,
    description,
    requestedBy = "JARVIS",
    payload = null
}) {
    expireOldApprovals();

    const normalizedAction = normalizeAction(action);

    if (!isProtectedAction(normalizedAction)) {
        return {
            success: false,
            requiresApproval: false,
            message: "This action is not classified as protected."
        };
    }

    if (typeof description !== "string" || !description.trim()) {
        throw new Error("An approval description is required.");
    }

    if (store.getPending().length >= MAX_PENDING) {
        return {
            success: false,
            message: "Too many pending approval requests."
        };
    }

    const now = new Date();

    const approval = {
        id: crypto.randomUUID(),
        action: normalizedAction,
        description: description.trim(),
        requestedBy,
        payload,
        status: "pending",
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + APPROVAL_TTL).toISOString()
    };

    store.savePending(approval);

    recordHistory({
        id: approval.id,
        action: approval.action,
        status: "requested",
        description: approval.description
    });

    return {
        success: true,
        requiresApproval: true,
        approval: cleanApproval(approval)
    };
}

function decideApproval(id, decision, decidedBy = "user") {
    expireOldApprovals();

    const approval = store.getPending().find(item => item.id === id);

    if (!approval) {
        return {
            success: false,
            message: "Approval request not found or expired."
        };
    }

    const normalizedDecision = String(decision).trim().toLowerCase();

    if (!["approve", "reject"].includes(normalizedDecision)) {
        throw new Error("Decision must be approve or reject.");
    }

    const decidedAt = new Date().toISOString();

    const updatedApproval = {
        ...approval,
        status: normalizedDecision === "approve" ? "approved" : "rejected",
        decidedBy,
        decidedAt
    };

    store.removePending(id);

    recordHistory({
        id,
        action: approval.action,
        status: updatedApproval.status,
        decidedBy,
        decidedAt
    });

    return {
        success: true,
        approval: cleanApproval(updatedApproval)
    };
}

function getPendingApprovals() {
    expireOldApprovals();
    return store.getPending().map(cleanApproval);
}

function getApprovalHistory(limit = 50) {
    return store.getHistory(limit);
}

function getApprovalStatus(id) {
    expireOldApprovals();

    const approval = store.getPending().find(item => item.id === id);

    if (!approval) {
        return {
            success: false,
            status: "not_pending"
        };
    }

    return {
        success: true,
        status: approval.status,
        approval: cleanApproval(approval)
    };
}

module.exports = {
    isProtectedAction,
    requestApproval,
    decideApproval,
    getPendingApprovals,
    getApprovalHistory,
    getApprovalStatus
};
