
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const DATA_DIRECTORY = path.join(__dirname, "data");
const DATABASE_FILE = path.join(DATA_DIRECTORY, "research-reports.json");

function initializeStorage() {
    if (!fs.existsSync(DATA_DIRECTORY)) {
        fs.mkdirSync(DATA_DIRECTORY, { recursive: true });
    }

    if (!fs.existsSync(DATABASE_FILE)) {
        fs.writeFileSync(DATABASE_FILE, "[]", "utf8");
    }
}

function readReports() {
    initializeStorage();

    try {
        const content = fs.readFileSync(DATABASE_FILE, "utf8");
        const reports = JSON.parse(content);

        if (!Array.isArray(reports)) {
            throw new Error("Invalid research history format.");
        }

        return reports.map(report => ({
            ...report,
            tags: Array.isArray(report.tags) ? report.tags : []
        }));

    } catch (error) {
        throw new Error("Could not read JARVIS research history.");
    }
}

function writeReports(reports) {
    initializeStorage();

    const temporaryFile = `${DATABASE_FILE}.tmp`;

    try {
        fs.writeFileSync(
            temporaryFile,
            JSON.stringify(reports, null, 2),
            "utf8"
        );

        fs.renameSync(temporaryFile, DATABASE_FILE);

    } catch (error) {
        if (fs.existsSync(temporaryFile)) {
            fs.unlinkSync(temporaryFile);
        }

        throw new Error("Could not save JARVIS research history.");
    }
}

function normalizeTags(tags) {
    if (!Array.isArray(tags)) {
        return [];
    }

    return [...new Set(
        tags
            .filter(tag => typeof tag === "string")
            .map(tag => tag.trim().toLowerCase())
            .filter(Boolean)
            .map(tag => tag.slice(0, 40))
    )].slice(0, 15);
}

function saveResearchReport(report) {
    if (!report || typeof report !== "object") {
        throw new Error("A valid research report is required.");
    }

    if (
        typeof report.topic !== "string" ||
        !report.topic.trim() ||
        typeof report.answer !== "string" ||
        !report.answer.trim()
    ) {
        throw new Error("The report must contain a topic and research findings.");
    }

    const reports = readReports();

    const savedReport = {
        id: crypto.randomUUID(),
        topic: report.topic.trim(),
        answer: report.answer,
        sources: Array.isArray(report.sources) ? report.sources : [],
        searchQueries: Array.isArray(report.searchQueries)
            ? report.searchQueries
            : [],
        depth: report.depth || "detailed",
        tags: normalizeTags(report.tags || []),
        provider: report.provider || "unknown",
        model: report.model || "unknown",
        researchedAt: report.researchedAt || new Date().toISOString(),
        savedAt: new Date().toISOString()
    };

    reports.unshift(savedReport);
    writeReports(reports);

    return savedReport;
}

function getResearchReports(limit = 50, filters = {}) {
    let reports = readReports();

    const safeLimit = Math.max(
        1,
        Math.min(Number.parseInt(limit, 10) || 50, 100)
    );

    const query = typeof filters.query === "string"
        ? filters.query.trim().toLowerCase()
        : "";

    const depth = typeof filters.depth === "string"
        ? filters.depth.trim().toLowerCase()
        : "";

    const tag = typeof filters.tag === "string"
        ? filters.tag.trim().toLowerCase()
        : "";

    const from = filters.from ? new Date(filters.from) : null;
    const to = filters.to ? new Date(filters.to) : null;

    if (query) {
        reports = reports.filter(report => {
            const searchableText = [
                report.topic,
                report.answer,
                ...(report.tags || []),
                ...(report.searchQueries || [])
            ].join(" ").toLowerCase();

            return searchableText.includes(query);
        });
    }

    if (depth) {
        reports = reports.filter(report =>
            String(report.depth || "").toLowerCase() === depth
        );
    }

    if (tag) {
        reports = reports.filter(report =>
            (report.tags || []).includes(tag)
        );
    }

    if (from && !Number.isNaN(from.getTime())) {
        reports = reports.filter(report =>
            new Date(report.savedAt).getTime() >= from.getTime()
        );
    }

    if (to && !Number.isNaN(to.getTime())) {
        const endOfDay = new Date(to);
        endOfDay.setHours(23, 59, 59, 999);

        reports = reports.filter(report =>
            new Date(report.savedAt).getTime() <= endOfDay.getTime()
        );
    }

    return reports.slice(0, safeLimit);
}

function getResearchReport(id) {
    if (typeof id !== "string" || !id.trim()) {
        return null;
    }

    return readReports().find(report => report.id === id) || null;
}

function updateResearchTags(id, tags) {
    if (typeof id !== "string" || !id.trim()) {
        return null;
    }

    const reports = readReports();
    const reportIndex = reports.findIndex(report => report.id === id);

    if (reportIndex === -1) {
        return null;
    }

    reports[reportIndex].tags = normalizeTags(tags);
    reports[reportIndex].updatedAt = new Date().toISOString();

    writeReports(reports);

    return reports[reportIndex];
}

function getResearchTags() {
    const reports = readReports();
    const tagCounts = {};

    for (const report of reports) {
        for (const tag of report.tags || []) {
            tagCounts[tag] = (tagCounts[tag] || 0) + 1;
        }
    }

    return Object.entries(tagCounts)
        .map(([tag, count]) => ({ tag, count }))
        .sort((a, b) => a.tag.localeCompare(b.tag));
}

function deleteResearchReport(id) {
    if (typeof id !== "string" || !id.trim()) {
        return false;
    }

    const reports = readReports();
    const updatedReports = reports.filter(report => report.id !== id);

    if (updatedReports.length === reports.length) {
        return false;
    }

    writeReports(updatedReports);

    return true;
}

module.exports = {
    saveResearchReport,
    getResearchReports,
    getResearchReport,
    updateResearchTags,
    getResearchTags,
    deleteResearchReport
};
