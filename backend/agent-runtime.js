
const actionRegistry = require("./action-registry");
const approvalWorkflow = require("./approval-workflow");

function getAvailableActions() {
    return actionRegistry.getRegisteredActions();
}

async function executeAgentAction(action, payload = {}) {
    if (typeof action !== "string" || !action.trim()) {
        throw new Error("A valid action name is required.");
    }

    if (
        payload === null ||
        typeof payload !== "object" ||
        Array.isArray(payload)
    ) {
        throw new Error("Payload must be an object.");
    }

    const normalizedAction = action.trim().toLowerCase();

    const registeredAction = getAvailableActions().find(
        item => item.name === normalizedAction
    );

    if (!registeredAction) {
        throw new Error(`Action "${normalizedAction}" is not registered.`);
    }

    const result = await actionRegistry.executeAction(
        normalizedAction,
        payload
    );

    if (registeredAction.requiresApproval) {
        return {
            success: Boolean(result && result.success),
            action: normalizedAction,
            status: result?.status || "awaiting_approval",
            requiresApproval: true,
            executed: false,
            result
        };
    }

    return {
        success: Boolean(result && result.success),
        action: normalizedAction,
        status: result?.success ? "completed" : "failed",
        requiresApproval: false,
        executed: Boolean(result && result.success),
        result
    };
}

async function getPendingAgentApprovals() {
    return await approvalWorkflow.getPendingExecutions();
}

module.exports = {
    getAvailableActions,
    executeAgentAction,
    getPendingAgentApprovals
};
