
const approvalEngine = require("./approval-engine");
const actionRegistry = require("./action-registry");

function getApprovalSystemStatus() {
    const pending = approvalEngine.getPendingApprovals();
    const history = approvalEngine.getApprovalHistory(200);
    const actions = actionRegistry.getRegisteredActions();

    return {
        success: true,
        system: "approval-control",
        pendingCount: pending.length,
        registeredActionCount: actions.length,
        approvedCount: history.filter(
            item => item.status === "approved"
        ).length,
        rejectedCount: history.filter(
            item => item.status === "rejected"
        ).length,
        actions
    };
}

module.exports = {
    getApprovalSystemStatus
};
