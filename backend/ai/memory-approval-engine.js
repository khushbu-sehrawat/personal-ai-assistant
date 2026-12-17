
const {
    saveUserMemory
} = require("./memory-manager");

const pendingSuggestions = new Map();

const MAX_PENDING = 100;
const EXPIRY_TIME = 24 * 60 * 60 * 1000;

function cleanupExpired() {
    const now = Date.now();

    for (const [id, suggestion] of pendingSuggestions) {
        if (now - suggestion.createdAt > EXPIRY_TIME) {
            pendingSuggestions.delete(id);
        }
    }
}

// Add a proposed memory for approval.
function submitMemorySuggestion(candidate, sessionId = "default") {
    cleanupExpired();

    if (
        !candidate ||
        typeof candidate.content !== "string" ||
        !candidate.content.trim()
    ) {
        throw new Error("A valid memory suggestion is required.");
    }

    if (pendingSuggestions.size >= MAX_PENDING) {
        throw new Error("Too many pending memory suggestions.");
    }

    const id = `suggestion-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;

    const suggestion = {
        id,
        sessionId,
        content: candidate.content.trim(),
        category: candidate.category || "general",
        label: candidate.label || "Possible memory",
        status: "pending",
        createdAt: Date.now()
    };

    pendingSuggestions.set(id, suggestion);

    return {
        id,
        content: suggestion.content,
        category: suggestion.category,
        label: suggestion.label,
        status: suggestion.status
    };
}

// Get pending suggestions for a session.
function getPendingSuggestions(sessionId = "default") {
    cleanupExpired();

    return Array.from(pendingSuggestions.values())
        .filter(item =>
            item.sessionId === sessionId &&
            item.status === "pending"
        )
        .map(({ id, content, category, label, status }) => ({
            id,
            content,
            category,
            label,
            status
        }));
}

// Approve and save a suggestion.
function approveMemorySuggestion(id, sessionId = "default") {
    cleanupExpired();

    const suggestion = pendingSuggestions.get(id);

    if (!suggestion || suggestion.sessionId !== sessionId) {
        return {
            success: false,
            message: "Memory suggestion not found."
        };
    }

    const key = `approved-memory-${suggestion.id}`;

    const result = saveUserMemory(
        key,
        suggestion.content,
        suggestion.category
    );

    pendingSuggestions.delete(id);

    return {
        success: Boolean(result.success),
        action: "memory.approved",
        key,
        message: "Memory approved and saved."
    };
}

// Reject a suggestion without saving it.
function rejectMemorySuggestion(id, sessionId = "default") {
    const suggestion = pendingSuggestions.get(id);

    if (!suggestion || suggestion.sessionId !== sessionId) {
        return {
            success: false,
            message: "Memory suggestion not found."
        };
    }

    pendingSuggestions.delete(id);

    return {
        success: true,
        action: "memory.rejected",
        message: "Memory suggestion rejected. Nothing was saved."
    };
}

module.exports = {
    submitMemorySuggestion,
    getPendingSuggestions,
    approveMemorySuggestion,
    rejectMemorySuggestion
};
