
const {
    prepareMemorySuggestions
} = require("./memory-extraction-engine");

const {
    submitMemorySuggestion,
    getPendingSuggestions,
    approveMemorySuggestion,
    rejectMemorySuggestion
} = require("./memory-approval-engine");

// Extract possible memories and submit them for approval.
function processConversationForMemory(message, sessionId = "default") {
    if (typeof message !== "string" || !message.trim()) {
        return {
            success: false,
            suggestions: [],
            message: "A valid conversation message is required."
        };
    }

    const candidates = prepareMemorySuggestions(message);

    const suggestions = candidates.map(candidate =>
        submitMemorySuggestion(candidate, sessionId)
    );

    return {
        success: true,
        suggestions,
        count: suggestions.length,
        message: suggestions.length
            ? "Memory suggestions are waiting for approval."
            : "No potential long-term memories were identified."
    };
}

// Show suggestions awaiting the user's decision.
function reviewMemoryQueue(sessionId = "default") {
    return getPendingSuggestions(sessionId);
}

// Approve a suggestion.
function approveMemory(id, sessionId = "default") {
    return approveMemorySuggestion(id, sessionId);
}

// Reject a suggestion.
function rejectMemory(id, sessionId = "default") {
    return rejectMemorySuggestion(id, sessionId);
}

module.exports = {
    processConversationForMemory,
    reviewMemoryQueue,
    approveMemory,
    rejectMemory
};
