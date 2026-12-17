
const {
    getResearchReports,
    getResearchReport
} = require("./research-history");

const STOP_WORDS = new Set([
    "about", "above", "after", "again", "also", "because",
    "before", "being", "between", "could", "does", "during",
    "each", "from", "have", "into", "more", "most", "other",
    "over", "same", "some", "such", "than", "that", "their",
    "them", "then", "there", "these", "they", "this", "those",
    "through", "under", "very", "what", "when", "where",
    "which", "while", "with", "would", "your", "using"
]);

function tokenize(value) {
    if (typeof value !== "string") {
        return [];
    }

    return value
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, " ")
        .split(/\s+/)
        .map(word => word.trim())
        .filter(word =>
            word.length > 2 &&
            !STOP_WORDS.has(word)
        );
}

function unique(values) {
    return [...new Set(values)];
}

function extractConcepts(report) {
    if (!report) {
        return [];
    }

    const titleWords = tokenize(report.topic || "");
    const tagWords = Array.isArray(report.tags)
        ? report.tags.flatMap(tokenize)
        : [];

    const answerWords = tokenize(
        String(report.answer || "").slice(0, 12000)
    );

    return unique([
        ...titleWords,
        ...tagWords,
        ...answerWords
    ]);
}

function calculateSimilarity(first, second) {
    const firstConcepts = new Set(extractConcepts(first));
    const secondConcepts = new Set(extractConcepts(second));

    if (!firstConcepts.size || !secondConcepts.size) {
        return {
            score: 0,
            sharedConcepts: []
        };
    }

    const sharedConcepts = [...firstConcepts]
        .filter(concept => secondConcepts.has(concept));

    const unionSize = new Set([
        ...firstConcepts,
        ...secondConcepts
    ]).size;

    const score = unionSize
        ? sharedConcepts.length / unionSize
        : 0;

    return {
        score: Number(score.toFixed(4)),
        sharedConcepts
    };
}

function getAllReports() {
    const reports = getResearchReports(100);

    return Array.isArray(reports) ? reports : [];
}

function buildKnowledgeGraph(options = {}) {
    const threshold = Math.max(
        0,
        Math.min(1, Number(options.threshold ?? 0.08))
    );

    const reports = getAllReports();

    const nodes = reports.map(report => ({
        id: report.id,
        label: report.topic || "Untitled research",
        type: "research",
        tags: Array.isArray(report.tags) ? report.tags : [],
        createdAt: report.savedAt || report.researchedAt || null
    }));

    const edges = [];

    for (let i = 0; i < reports.length; i++) {
        for (let j = i + 1; j < reports.length; j++) {
            const first = reports[i];
            const second = reports[j];

            const similarity = calculateSimilarity(
                first,
                second
            );

            if (similarity.score < threshold) {
                continue;
            }

            edges.push({
                source: first.id,
                target: second.id,
                relationship: "shares_concepts",
                weight: similarity.score,
                sharedConcepts: similarity.sharedConcepts
            });
        }
    }

    return {
        success: true,
        generatedAt: new Date().toISOString(),
        statistics: {
            nodes: nodes.length,
            connections: edges.length,
            isolatedNodes: nodes.filter(node =>
                !edges.some(edge =>
                    edge.source === node.id ||
                    edge.target === node.id
                )
            ).length
        },
        nodes,
        edges
    };
}

function getRelatedKnowledge(id, options = {}) {
    if (typeof id !== "string" || !id.trim()) {
        throw new Error("A valid research ID is required.");
    }

    const report = getResearchReport(id.trim());

    if (!report) {
        return {
            success: false,
            message: "Research report not found.",
            results: []
        };
    }

    const limit = Math.max(
        1,
        Math.min(20, Number(options.limit) || 5)
    );

    const reports = getAllReports();

    const results = reports
        .filter(item => item.id !== report.id)
        .map(item => {
            const similarity = calculateSimilarity(
                report,
                item
            );

            return {
                id: item.id,
                title: item.topic || "Untitled research",
                score: similarity.score,
                sharedConcepts: similarity.sharedConcepts,
                tags: Array.isArray(item.tags) ? item.tags : []
            };
        })
        .filter(item => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);

    return {
        success: true,
        source: {
            id: report.id,
            title: report.topic
        },
        total: results.length,
        results
    };
}

function getConceptConnections(concept) {
    if (typeof concept !== "string" || !concept.trim()) {
        throw new Error("A concept is required.");
    }

    const normalizedConcept = concept.trim().toLowerCase();

    const reports = getAllReports();

    const matches = reports
        .map(report => {
            const concepts = extractConcepts(report);

            const matchingConcepts = concepts.filter(item =>
                item === normalizedConcept
            );

            return {
                id: report.id,
                title: report.topic || "Untitled research",
                matchingConcepts
            };
        })
        .filter(item => item.matchingConcepts.length > 0);

    return {
        success: true,
        concept: normalizedConcept,
        total: matches.length,
        results: matches
    };
}

module.exports = {
    tokenize,
    extractConcepts,
    calculateSimilarity,
    buildKnowledgeGraph,
    getRelatedKnowledge,
    getConceptConnections
};
