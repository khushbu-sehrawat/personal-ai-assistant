
const MAX_CANDIDATES = 5;

const MEMORY_PATTERNS = [
    {
        category: "preference",
        pattern: /\b(i prefer|i usually prefer|i like|i love|i dislike|i hate|i don't like)\b/i,
        label: "Personal preference"
    },
    {
        category: "goal",
        pattern: /\b(my goal is|i want to become|i am working towards|i aim to)\b/i,
        label: "Personal goal"
    },
    {
        category: "project",
        pattern: /\b(i am building|i'm building|my project is|i am developing|i'm developing)\b/i,
        label: "Ongoing project"
    },
    {
        category: "education",
        pattern: /\b(i study|i am studying|i'm studying|my course is|my subject is)\b/i,
        label: "Education"
    },
    {
        category: "routine",
        pattern: /\b(i always|i normally|every day i|my daily routine)\b/i,
        label: "Routine"
    }
];

function cleanStatement(statement) {
    return statement
        .replace(/\s+/g, " ")
        .replace(/^[\s.,!?]+|[\s.,!?]+$/g, "")
        .trim();
}

function extractMemoryCandidates(message) {
    if (typeof message !== "string" || !message.trim()) {
        return [];
    }

    const sentences = message
        .split(/(?<=[.!?])\s+/)
        .map(cleanStatement)
        .filter(Boolean);

    const candidates = [];

    for (const sentence of sentences) {
        for (const rule of MEMORY_PATTERNS) {
            if (rule.pattern.test(sentence)) {
                candidates.push({
                    category: rule.category,
                    label: rule.label,
                    content: sentence,
                    requiresApproval: true,
                    status: "pending"
                });

                break;
            }
        }

        if (candidates.length >= MAX_CANDIDATES) {
            break;
        }
    }

    return candidates;
}

function createMemorySuggestion(candidate) {
    if (
        !candidate ||
        typeof candidate.content !== "string" ||
        !candidate.content.trim()
    ) {
        throw new Error("Invalid memory candidate.");
    }

    return {
        id: `memory-suggestion-${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 8)}`,
        category: candidate.category || "general",
        label: candidate.label || "Possible memory",
        content: candidate.content.trim(),
        status: "pending",
        requiresApproval: true,
        createdAt: new Date().toISOString()
    };
}

function prepareMemorySuggestions(message) {
    const candidates = extractMemoryCandidates(message);

    return candidates.map(createMemorySuggestion);
}

module.exports = {
    extractMemoryCandidates,
    createMemorySuggestion,
    prepareMemorySuggestions
};
