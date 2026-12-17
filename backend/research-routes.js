
const express = require("express");

const { researchTopic } = require("./research-engine");

const {
    saveResearchReport,
    getResearchReports,
    getResearchReport,
    updateResearchTags,
    getResearchTags,
    deleteResearchReport
} = require("./research-history");

const {
    saveResearchAsMemory,
    getResearchMemoryStatus,
    removeResearchMemory
} = require("./research-knowledge");

const router = express.Router();

function sendError(res, error, status = 500) {
    return res.status(status).json({
        success: false,
        error: error.message || "An unexpected error occurred."
    });
}

function validateId(id) {
    if (typeof id !== "string" || !id.trim()) {
        throw new Error("A valid report ID is required.");
    }

    return id.trim();
}

// --------------------------------------------------
// CREATE A NEW RESEARCH REPORT
// POST /api/research
// --------------------------------------------------

router.post("/research", async (req, res) => {
    try {
        const { topic, depth = "detailed" } = req.body || {};

        if (typeof topic !== "string" || !topic.trim()) {
            return res.status(400).json({
                success: false,
                error: "Research topic is required."
            });
        }

        if (!["brief", "detailed", "comprehensive"].includes(depth)) {
            return res.status(400).json({
                success: false,
                error: "Invalid research depth."
            });
        }

        const result = await researchTopic(topic.trim(), { depth });

        if (!result || result.success === false) {
            return res.status(502).json({
                success: false,
                error: result?.error || "Research could not be completed."
            });
        }

        const savedReport = saveResearchReport({
            ...result,
            topic: topic.trim(),
            depth
        });

        return res.status(201).json({
            success: true,
            message: "Research completed and saved.",
            report: savedReport,
            savedReportId: savedReport.id
        });

    } catch (error) {
        return sendError(res, error);
    }
});

// --------------------------------------------------
// GET AVAILABLE RESEARCH TAGS
// GET /api/research/tags
// --------------------------------------------------

router.get("/research/tags", (req, res) => {
    try {
        const tags = getResearchTags();

        return res.json({
            success: true,
            total: tags.length,
            tags
        });

    } catch (error) {
        return sendError(res, error);
    }
});

// --------------------------------------------------
// GET RESEARCH HISTORY WITH FILTERS
// GET /api/research/history
// --------------------------------------------------

router.get("/research/history", (req, res) => {
    try {
        const {
            limit = "50",
            query,
            depth,
            tag,
            from,
            to
        } = req.query;

        const parsedLimit = Number.parseInt(limit, 10);

        if (!Number.isInteger(parsedLimit) ||
            parsedLimit < 1 ||
            parsedLimit > 100) {
            return res.status(400).json({
                success: false,
                error: "Limit must be between 1 and 100."
            });
        }

        if (depth &&
            !["brief", "detailed", "comprehensive"].includes(depth)) {
            return res.status(400).json({
                success: false,
                error: "Invalid research depth filter."
            });
        }

        if (from && Number.isNaN(Date.parse(from))) {
            return res.status(400).json({
                success: false,
                error: "Invalid start date."
            });
        }

        if (to && Number.isNaN(Date.parse(to))) {
            return res.status(400).json({
                success: false,
                error: "Invalid end date."
            });
        }

        const filters = {
            query: typeof query === "string" ? query.trim() : "",
            depth: depth || "",
            tag: typeof tag === "string" ? tag.trim() : "",
            from: from || "",
            to: to || ""
        };

        const reports = getResearchReports(parsedLimit, filters);

        return res.json({
            success: true,
            total: reports.length,
            filters,
            reports
        });

    } catch (error) {
        return sendError(res, error);
    }
});

// --------------------------------------------------
// SAVE RESEARCH REPORT AS JARVIS MEMORY
// POST /api/research/:id/memory
// --------------------------------------------------

router.post("/research/:id/memory", (req, res) => {
    try {
        const id = validateId(req.params.id);
        const overwrite = req.body?.overwrite === true;

        const result = saveResearchAsMemory(id, { overwrite });

        if (!result.success && result.status === "already_saved") {
            return res.status(409).json(result);
        }

        return res.status(201).json(result);

    } catch (error) {
        const status = error.message === "Research report not found."
            ? 404
            : 400;

        return sendError(res, error, status);
    }
});

// --------------------------------------------------
// CHECK RESEARCH MEMORY STATUS
// GET /api/research/:id/memory
// --------------------------------------------------

router.get("/research/:id/memory", (req, res) => {
    try {
        const id = validateId(req.params.id);
        const result = getResearchMemoryStatus(id);

        return res.json({
            success: true,
            ...result
        });

    } catch (error) {
        return sendError(res, error, 400);
    }
});

// --------------------------------------------------
// REMOVE RESEARCH MEMORY, KEEP ORIGINAL REPORT
// DELETE /api/research/:id/memory
// --------------------------------------------------

router.delete("/research/:id/memory", (req, res) => {
    try {
        const id = validateId(req.params.id);
        const result = removeResearchMemory(id);

        if (!result.success && result.status === "not_found") {
            return res.status(404).json(result);
        }

        return res.json(result);

    } catch (error) {
        return sendError(res, error, 400);
    }
});

// --------------------------------------------------
// UPDATE RESEARCH REPORT TAGS
// PATCH /api/research/:id/tags
// --------------------------------------------------

router.patch("/research/:id/tags", (req, res) => {
    try {
        const id = validateId(req.params.id);
        const { tags } = req.body || {};

        if (!Array.isArray(tags) || tags.length > 15) {
            return res.status(400).json({
                success: false,
                error: "Tags must be an array containing at most 15 entries."
            });
        }

        if (tags.some(tag =>
            typeof tag !== "string" ||
            !tag.trim() ||
            tag.trim().length > 40
        )) {
            return res.status(400).json({
                success: false,
                error: "Each tag must be a non-empty string of at most 40 characters."
            });
        }

        const updatedReport = updateResearchTags(id, tags);

        if (!updatedReport) {
            return res.status(404).json({
                success: false,
                error: "Research report not found."
            });
        }

        return res.json({
            success: true,
            message: "Research tags updated.",
            report: updatedReport
        });

    } catch (error) {
        return sendError(res, error, 400);
    }
});

// --------------------------------------------------
// GET ONE RESEARCH REPORT
// GET /api/research/:id
// --------------------------------------------------

router.get("/research/:id", (req, res) => {
    try {
        const id = validateId(req.params.id);
        const report = getResearchReport(id);

        if (!report) {
            return res.status(404).json({
                success: false,
                error: "Research report not found."
            });
        }

        return res.json({
            success: true,
            report
        });

    } catch (error) {
        return sendError(res, error, 400);
    }
});

// --------------------------------------------------
// DELETE A RESEARCH REPORT
// DELETE /api/research/:id
// --------------------------------------------------

router.delete("/research/:id", (req, res) => {
    try {
        const id = validateId(req.params.id);
        const deleted = deleteResearchReport(id);

        if (!deleted) {
            return res.status(404).json({
                success: false,
                error: "Research report not found."
            });
        }

        return res.json({
            success: true,
            message: "Research report deleted."
        });

    } catch (error) {
        return sendError(res, error, 400);
    }
});

module.exports = router;
