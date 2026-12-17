
const approvalRouter = require("./approval-routes");
const approvalActions = require("./approval-actions");
const approvalStatus = require("./approval-status");

let initialized = false;

function initializeApprovalSystem(app) {
    if (!app) {
        throw new Error("Express app is required.");
    }

    if (initialized) {
        return {
            success: true,
            message: "Approval system is already initialized."
        };
    }

    // Register executable actions.
    const registration = approvalActions.initializeApprovalActions();

    // Mount approval APIs.
    app.use("/api", approvalRouter);

    initialized = true;

    return {
        success: true,
        message: "Approval system initialized.",
        registration,
        status: approvalStatus.getApprovalSystemStatus()
    };
}

function getBootstrapStatus() {
    return {
        initialized,
        ...approvalStatus.getApprovalSystemStatus()
    };
}

module.exports = {
    initializeApprovalSystem,
    getBootstrapStatus
};
