
const express = require("express");
const approvalStatus = require("./approval-status");

const router = express.Router();

router.get("/approval-system/status", (req, res) => {
    try {
        return res.json(approvalStatus.getApprovalSystemStatus());
    } catch (error) {
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

module.exports = router;
