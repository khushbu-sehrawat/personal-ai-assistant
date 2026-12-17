
const express = require("express");

const {
    confirmCommand
} = require("./command-executor");

const {
    cancelConfirmation
} = require("./confirmation-engine");

const router = express.Router();

// Confirm a pending action
router.post("/confirmations/:id/approve", (req, res) => {
    try {
        const sessionId = req.body.sessionId || "default";

        const result = confirmCommand(
            req.params.id,
            sessionId
        );

        return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Cancel a pending action
router.post("/confirmations/:id/cancel", (req, res) => {
    try {
        const sessionId = req.body.sessionId || "default";

        const cancelled = cancelConfirmation(
            req.params.id,
            sessionId
        );

        return res.status(cancelled ? 200 : 404).json({
            success: cancelled,
            reply: cancelled
                ? "I've cancelled that action."
                : "That confirmation is no longer available."
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

module.exports = router;
