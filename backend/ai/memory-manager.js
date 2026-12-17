const {
    remember,
    recall,
    getAllMemories,
    searchMemories,
    forget
} = require("./memory-engine");

function validateKey(key) {
    if (typeof key !== "string" || !key.trim()) {
        throw new Error("Memory key cannot be empty.");
    }

    return key.trim();
}

function validateValue(value) {
    if (
        value === undefined ||
        value === null ||
        !String(value).trim()
    ) {
        throw new Error("Memory value cannot be empty.");
    }

    return String(value).trim();
}

// Save information to long-term memory.
function saveUserMemory(key, value, category = "general") {
    const safeKey = validateKey(key);
    const safeValue = validateValue(value);

    if (typeof category !== "string" || !category.trim()) {
        category = "general";
    }

    remember(safeKey, safeValue, category.trim());

    return {
        success: true,
        action: "memory.saved",
        key: safeKey,
        category: category.trim()
    };
}

// Retrieve one saved memory.
function findUserMemory(key) {
    const safeKey = validateKey(key);
    const result = recall(safeKey);

    return {
        found: result !== null && result !== undefined,
        key: safeKey,
        memory: result ?? null
    };
}

// Retrieve all saved memories.
function listUserMemories(category = null) {
    return getAllMemories(category);
}

// Search saved memories.
function searchUserMemories(query, limit = 10) {
    if (typeof query !== "string" || !query.trim()) {
        return [];
    }

    const safeLimit = Math.max(
        1,
        Math.min(Number(limit) || 10, 50)
    );

    return searchMemories(query.trim(), safeLimit);
}

// Delete a saved memory.
function deleteUserMemory(key) {
    const safeKey = validateKey(key);

    forget(safeKey);

    return {
        success: true,
        action: "memory.deleted",
        key: safeKey
    };
}

// Decide whether a message explicitly asks JARVIS to remember something.
function detectMemoryRequest(message) {
    if (typeof message !== "string" || !message.trim()) {
        return {
            requested: false,
            reason: "invalid_message"
        };
    }

    const normalized = message.toLowerCase().trim();

    const rememberPatterns = [
        /^remember that\b/,
        /^remember this\b/,
        /^don't forget\b/,
        /^do not forget\b/,
        /^save this\b/,
        /^keep this in mind\b/
    ];

    const forgetPatterns = [
        /^forget that\b/,
        /^forget this\b/,
        /^delete this memory\b/,
        /^remove this from memory\b/
    ];

    if (forgetPatterns.some(pattern => pattern.test(normalized))) {
        return {
            requested: true,
            action: "forget",
            originalMessage: message.trim()
        };
    }

    if (rememberPatterns.some(pattern => pattern.test(normalized))) {
        return {
            requested: true,
            action: "remember",
            originalMessage: message.trim()
        };
    }

    return {
        requested: false,
        reason: "no_explicit_memory_request"
    };
}

module.exports = {
    saveUserMemory,
    findUserMemory,
    listUserMemories,
    searchUserMemories,
    deleteUserMemory,
    detectMemoryRequest
};