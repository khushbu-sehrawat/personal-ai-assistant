
const memory = require("./memory-manager");

// Pending deletion confirmations stay in memory.
// They expire automatically after 5 minutes.
const pendingDeletions = new Map();

const CONFIRMATION_WINDOW = 5 * 60 * 1000;

function cleanExpiredConfirmations() {
    const now = Date.now();

    for (const [sessionId, request] of pendingDeletions) {
        if (now > request.expiresAt) {
            pendingDeletions.delete(sessionId);
        }
    }
}

function handleMemoryRequest(message, sessionId = "default") {
    if (typeof message !== "string" || !message.trim()) {
        return {
            handled: false,
            reason: "empty_message"
        };
    }

    const text = message.trim();

    cleanExpiredConfirmations();

    // Explicit confirmation: confirm forget <memory-key>
    const confirmation = text.match(/^confirm\s+forget\s+(.+)$/i);

    if (confirmation) {
        const requestedKey = confirmation[1].trim();
        const pending = pendingDeletions.get(sessionId);

        if (!pending) {
            return {
                handled: true,
                success: false,
                reply: "There is no pending memory deletion to confirm."
            };
        }

        if (
            Date.now() > pending.expiresAt ||
            requestedKey !== pending.key
        ) {
            return {
                handled: true,
                success: false,
                reply: "That confirmation doesn't match the pending deletion. No memory was deleted."
            };
        }

        pendingDeletions.delete(sessionId);

        const result = memory.deleteUserMemory(pending.key);

        return {
            handled: true,
            success: Boolean(result.success),
            action: "memory.deleted",
            reply: result.success
                ? `I've removed "${pending.key}" from long-term memory.`
                : `I couldn't remove "${pending.key}".`
        };
    }

    // Cancel a pending deletion.
    if (/^(cancel|cancel deletion|keep it)$/i.test(text)) {
        const existed = pendingDeletions.delete(sessionId);

        return {
            handled: true,
            success: true,
            action: "memory.deletion_cancelled",
            reply: existed
                ? "Deletion cancelled. Your memory is safe."
                : "There was no pending deletion."
        };
    }

    // Request deletion of a specific memory.
    const forgetMatch = text.match(/^forget\s+(.+)$/i);

    if (forgetMatch) {
        const key = forgetMatch[1].trim();

        if (!key || /^(that|this)$/i.test(key)) {
            return {
                handled: true,
                success: false,
                reply: "Please tell me the exact memory key you want me to forget."
            };
        }

        const existing = memory.findUserMemory(key);

        if (!existing.found) {
            return {
                handled: true,
                success: false,
                reply: `I couldn't find a saved memory with the key "${key}".`
            };
        }

        pendingDeletions.set(sessionId, {
            key,
            expiresAt: Date.now() + CONFIRMATION_WINDOW
        });

        return {
            handled: true,
            success: true,
            action: "memory.delete_confirmation",
            requiresConfirmation: true,
            reply:
                `I found "${key}". To permanently delete it, reply: ` +
                `"confirm forget ${key}". You can also say "cancel".`
        };
    }

    // Save an explicit memory request.
    const request = memory.detectMemoryRequest(text);

    if (request.requested && request.action === "remember") {
        const content = text
            .replace(
                /^(remember that|remember this|don't forget|do not forget|save this|keep this in mind)\s*/i,
                ""
            )
            .trim();

        if (!content) {
            return {
                handled: true,
                success: false,
                reply: "What would you like me to remember?"
            };
        }

        const key = `user-note-${Date.now()}`;

        const result = memory.saveUserMemory(
            key,
            content,
            "user_note"
        );

        return {
            handled: true,
            success: result.success,
            action: "memory.saved",
            reply: "Got it. I've saved that in my long-term memory."
        };
    }

    // List saved memories.
    if (/^(show|list|view) my memories$/i.test(text)) {
        const memories = memory.listUserMemories();

        return {
            handled: true,
            success: true,
            action: "memory.list",
            data: memories,
            reply: memories.length
                ? `I found ${memories.length} saved memories.`
                : "I don't have any saved memories yet."
        };
    }

    return {
        handled: false,
        reason: "unsupported_memory_command"
    };
}

module.exports = {
    handleMemoryRequest
};
