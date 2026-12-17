
const {
    getResearchReports
} = require("./research-history");

const {
    getMemory
} = require("./database");

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 10;
const MAX_CONTEXT_LENGTH = 12000;

const STOP_WORDS = new Set([
    "about", "after", "again", "also", "and", "are", "because",
    "been", "before", "being", "between", "both", "but", "can",
    "could", "did", "does", "doing", "during", "each", "for",
    "from", "further", "had", "has", "have", "having", "here",
    "how", "into", "its", "just", "more", "most", "not", "now",
    "only", "other", "our", "out", "over", "same", "should",
    "some", "such", "than", "that", "the", "their", "them",
    "then", "there", "these", "they", "this", "those", "through",
    "under", "until", "very", "was", "were", "what", "when",
    "where", "which", "while", "who", "why", "will", "with",
    "would", "you", "your"
]);

function tokenize(value) {
    if (typeof value !== "string") return [];

    return value
        .toLowerCase()
        .replace(/[^a-z0-9+#.\s-]/g, " ")
        .split(/\s+/)
        .map(word => word.trim())
        .filter(word =>
            word.length > 1 &&
            !STOP_WORDS.has(word)
        );
}

function calculateRelevance(queryTokens, report) {
    const titleTokens = tokenize(report.topic || "");
    const answerTokens = tokenize(report.answer || "");
    const tagTokens = tokenize((report.tags || []).join(" "));

    const titleSet = new Set(titleTokens);
    const answerSet = new Set(answerTokens);
    const tagSet = new Set(tagTokens);

    let score = 0;

    for (const token of queryTokens) {
        if (titleSet.has(token)) score += 5;
        if (tagSet.has(token)) score += 4;
        if (answerSet.has(token)) score += 1;
    }

    const uniqueQueryTokens = new Set(queryTokens);

    if (uniqueQueryTokens.size > 0) {
        const matched = [...uniqueQueryTokens].filter(token =>
            titleSet.has(token) ||
            tagSet.has(token) ||
            answerSet.has(token)
        ).length;

        score += matched / uniqueQueryTokens.size;
    }

    return score;
}

function getSavedResearchReports() {
    const reports = getResearchReports(100, {});

    return reports.filter(report => {
        if (!report || !report.id) return false;

        const memory = getMemory(`research:${report.id}`);

        return Boolean(memory);
    });
}

function buildResearchContext(reports) {
    const sections = [];
    let totalLength = 0;

    for (const report of reports) {
        const sources = Array.isArray(report.sources)
            ? report.sources
                .filter(source =>
                    source &&
                    typeof source.url === "string" &&
                    /^https?:\/\//i.test(source.url)
                )
                .slice(0, 10)
                .map(source =>
                    `- ${source.title || "Source"}: ${source.url}`
                )
            : [];

        const section = [
            `RESEARCH: ${report.topic || "Untitled research"}`,
            `REPORT ID: ${report.id}`,
            `RESEARCH DATE: ${report.researchedAt || report.savedAt || "Unknown"}`,
            `DEPTH: ${report.depth || "Unknown"}`,
            "",
            report.answer || "",
            "",
            "SOURCES:",
            ...(sources.length ? sources : ["No source links available."])
        ].join("\n");

        if (totalLength + section.length > MAX_CONTEXT_LENGTH) {
            const remaining = MAX_CONTEXT_LENGTH - totalLength;

            if (remaining > 300) {
                sections.push(section.slice(0, remaining));
            }

            break;
        }

        sections.push(section);
        totalLength += section.length;
    }

    return sections.join("\n\n--------------------\n\n");
}

function retrieveRelevantResearch(query, options = {}) {
    if (typeof query !== "string" || !query.trim()) {
        return {
            success: true,
            query: "",
            total: 0,
            reports: [],
            context: ""
        };
    }

    const limit = Number.isInteger(options.limit)
        ? Math.min(Math.max(options.limit, 1), MAX_LIMIT)
        : DEFAULT_LIMIT;

    const queryTokens = tokenize(query);

    if (!queryTokens.length) {
        return {
            success: true,
            query,
            total: 0,
            reports: [],
            context: ""
        };
    }

    const savedReports = getSavedResearchReports();

    const rankedReports = savedReports
        .map(report => ({
            report,
            score: calculateRelevance(queryTokens, report)
        }))
        .filter(item => item.score > 0)
        .sort((a, b) => {
            if (b.score !== a.score) {
                return b.score - a.score;
            }

            const aDate = Date.parse(a.report.savedAt || "") || 0;
            const bDate = Date.parse(b.report.savedAt || "") || 0;

            return bDate - aDate;
        })
        .slice(0, limit);

    const reports = rankedReports.map(item => ({
        id: item.report.id,
        topic: item.report.topic,
        depth: item.report.depth,
        researchedAt: item.report.researchedAt,
        score: Number(item.score.toFixed(2)),
        tags: item.report.tags || [],
        sources: item.report.sources || []
    }));

    const selectedFullReports = rankedReports.map(item => item.report);

    return {
        success: true,
        query,
        total: reports.length,
        reports,
        context: buildResearchContext(selectedFullReports)
    };
}

module.exports = {
    retrieveRelevantResearch,
    tokenize,
    calculateRelevance
};
