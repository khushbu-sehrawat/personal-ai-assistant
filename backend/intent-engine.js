
const INTENTS = {
    conversation: ["explain", "what", "why", "how", "who", "tell me"],
    memory: ["remember", "don't forget", "save this", "keep in mind"],
    task: ["add task", "create task", "finish task", "complete task"],
    reminder: ["remind me", "set reminder", "don't let me forget"],
    research: ["research", "find information", "investigate", "compare"],
    workflow: ["plan", "organize", "schedule", "break this down"],
    knowledge: ["what do you know about", "recall", "what did we decide"],
    agent: ["handle this", "take care of", "work on this", "execute"]
};

function normalizeMessage(message) {
    return message
        .toLowerCase()
        .replace(/[^\w\s'-]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function detectIntent(message) {
    if (typeof message !== "string" || !message.trim()) {
        return {
            type: "invalid",
            confidence: 1,
            requiresClarification: true
        };
    }

    const normalized = normalizeMessage(message);
    const matches = [];

    for (const [intent, phrases] of Object.entries(INTENTS)) {
        for (const phrase of phrases) {
            if (normalized.includes(phrase)) {
                matches.push({
                    type: intent,
                    matchedPhrase: phrase
                });
            }
        }
    }

    if (matches.length === 0) {
        return {
            type: "conversation",
            confidence: 0.5,
            requiresClarification: false
        };
    }

    const uniqueIntents = [...new Set(matches.map(m => m.type))];

    return {
        type: uniqueIntents.length === 1
            ? uniqueIntents[0]
            : "compound",
        subIntents: matches,
        confidence: 0.75,
        requiresClarification: false
    };
}

module.exports = {
    detectIntent,
    normalizeMessage
};
