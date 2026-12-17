
const approvalEngine = require("./approval-engine");
const actionRegistry = require("./action-registry");

async function requestProtectedExecution({
    action,
    description,
    payload = {}
}) {
    const normalizedAction = String(action).trim().toLowerCase();

    const registered = actionRegistry.getRegisteredActions()
        .find(item => item.name === normalizedAction);

    if (!registered) {
        return {
            success: false,
            message: `Action is not registered: ${normalizedAction}`
        };
    }

    if (!registered.requiresApproval) {
        return {
            success: false,
            message: "This action does not require approval."
        };
    }

    return approvalEngine.requestApproval({
        action: normalizedAction,
        description: description || registered.description,
        requestedBy: "JARVIS",
        payload
    });
}

async function decideProtectedExecution(approvalId, decision) {
    const approval = approvalEngine.getApprovalStatus(approvalId);

    if (!approval.success) {
        return {
            success: false,
            message: "Approval request not found or expired."
        };
    }

    if (decision === "reject") {
        return approvalEngine.decideApproval(
            approvalId,
            "reject",
            "user"
        );
    }

    if (decision !== "approve") {
        return {
            success: false,
            message: "Decision must be approve or reject."
        };
    }

    const actionName = approval.approval.action;
    const action = actionRegistry.getRegisteredActions()
        .find(item => item.name === actionName);

    if (!action) {
        return {
            success: false,
            message: "The action handler is unavailable. No action was executed."
        };
    }

    // Record approval before executing the action.
    const decisionResult = approvalEngine.decideApproval(
        approvalId,
        "approve",
        "user"
    );

    if (!decisionResult.success) {
        return decisionResult;
    }

    try {
        const executionResult = await actionRegistry.executeApprovedAction(
            actionName,
            approval.approval.payload
        );

        return {
            success: executionResult.success,
            status: executionResult.success ? "completed" : "failed",
            action: actionName,
            result: executionResult.result,
            error: executionResult.error
        };
    } catch (error) {
        return {
            success: false,
            status: "failed",
            action: actionName,
            error: error.message
        };
    }
}

function getPendingExecutions() {
    return approvalEngine.getPendingApprovals();
}

function cancelPendingExecution(approvalId) {
    return approvalEngine.decideApproval(
        approvalId,
        "reject",
        "user"
    );
}

module.exports = {
    requestProtectedExecution,
    decideProtectedExecution,
    getPendingExecutions,
    cancelPendingExecution
};
