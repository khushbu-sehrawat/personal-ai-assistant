
const {
    saveMemory,
    getMemory
} = require("./database");

const {
    getResearchReport
} = require("./research-history");

const MEMORY_CATEGORY = "research";

function validateReportId(reportId) {
    if (typeof reportId !== "string" || !reportId.trim()) {
        throw new Error("A valid research report ID is required.");
    }

    return reportId.trim();
}

function cleanText(value, maxLength = 12000) {
    if (typeof value !== "string") return "";

    return value
        .trim()
        .slice(0, maxLength);
}

function buildKnowledgeEntry(report) {
    const topic = cleanText(report.topic, 300);
    const answer = cleanText(report.answer);

    if (!topic) {
        throw new Error("The research report has no valid topic.");
    }

    if (!answer) {
        throw new Error("The research report contains no research content.");
    }

    const sources = Array.isArray(report.sources)
        ? report.sources
            .filter(source =>
                source &&
                typeof source.url === "string" &&
                /^https?:\/\//i.test(source.url)
            )
            .slice(0, 30)
            .map(source => ({
                title: cleanText(source.title, 300) || "Untitled source",
                url: source.url
            }))
        : [];

    const researchedAt = report.researchedAt || report.savedAt || null;

    const content = [
        `RESEARCH TOPIC: ${topic}`,
        `RESEARCHED AT: ${researchedAt || "Unknown"}`,
        `RESEARCH DEPTH: ${report.depth || "Unknown"}`,
        `REPORT ID: ${report.id}`,
        "",
        "RESEARCH FINDINGS",
        answer,
        "",
        "SOURCES",
        ...(sources.length
            ? sources.map((source, index) =>
                `${index + 1}. ${source.title}\n${source.url}`
            )
            : ["No source links were stored with this report."])
    ].join("\n");

    return {
        key: `research:${report.id}`,
        value: content,
        category: MEMORY_CATEGORY,
        metadata: {
            reportId: report.id,
            topic,
            researchedAt,
            depth: report.depth || "unknown",
            sourceCount: sources.length
        }
    };
}

/**
 * Convert one saved research report into long-term memory.
 *
 * Overwriting an existing research memory requires explicit approval.
 */
async function saveResearchAsMemory(reportId, options = {}) {
    const id = validateReportId(reportId);
    const overwrite = options.overwrite === true;

    const report = getResearchReport(id);

    if (!report) {
        throw new Error("Research report not found.");
    }

    const knowledge = buildKnowledgeEntry(report);

    const existingMemory = getMemory(knowledge.key);

    if (existingMemory && !overwrite) {
        return {
            success: false,
            status: "already_saved",
            message: "This research report already exists in JARVIS memory.",
            memoryKey: knowledge.key,
            existingMemory
        };
    }

    saveMemory(
        knowledge.key,
        knowledge.value,
        knowledge.category
    );

    const savedMemory = getMemory(knowledge.key);

    if (!savedMemory) {
        throw new Error("The research knowledge could not be verified after saving.");
    }

    return {
        success: true,
        status: existingMemory ? "updated" : "saved",
        message: existingMemory
            ? "Research knowledge updated successfully."
            : "Research knowledge saved successfully.",
        memory: savedMemory,
        metadata: knowledge.metadata
    };
}

/**
 * Check whether a report has already been saved as memory.
 */
function getResearchMemoryStatus(reportId) {
    const id = validateReportId(reportId);
    const memoryKey = `research:${id}`;
    const memory = getMemory(memoryKey);

    return {
        reportId: id,
        saved: Boolean(memory),
        memoryKey,
        memory: memory || null
    };
}

/**
 * Remove the memory entry associated with a research report.
 * The original research report remains untouched.
 */
function removeResearchMemory(reportId) {
    const id = validateReportId(reportId);
    const memoryKey = `research:${id}`;
    const existingMemory = getMemory(memoryKey);

    if (!existingMemory) {
        return {
            success: false,
            status: "not_found",
            message: "No research memory exists for this report."
        };
    }

    const { deleteMemory } = require("./database");
    deleteMemory(memoryKey);

    return {
        success: true,
        status: "deleted",
        message: "Research memory deleted. The original report was preserved.",
        reportId: id
    };
}

module.exports = {
    saveResearchAsMemory,
    getResearchMemoryStatus,
    removeResearchMemory
};
