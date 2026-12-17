
const express = require("express");
const { randomUUID } = require("crypto");

const router = express.Router();

const {
    getAvailableActions,
    executeAgentAction,
    getPendingAgentApprovals
} = require("./agent-runtime");

const {
    understandGoal,
    confirmAndExecutePlan,
    getPendingPlans,
    getInterruptedPlans
} = require("./agent-orchestrator");

const {
    getWorkflowDetails,
    getRecentActivity
} = require("./action-engine");

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

function getSessionId(value) {
    if (
        typeof value !== "string" ||
        !value.trim() ||
        value.trim().length > 150
    ) {
        return null;
    }

    return value.trim();
}

function getActivityLimit(value) {
    const parsed = Number.parseInt(value, 10);

    if (!Number.isInteger(parsed)) {
        return 20;
    }

    return Math.min(Math.max(parsed, 1), 100);
}

// --------------------------------------------------
// REGISTERED ACTIONS
// --------------------------------------------------

router.get("/agent/actions", (req, res) => {
    try {
        res.json({
            success: true,
            actions: getAvailableActions()
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// --------------------------------------------------
// CREATE A PLAN
// --------------------------------------------------

router.post("/agent/plan", async (req, res) => {
    try {
        const { goal } = req.body || {};

        if (typeof goal !== "string" || !goal.trim()) {
            return res.status(400).json({
                success: false,
                error: "Please provide a goal."
            });
        }

        const sessionId =
            getSessionId(req.body?.sessionId) || randomUUID();

        const result = await understandGoal(goal, sessionId);

        res.json({
            ...result,
            sessionId
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

// --------------------------------------------------
// CONFIRM AND EXECUTE A PLAN
// --------------------------------------------------

router.post("/agent/confirm", async (req, res) => {
    try {
        const { planId, sessionId, confirmed } = req.body || {};

        if (confirmed !== true) {
            return res.status(400).json({
                success: false,
                error: "Explicit confirmation is required."
            });
        }

        const validSessionId = getSessionId(sessionId);

        if (!validSessionId) {
            return res.status(400).json({
                success: false,
                error: "A valid session ID is required."
            });
        }

        const result = await confirmAndExecutePlan(
            planId,
            validSessionId
        );

        res.json(result);
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

// --------------------------------------------------
// PENDING PLANS
// --------------------------------------------------

router.get("/agent/plans", (req, res) => {
    try {
        const sessionId = getSessionId(req.query.sessionId);

        if (!sessionId) {
            return res.status(400).json({
                success: false,
                error: "A valid sessionId query parameter is required."
            });
        }

        res.json({
            success: true,
            plans: getPendingPlans(sessionId)
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// --------------------------------------------------
// INTERRUPTED PLANS
// --------------------------------------------------

router.get("/agent/interrupted", (req, res) => {
    try {
        const sessionId = getSessionId(req.query.sessionId);

        if (!sessionId) {
            return res.status(400).json({
                success: false,
                error: "A valid sessionId query parameter is required."
            });
        }

        res.json({
            success: true,
            plans: getInterruptedPlans(sessionId)
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// --------------------------------------------------
// WORKFLOW ACTIVITY
// --------------------------------------------------

router.get("/agent/activity", (req, res) => {
    try {
        const limit = getActivityLimit(req.query.limit);

        res.json({
            success: true,
            activity: getRecentActivity(limit)
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// --------------------------------------------------
// WORKFLOW DETAILS
// --------------------------------------------------

router.get("/agent/workflows/:workflowId", (req, res) => {
    try {
        const workflowId = req.params.workflowId;

        if (!workflowId || workflowId.length > 150) {
            return res.status(400).json({
                success: false,
                error: "A valid workflow ID is required."
            });
        }

        const workflow = getWorkflowDetails(workflowId);

        if (!workflow) {
            return res.status(404).json({
                success: false,
                error: "Workflow not found."
            });
        }

        res.json({
            success: true,
            workflow
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// --------------------------------------------------
// EXECUTE A SINGLE REGISTERED ACTION
// Protected actions use the approval system.
// --------------------------------------------------

router.post("/agent/execute", async (req, res) => {
    try {
        const { action, payload = {} } = req.body || {};

        const result = await executeAgentAction(action, payload);

        res.json(result);
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

// --------------------------------------------------
// PENDING APPROVALS
// --------------------------------------------------

router.get("/agent/approvals", async (req, res) => {
    try {
        const approvals = await getPendingAgentApprovals();

        res.json({
            success: true,
            approvals
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

module.exports = router;
