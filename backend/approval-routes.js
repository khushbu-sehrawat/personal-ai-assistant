
const express = require("express");
const approvalEngine = require("./approval-engine");
const approvalWorkflow = require("./approval-workflow");

const router = express.Router();

// View all actions awaiting approval.
router.get("/approvals", (req, res) => {
    try {
        return res.json({
            success: true,
            approvals: approvalWorkflow.getPendingExecutions()
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// View approval history.
router.get("/approvals/history", (req, res) => {
    try {
        return res.json({
            success: true,
            history: approvalEngine.getApprovalHistory(
                req.query.limit
            )
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Approve or reject a pending action.
router.post("/approvals/:id/decision", async (req, res) => {
    try {
        const { decision } = req.body;

        if (!["approve", "reject"].includes(decision)) {
            return res.status(400).json({
                success: false,
                error: "Decision must be approve or reject."
            });
        }

        const result =
            await approvalWorkflow.decideProtectedExecution(
                req.params.id,
                decision
            );

        return res.status(result.success ? 200 : 404).json(result);
    } catch (error) {
        return res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

// Cancel an action that has not yet been approved.
router.delete("/approvals/:id", (req, res) => {
    try {
        const result =
            approvalWorkflow.cancelPendingExecution(req.params.id);

        return res.status(result.success ? 200 : 404).json(result);
    } catch (error) {
        return res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

module.exports = router;
