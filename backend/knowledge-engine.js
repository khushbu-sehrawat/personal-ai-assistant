
const {
    getResearchReports,
    getResearchReport,
    getResearchTags
} = require("./research-history");

const {
    retrieveRelevantResearch
} = require("./research-retrieval");

const {
    saveResearchAsMemory,
    getResearchMemoryStatus,
    removeResearchMemory
} = require("./research-knowledge");

const MAX_SEARCH_RESULTS = 10;

function normalizeQuery(query) {
    if (typeof query !== "string") {
        return "";
    }

    return query.trim().slice(0, 4000);
}

function normalizeLimit(limit, defaultValue = 5) {
    const parsed = Number(limit);

    if (!Number.isFinite(parsed)) {
        return defaultValue;
    }

    return Math.max(
        1,
        Math.min(MAX_SEARCH_RESULTS, Math.floor(parsed))
    );
}

function createKnowledgeRecord(report) {
    if (!report) {
        return null;
    }

    return {
        id: report.id,
        title: report.topic || "Untitled research",
        category: "research",
        tags: Array.isArray(report.tags) ? report.tags : [],
        summary: String(report.answer || "").slice(0, 1000),
        sourceCount: Array.isArray(report.sources)
            ? report.sources.length
            : 0,
        sources: Array.isArray(report.sources)
            ? report.sources
            : [],
        researchedAt: report.researchedAt || null,
        savedAt: report.savedAt || null,
        provider: report.provider || null,
        model: report.model || null
    };
}

async function searchKnowledge(query, options = {}) {
    const normalizedQuery = normalizeQuery(query);

    if (!normalizedQuery) {
        throw new Error("A search query is required.");
    }

    const limit = normalizeLimit(options.limit);

    const retrieval = await Promise.resolve(
        retrieveRelevantResearch(normalizedQuery, {
            limit
        })
    );

    const reports = Array.isArray(retrieval?.reports)
        ? retrieval.reports
        : [];

    return {
        success: Boolean(retrieval?.success),
        query: normalizedQuery,
        total: reports.length,
        results: reports.map(createKnowledgeRecord).filter(Boolean),
        context: retrieval?.context || "",
        message: reports.length
            ? "Relevant saved knowledge retrieved."
            : "No relevant saved knowledge was found."
    };
}

async function getKnowledgeLibrary(options = {}) {
    const limit = normalizeLimit(options.limit, 50);

    const reports = getResearchReports(limit, {
        query: options.query,
        depth: options.depth,
        tag: options.tag,
        from: options.from,
        to: options.to
    });

    const safeReports = Array.isArray(reports) ? reports : [];

    return {
        success: true,
        total: safeReports.length,
        items: safeReports.map(createKnowledgeRecord).filter(Boolean)
    };
}

async function getKnowledgeItem(id) {
    if (typeof id !== "string" || !id.trim()) {
        throw new Error("A valid knowledge item ID is required.");
    }

    const report = getResearchReport(id.trim());

    if (!report) {
        return {
            success: false,
            message: "Knowledge item not found.",
            item: null
        };
    }

    const memoryStatus = await Promise.resolve(
        getResearchMemoryStatus(id.trim())
    );

    return {
        success: true,
        item: {
            ...createKnowledgeRecord(report),
            fullContent: report.answer || "",
            searchQueries: report.searchQueries || [],
            depth: report.depth || "brief",
            memoryStatus
        }
    };
}

async function getKnowledgeOverview() {
    const reports = getResearchReports(100);
    const tags = getResearchTags();

    const safeReports = Array.isArray(reports) ? reports : [];
    const safeTags = Array.isArray(tags) ? tags : [];

    const totalSources = safeReports.reduce((total, report) => {
        return total + (
            Array.isArray(report.sources)
                ? report.sources.length
                : 0
        );
    }, 0);

    const categoryCounts = {
        research: safeReports.length
    };

    return {
        success: true,
        statistics: {
            totalResearchReports: safeReports.length,
            totalSources,
            totalTags: safeTags.length,
            categories: categoryCounts
        },
        tags: safeTags,
        latestItems: safeReports
            .slice()
            .sort((a, b) => {
                return new Date(b.savedAt || b.researchedAt || 0) -
                    new Date(a.savedAt || a.researchedAt || 0);
            })
            .slice(0, 5)
            .map(createKnowledgeRecord)
    };
}

async function saveKnowledgeToMemory(id, options = {}) {
    if (typeof id !== "string" || !id.trim()) {
        throw new Error("A valid knowledge item ID is required.");
    }

    const report = getResearchReport(id.trim());

    if (!report) {
        return {
            success: false,
            message: "Cannot save knowledge because the research report was not found."
        };
    }

    return await saveResearchAsMemory(id.trim(), {
        overwrite: options.overwrite === true
    });
}

async function removeKnowledgeFromMemory(id) {
    if (typeof id !== "string" || !id.trim()) {
        throw new Error("A valid knowledge item ID is required.");
    }

    return await removeResearchMemory(id.trim());
}

module.exports = {
    searchKnowledge,
    getKnowledgeLibrary,
    getKnowledgeItem,
    getKnowledgeOverview,
    saveKnowledgeToMemory,
    removeKnowledgeFromMemory,
    createKnowledgeRecord
};
