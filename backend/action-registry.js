
const approvalEngine = require("./approval-engine");

const actions = new Map();

function registerAction(name, handler, options = {}) {
    if (typeof name !== "string" || !name.trim()) {
        throw new Error("Action name is required.");
    }

    if (typeof handler !== "function") {
        throw new Error("Action handler must be a function.");
    }

    const normalizedName = name.trim().toLowerCase();

    if (actions.has(normalizedName)) {
        throw new Error(`Action already registered: ${normalizedName}`);
    }

    const protectedAction =
        approvalEngine.isProtectedAction(normalizedName);

    const requiresApproval =
        protectedAction || options.requiresApproval === true;

    actions.set(normalizedName, {
        handler,
        requiresApproval,
        description: options.description || normalizedName
    });

    return {
        success: true,
        action: normalizedName,
        requiresApproval
    };
}

async function executeAction(name, payload = {}) {
    const normalizedName = String(name).trim().toLowerCase();
    const action = actions.get(normalizedName);

    if (!action) {
        return {
            success: false,
            error: `Unknown action: ${normalizedName}`
        };
    }

    if (action.requiresApproval) {
        const workflow = require("./approval-workflow");

        return workflow.requestProtectedExecution({
            action: normalizedName,
            description: action.description,
            payload
        });
    }

    return executeApprovedAction(normalizedName, payload);
}

async function executeApprovedAction(name, payload = {}) {
    const normalizedName = String(name).trim().toLowerCase();
    const action = actions.get(normalizedName);

    if (!action) {
        return {
            success: false,
            error: `Action handler unavailable: ${normalizedName}`
        };
    }

    try {
        const result = await action.handler(payload);

        return {
            success: true,
            action: normalizedName,
            result
        };
    } catch (error) {
        return {
            success: false,
            action: normalizedName,
            error: error.message
        };
    }
}

function getRegisteredActions() {
    return Array.from(actions.entries()).map(([name, action]) => ({
        name,
        description: action.description,
        requiresApproval: action.requiresApproval
    }));
}

function unregisterAction(name) {
    return actions.delete(String(name).trim().toLowerCase());
}

module.exports = {
    registerAction,
    executeAction,
    executeApprovedAction,
    getRegisteredActions,
    unregisterAction
};
