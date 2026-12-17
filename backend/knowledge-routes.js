
const express = require("express");

const {
    searchKnowledge,
    getKnowledgeLibrary,
    getKnowledgeItem,
    getKnowledgeOverview,
    saveKnowledgeToMemory,
    removeKnowledgeFromMemory
} = require("./knowledge-engine");

const {
    buildKnowledgeGraph,
    getRelatedKnowledge,
    getConceptConnections
} = require("./knowledge-graph");

const {
    buildIndex,
    searchIndex,
    getIndexedReport,
    getIndexedTerms,
    getIndexStatus,
    invalidateIndex
} = require("./knowledge-index");

const router = express.Router();

function handleError(
    res,
    error,
    message = "Knowledge operation failed."
) {
    console.error("JARVIS Knowledge API:", error.message);

    return res.status(500).json({
        success: false,
        message,
        error: error.message
    });
}

// GET /api/knowledge/overview
router.get("/knowledge/overview", async (req, res) => {
    try {
        return res.json(await getKnowledgeOverview());
    } catch (error) {
        return handleError(
            res,
            error,
            "Could not load knowledge overview."
        );
    }
});

// GET /api/knowledge/index/status
router.get("/knowledge/index/status", (req, res) => {
    try {
        return res.json(getIndexStatus());
    } catch (error) {
        return handleError(res, error, "Could not read index status.");
    }
});

// GET /api/knowledge/index/terms
router.get("/knowledge/index/terms", (req, res) => {
    try {
        const limit = req.query.limit === undefined
            ? 30
            : Number(req.query.limit);

        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
            return res.status(400).json({
                success: false,
                message: "Limit must be an integer between 1 and 100."
            });
        }

        return res.json({
            success: true,
            terms: getIndexedTerms(limit)
        });
    } catch (error) {
        return handleError(res, error, "Could not retrieve indexed terms.");
    }
});

// GET /api/knowledge/index/search?q=javascript
router.get("/knowledge/index/search", (req, res) => {
    try {
        const query = String(req.query.q || "");

        if (!query.trim()) {
            return res.status(400).json({
                success: false,
                message: "A search query is required."
            });
        }

        const limit = req.query.limit === undefined
            ? 5
            : Number(req.query.limit);

        if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
            return res.status(400).json({
                success: false,
                message: "Limit must be an integer between 1 and 20."
            });
        }

        return res.json(searchIndex(query, { limit }));
    } catch (error) {
        return handleError(res, error, "Indexed knowledge search failed.");
    }
});

// GET /api/knowledge/index/report/:id
router.get("/knowledge/index/report/:id", (req, res) => {
    try {
        const result = getIndexedReport(req.params.id);

        if (!result.success) {
            return res.status(404).json(result);
        }

        return res.json(result);
    } catch (error) {
        return handleError(res, error, "Could not retrieve indexed report.");
    }
});

// POST /api/knowledge/index/rebuild
router.post("/knowledge/index/rebuild", (req, res) => {
    try {
        const result = buildIndex();

        return res.json({
            success: true,
            message: "Knowledge index rebuilt.",
            index: result
        });
    } catch (error) {
        return handleError(res, error, "Could not rebuild knowledge index.");
    }
});

// POST /api/knowledge/index/invalidate
router.post("/knowledge/index/invalidate", (req, res) => {
    try {
        return res.json(invalidateIndex());
    } catch (error) {
        return handleError(res, error, "Could not invalidate knowledge index.");
    }
});

// GET /api/knowledge/graph
router.get("/knowledge/graph", (req, res) => {
    try {
        const threshold = req.query.threshold === undefined
            ? 0.08
            : Number(req.query.threshold);

        if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
            return res.status(400).json({
                success: false,
                message: "Threshold must be between 0 and 1."
            });
        }

        return res.json(buildKnowledgeGraph({ threshold }));
    } catch (error) {
        return handleError(res, error, "Could not build knowledge graph.");
    }
});

// GET /api/knowledge/concept/:name
router.get("/knowledge/concept/:name", (req, res) => {
    try {
        return res.json(getConceptConnections(req.params.name));
    } catch (error) {
        return handleError(res, error, "Could not find concept connections.");
    }
});

// GET /api/knowledge/:id/related
router.get("/knowledge/:id/related", (req, res) => {
    try {
        const limit = req.query.limit === undefined
            ? 5
            : Number(req.query.limit);

        if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
            return res.status(400).json({
                success: false,
                message: "Limit must be between 1 and 20."
            });
        }

        const result = getRelatedKnowledge(req.params.id, { limit });

        if (!result.success) {
            return res.status(404).json(result);
        }

        return res.json(result);
    } catch (error) {
        return handleError(res, error, "Could not find related knowledge.");
    }
});

// GET /api/knowledge/search?q=database
router.get("/knowledge/search", async (req, res) => {
    try {
        const query = String(req.query.q || "");

        if (!query.trim()) {
            return res.status(400).json({
                success: false,
                message: "A search query is required."
            });
        }

        return res.json(await searchKnowledge(query, {
            limit: req.query.limit
        }));
    } catch (error) {
        return handleError(res, error, "Knowledge search failed.");
    }
});

// GET /api/knowledge
router.get("/knowledge", async (req, res) => {
    try {
        return res.json(await getKnowledgeLibrary({
            limit: req.query.limit,
            query: req.query.query,
            depth: req.query.depth,
            tag: req.query.tag,
            from: req.query.from,
            to: req.query.to
        }));
    } catch (error) {
        return handleError(res, error, "Could not load knowledge library.");
    }
});

// GET /api/knowledge/:id
router.get("/knowledge/:id", async (req, res) => {
    try {
        const result = await getKnowledgeItem(req.params.id);

        if (!result.success) {
            return res.status(404).json(result);
        }

        return res.json(result);
    } catch (error) {
        return handleError(res, error, "Could not retrieve knowledge item.");
    }
});

// POST /api/knowledge/:id/memory
router.post("/knowledge/:id/memory", async (req, res) => {
    try {
        const result = await saveKnowledgeToMemory(req.params.id, {
            overwrite: req.body?.overwrite === true
        });

        if (!result.success) {
            return res.status(404).json(result);
        }

        return res.json(result);
    } catch (error) {
        return handleError(res, error, "Could not save knowledge to memory.");
    }
});

// DELETE /api/knowledge/:id/memory
router.delete("/knowledge/:id/memory", async (req, res) => {
    try {
        const result = await removeKnowledgeFromMemory(req.params.id);

        if (!result.success) {
            return res.status(404).json(result);
        }

        return res.json(result);
    } catch (error) {
        return handleError(res, error, "Could not remove knowledge from memory.");
    }
});

module.exports = router;
