
const knowledgeService = require("./knowledge-service");

function sendError(res, error, message) {
    console.error("JARVIS Knowledge Controller:", error.message);

    return res.status(500).json({
        success: false,
        message,
        error: error.message
    });
}

async function initialize(req, res) {
    try {
        return res.json(
            knowledgeService.initializeKnowledgeService()
        );
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not initialize knowledge service."
        );
    }
}

async function shutdown(req, res) {
    try {
        return res.json(
            knowledgeService.shutdownKnowledgeService()
        );
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not shut down knowledge service."
        );
    }
}

async function status(req, res) {
    try {
        return res.json(
            knowledgeService.getKnowledgeServiceStatus()
        );
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not retrieve knowledge service status."
        );
    }
}

async function search(req, res) {
    try {
        const query = String(req.query.q || "");

        if (!query.trim()) {
            return res.status(400).json({
                success: false,
                message: "Search query is required."
            });
        }

        const result = await knowledgeService.search(query, {
            limit: req.query.limit
        });

        return res.json(result);
    } catch (error) {
        return sendError(
            res,
            error,
            "Knowledge search failed."
        );
    }
}

async function list(req, res) {
    try {
        const result = await knowledgeService.list({
            limit: req.query.limit,
            query: req.query.query,
            depth: req.query.depth,
            tag: req.query.tag,
            from: req.query.from,
            to: req.query.to
        });

        return res.json(result);
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not retrieve knowledge library."
        );
    }
}

async function getItem(req, res) {
    try {
        const result = await knowledgeService.getItem(
            req.params.id
        );

        if (!result.success) {
            return res.status(404).json(result);
        }

        return res.json(result);
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not retrieve knowledge item."
        );
    }
}

async function overview(req, res) {
    try {
        return res.json(
            await knowledgeService.getOverview()
        );
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not retrieve knowledge overview."
        );
    }
}

async function saveToMemory(req, res) {
    try {
        const result = await knowledgeService.saveToMemory(
            req.params.id,
            {
                overwrite: req.body?.overwrite === true
            }
        );

        if (!result.success) {
            return res.status(404).json(result);
        }

        return res.json(result);
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not save knowledge to memory."
        );
    }
}

async function removeFromMemory(req, res) {
    try {
        const result = await knowledgeService.removeFromMemory(
            req.params.id
        );

        if (!result.success) {
            return res.status(404).json(result);
        }

        return res.json(result);
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not remove knowledge from memory."
        );
    }
}

async function rebuildIndex(req, res) {
    try {
        const result = await knowledgeService.rebuildIndex(
            req.body?.reason || "api_request"
        );

        return res.json(result);
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not rebuild knowledge index."
        );
    }
}

async function rebuildFromEvent(req, res) {
    try {
        const result = await knowledgeService.rebuildFromKnowledgeEvent(
            req.body?.reason || "api_event_request"
        );

        return res.json(result);
    } catch (error) {
        return sendError(
            res,
            error,
            "Event-based knowledge rebuilding failed."
        );
    }
}

async function notifyReportCreated(req, res) {
    try {
        const result = knowledgeService.notifyReportCreated(
            req.body?.reportId
        );

        return res.json(result);
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not publish report-created event."
        );
    }
}

async function notifyReportUpdated(req, res) {
    try {
        const result = knowledgeService.notifyReportUpdated(
            req.body?.reportId
        );

        return res.json(result);
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not publish report-updated event."
        );
    }
}

async function notifyReportDeleted(req, res) {
    try {
        const result = knowledgeService.notifyReportDeleted(
            req.body?.reportId
        );

        return res.json(result);
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not publish report-deleted event."
        );
    }
}

async function activity(req, res) {
    try {
        return res.json(
            knowledgeService.getActivity({
                limit: req.query.limit,
                event: req.query.event
            })
        );
    } catch (error) {
        return sendError(
            res,
            error,
            "Could not retrieve knowledge activity."
        );
    }
}

module.exports = {
    initialize,
    shutdown,
    status,
    search,
    list,
    getItem,
    overview,
    saveToMemory,
    removeFromMemory,
    rebuildIndex,
    rebuildFromEvent,
    notifyReportCreated,
    notifyReportUpdated,
    notifyReportDeleted,
    activity
};
