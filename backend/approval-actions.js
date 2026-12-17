
const actionRegistry = require("./action-registry");

function initializeApprovalActions() {
    const registered = [];

    registered.push(
        actionRegistry.registerAction(
            "demo.create_note",
            async payload => ({
                message: "Demo note action executed.",
                title: payload.title || "Untitled",
                content: payload.content || ""
            }),
            {
                requiresApproval: false,
                description: "Create a demonstration note"
            }
        )
    );

    registered.push(
        actionRegistry.registerAction(
            "demo.external_publish",
            async payload => ({
                message: "Demo publishing action executed.",
                content: payload.content || ""
            }),
            {
                requiresApproval: true,
                description: "Publish content to an external platform"
            }
        )
    );

    return {
        success: true,
        registered
    };
}

module.exports = {
    initializeApprovalActions
};
