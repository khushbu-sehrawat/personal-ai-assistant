
const {
    getConversationContext,
    searchMemories
} = require("./ai/memory-engine");

const {
    getUserProfile
} = require("./profile-engine");

function normalizeHistory(history = []) {
    if (!Array.isArray(history)) return [];

    return history
        .filter(item =>
            item &&
            ["user", "assistant", "system"].includes(item.role) &&
            typeof item.content === "string"
        )
        .map(item => ({
            role: item.role,
            content: item.content
        }));
}

function normalizeMemories(memories = []) {
    if (!Array.isArray(memories)) return [];

    return memories.filter(memory =>
        memory &&
        typeof memory.memory_key === "string" &&
        typeof memory.memory_value === "string"
    );
}

function normalizeProfile(profile) {
    if (!profile) return {};

    if (profile.memory_value) {
        try {
            return JSON.parse(profile.memory_value);
        } catch {
            return {};
        }
    }

    if (typeof profile === "string") {
        try {
            return JSON.parse(profile);
        } catch {
            return {};
        }
    }

    return typeof profile === "object" ? profile : {};
}

async function buildAssistantContext(message, sessionId = "default") {
    const history = normalizeHistory(
        getConversationContext(sessionId, 12)
    );

    const memories = normalizeMemories(
        searchMemories(message, 10)
    );

    const userProfile = normalizeProfile(
        getUserProfile()
    );

    return {
        message,
        sessionId,
        history,
        memories,
        userProfile,
        createdAt: new Date().toISOString()
    };
}

function formatContextForPrompt(context = {}) {
    const sections = [];

    if (context.userProfile &&
        Object.keys(context.userProfile).length > 0) {
        sections.push(
            "USER PROFILE:\n" +
            JSON.stringify(context.userProfile, null, 2)
        );
    }

    if (context.memories?.length) {
        sections.push(
            "RELEVANT LONG-TERM MEMORIES:\n" +
            context.memories.map(memory =>
                `- ${memory.memory_key}: ${memory.memory_value}`
            ).join("\n")
        );
    }

    if (context.history?.length) {
        sections.push(
            "RECENT CONVERSATION:\n" +
            context.history.map(item =>
                `${item.role}: ${item.content}`
            ).join("\n")
        );
    }

    return sections.join("\n\n");
}

module.exports = {
    buildAssistantContext,
    formatContextForPrompt,
    normalizeHistory,
    normalizeMemories,
    normalizeProfile
};
