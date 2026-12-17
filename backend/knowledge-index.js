
const {
    getResearchReports,
    getResearchReport
} = require("./research-history");

const STOP_WORDS = new Set([
    "about", "after", "again", "also", "because", "before",
    "being", "between", "could", "does", "doing", "during",
    "each", "from", "have", "having", "into", "just",
    "more", "most", "other", "over", "same", "should",
    "some", "such", "than", "that", "their", "them",
    "then", "there", "these", "they", "this", "those",
    "through", "under", "very", "what", "when", "where",
    "which", "while", "with", "would", "your", "using"
]);

const MAX_INDEXED_REPORTS = 100;
const MAX_QUERY_LENGTH = 1000;

let invertedIndex = new Map();
let indexedReports = new Map();
let indexMetadata = {
    reportCount: 0,
    termCount: 0,
    builtAt: null
};

function tokenize(value) {
    if (typeof value !== "string") {
        return [];
    }

    return [
        ...new Set(
            value
                .toLowerCase()
                .replace(/[^a-z0-9\s-]/g, " ")
                .split(/\s+/)
                .map(word => word.trim())
                .filter(word =>
                    word.length > 2 &&
                    !STOP_WORDS.has(word)
                )
        )
    ];
}

function getReportText(report) {
    const tags = Array.isArray(report.tags)
        ? report.tags.join(" ")
        : "";

    const queries = Array.isArray(report.searchQueries)
        ? report.searchQueries.join(" ")
        : "";

    return [
        report.topic || "",
        tags,
        queries,
        report.answer || ""
    ].join(" ");
}

function getReports() {
    const reports = getResearchReports(MAX_INDEXED_REPORTS);

    return Array.isArray(reports) ? reports : [];
}

function addToIndex(term, reportId) {
    if (!invertedIndex.has(term)) {
        invertedIndex.set(term, new Set());
    }

    invertedIndex.get(term).add(reportId);
}

function buildIndex() {
    invertedIndex = new Map();
    indexedReports = new Map();

    const reports = getReports();

    for (const report of reports) {
        if (!report || !report.id) {
            continue;
        }

        const terms = tokenize(getReportText(report));

        const record = {
            id: report.id,
            title: report.topic || "Untitled research",
            tags: Array.isArray(report.tags) ? report.tags : [],
            terms: new Set(terms),
            savedAt: report.savedAt || report.researchedAt || null
        };

        indexedReports.set(report.id, record);

        for (const term of terms) {
            addToIndex(term, report.id);
        }
    }

    indexMetadata = {
        reportCount: indexedReports.size,
        termCount: invertedIndex.size,
        builtAt: new Date().toISOString()
    };

    return getIndexStatus();
}

function ensureIndex() {
    if (!indexMetadata.builtAt) {
        buildIndex();
    }

    return indexMetadata;
}

function getIndexStatus() {
    return {
        success: true,
        reportCount: indexMetadata.reportCount,
        termCount: indexMetadata.termCount,
        builtAt: indexMetadata.builtAt,
        storage: "in-memory",
        description: "Inverted keyword index for saved research reports."
    };
}

function searchIndex(query, options = {}) {
    const normalizedQuery = typeof query === "string"
        ? query.trim().slice(0, MAX_QUERY_LENGTH)
        : "";

    if (!normalizedQuery) {
        throw new Error("A search query is required.");
    }

    ensureIndex();

    const terms = tokenize(normalizedQuery);

    if (!terms.length) {
        return {
            success: true,
            query: normalizedQuery,
            total: 0,
            results: []
        };
    }

    const scores = new Map();
    const matchedTerms = new Map();

    for (const term of terms) {
        const reportIds = invertedIndex.get(term);

        if (!reportIds) {
            continue;
        }

        for (const id of reportIds) {
            scores.set(id, (scores.get(id) || 0) + 1);

            if (!matchedTerms.has(id)) {
                matchedTerms.set(id, []);
            }

            matchedTerms.get(id).push(term);
        }
    }

    const limitValue = Number(options.limit);
    const limit = Number.isFinite(limitValue)
        ? Math.max(1, Math.min(20, Math.floor(limitValue)))
        : 5;

    const results = [...scores.entries()]
        .map(([id, score]) => {
            const record = indexedReports.get(id);

            return {
                id,
                title: record.title,
                score,
                matchedTerms: matchedTerms.get(id) || [],
                tags: record.tags,
                savedAt: record.savedAt
            };
        })
        .sort((a, b) =>
            b.score - a.score ||
            new Date(b.savedAt || 0) - new Date(a.savedAt || 0)
        )
        .slice(0, limit);

    return {
        success: true,
        query: normalizedQuery,
        terms,
        total: results.length,
        results
    };
}

function getIndexedReport(id) {
    if (typeof id !== "string" || !id.trim()) {
        throw new Error("A valid report ID is required.");
    }

    ensureIndex();

    const indexed = indexedReports.get(id.trim());

    if (!indexed) {
        return {
            success: false,
            message: "Report is not present in the current index.",
            report: null
        };
    }

    const report = getResearchReport(id.trim());

    if (!report) {
        return {
            success: false,
            message: "Original research report was not found.",
            report: null
        };
    }

    return {
        success: true,
        report: {
            id: indexed.id,
            title: indexed.title,
            tags: indexed.tags,
            savedAt: indexed.savedAt,
            fullReport: report
        }
    };
}

function getIndexedTerms(limit = 30) {
    ensureIndex();

    const safeLimit = Math.max(
        1,
        Math.min(100, Number(limit) || 30)
    );

    return [...invertedIndex.entries()]
        .map(([term, ids]) => ({
            term,
            reportCount: ids.size
        }))
        .sort((a, b) =>
            b.reportCount - a.reportCount ||
            a.term.localeCompare(b.term)
        )
        .slice(0, safeLimit);
}

function invalidateIndex() {
    invertedIndex.clear();
    indexedReports.clear();

    indexMetadata = {
        reportCount: 0,
        termCount: 0,
        builtAt: null
    };

    return {
        success: true,
        message: "Knowledge index invalidated. It will rebuild on the next request."
    };
}

module.exports = {
    tokenize,
    buildIndex,
    searchIndex,
    getIndexedReport,
    getIndexedTerms,
    getIndexStatus,
    invalidateIndex
};
