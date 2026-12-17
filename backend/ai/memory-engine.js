
const {
    getMessages,
    saveMemory,
    getMemories,
    getMemory,
    deleteMemory
} = require("../database");

const STOP_WORDS = new Set([
    "the", "and", "for", "that", "this", "with", "from",
    "have", "has", "had", "was", "were", "are", "is",
    "you", "your", "about", "what", "when", "where",
    "which", "who", "how", "why", "can", "could",
    "would", "should", "will", "not", "but", "my",
    "me", "i", "it", "its", "our", "their", "they",
    "them", "then", "than", "also", "just", "like"
]);

function getConversationContext(sessionId, limit = 12) {
    if (typeof sessionId !== "string" || !sessionId.trim()) {
        throw new Error("A valid session ID is required.");
    }

    const safeLimit = Math.max(1, Math.min(Number(limit) || 12, 50));
    const messages = getMessages(sessionId);

    return messages
        .slice(0, -1)
        .slice(-safeLimit)
        .map(message => ({
            role: message.role,
            content: message.content
        }));
}

function remember(key, value, category = "general") {
    if (typeof key !== "string" || !key.trim()) {
        throw new Error("A memory key is required.");
    }

    if (typeof value !== "string" || !value.trim()) {
        throw new Error("A memory value is required.");
    }

    saveMemory(key, value, category);
    return getMemory(key);
}

function recall(key) {
    if (typeof key !== "string" || !key.trim()) {
        return null;
    }

    return getMemory(key.trim().toLowerCase());
}

function getAllMemories(category = null) {
    const memories = getMemories();

    if (!category) return memories;

    return memories.filter(
        memory => memory.category === category
    );
}

function tokenize(text) {
    return String(text || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(word => word.length > 2 && !STOP_WORDS.has(word));
}

function searchMemories(query, limit = 10) {
    if (typeof query !== "string" || !query.trim()) {
        return [];
    }

    const queryWords = [...new Set(tokenize(query))];

    if (!queryWords.length) return [];

    const memories = getMemories();

    const ranked = memories.map(memory => {
        const keyWords = tokenize(memory.memory_key);
        const valueWords = tokenize(memory.memory_value);
        const categoryWords = tokenize(memory.category);

        let score = 0;

        for (const word of queryWords) {
            if (keyWords.includes(word)) score += 5;
            if (valueWords.includes(word)) score += 3;
            if (categoryWords.includes(word)) score += 1;
        }

        return { ...memory, relevanceScore: score };
    });

    const safeLimit = Math.max(1, Math.min(Number(limit) || 10, 30));

    return ranked
        .filter(memory => memory.relevanceScore > 0)
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, safeLimit);
}

function buildMemoryContext(query, limit = 15) {
    const relevantMemories = searchMemories(query, limit);

    if (!relevantMemories.length) {
        return {
            memories: [],
            text: "",
            count: 0
        };
    }

    const text = relevantMemories
        .map(memory =>
            `- ${memory.memory_key}: ${memory.memory_value}`
        )
        .join("\n");

    return {
        memories: relevantMemories,
        text,
        count: relevantMemories.length
    };
}

function forget(key) {
    if (typeof key !== "string" || !key.trim()) {
        return false;
    }

    return deleteMemory(key.trim().toLowerCase());
}

module.exports = {
    getConversationContext,
    remember,
    recall,
    getAllMemories,
    searchMemories,
    buildMemoryContext,
    forget
};
