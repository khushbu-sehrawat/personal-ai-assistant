
const database = require("./database");

// --------------------------------------------------
// ACTION REGISTRY
// --------------------------------------------------

const actionRegistry = new Map();

function registerAction(name, handler, description) {
    if (actionRegistry.has(name)) {
        throw new Error(`Action already registered: ${name}`);
    }

    if (typeof handler !== "function") {
        throw new Error("Action handler must be a function.");
    }

    actionRegistry.set(name, { name, handler, description });
}

function getAvailableActions() {
    return Array.from(actionRegistry.values()).map(action => ({
        name: action.name,
        description: action.description
    }));
}

// --------------------------------------------------
// INPUT VALIDATION
// --------------------------------------------------

function validateInput(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error("Action input must be an object.");
    }

    return value;
}

function validateTitle(title) {
    if (typeof title !== "string" || !title.trim()) {
        throw new Error("A valid title is required.");
    }

    if (title.trim().length > 300) {
        throw new Error("Title cannot exceed 300 characters.");
    }

    return title.trim();
}

// --------------------------------------------------
// REGISTERED ACTIONS
// --------------------------------------------------

registerAction(
    "task.create",
    async input => {
        validateInput(input);

        const title = validateTitle(input.title);
        const description = typeof input.description === "string"
            ? input.description.trim()
            : "";

        const task = database.createTask(title, description);

        return {
            success: true,
            taskId: task.id,
            title: task.title,
            status: task.status
        };
    },
    "Create a task in JARVIS."
);

registerAction(
    "reminder.create",
    async input => {
        validateInput(input);

        const title = validateTitle(input.title);
        const dueAt = new Date(input.dueAt);

        if (!input.dueAt || Number.isNaN(dueAt.getTime())) {
            throw new Error("A valid reminder date is required.");
        }

        if (dueAt.getTime() <= Date.now()) {
            throw new Error("Reminder time must be in the future.");
        }

        const reminder = database.createReminder(
            title,
            dueAt.toISOString()
        );

        return {
            success: true,
            reminderId: reminder.id,
            title: reminder.title,
            dueAt: reminder.due_at,
            status: reminder.status
        };
    },
    "Schedule a reminder in JARVIS."
);

// --------------------------------------------------
// WORKFLOW VALIDATION
// --------------------------------------------------

function validatePlan(steps) {
    if (!Array.isArray(steps) || steps.length === 0) {
        throw new Error("A workflow must contain at least one action.");
    }

    if (steps.length > 20) {
        throw new Error("A workflow cannot contain more than 20 actions.");
    }

    return steps.map((step, index) => {
        if (!step || typeof step !== "object" || Array.isArray(step)) {
            throw new Error(`Invalid action at step ${index + 1}.`);
        }

        if (typeof step.action !== "string") {
            throw new Error(`Missing action at step ${index + 1}.`);
        }

        if (!actionRegistry.has(step.action)) {
            throw new Error(
                `Unsupported action at step ${index + 1}: ${step.action}`
            );
        }

        return {
            action: step.action,
            input: validateInput(step.input || {})
        };
    });
}

// --------------------------------------------------
// WORKFLOW EXECUTOR
// --------------------------------------------------

async function executeWorkflow(goal, sessionId, requestedSteps) {
    const steps = validatePlan(requestedSteps);

    const workflow = database.createWorkflow(
        goal,
        sessionId || null,
        steps
    );

    const results = [];

    database.logActivity({
        sessionId,
        workflowId: workflow.id,
        action: "workflow.created",
        description: `Workflow created: ${goal}`,
        status: "pending",
        details: { totalSteps: steps.length }
    });

    database.updateWorkflow(workflow.id, {
        status: "running"
    });

    try {
        for (let index = 0; index < steps.length; index++) {
            const plannedStep = steps[index];

            const step = database.createWorkflowStep(
                workflow.id,
                index + 1,
                plannedStep.action,
                plannedStep.input
            );

            const registeredAction = actionRegistry.get(
                plannedStep.action
            );

            database.updateWorkflowStep(step.id, {
                status: "running"
            });

            try {
                const result = await registeredAction.handler(
                    plannedStep.input,
                    {
                        workflowId: workflow.id,
                        stepId: step.id,
                        sessionId
                    }
                );

                if (!result || result.success !== true) {
                    throw new Error(
                        "Action did not return a successful result."
                    );
                }

                database.updateWorkflowStep(step.id, {
                    status: "completed",
                    result
                });

                database.logActivity({
                    sessionId,
                    workflowId: workflow.id,
                    stepId: step.id,
                    action: plannedStep.action,
                    description: registeredAction.description,
                    status: "completed",
                    details: result
                });

                results.push({
                    step: index + 1,
                    action: plannedStep.action,
                    status: "completed",
                    result
                });

            } catch (error) {
                database.updateWorkflowStep(step.id, {
                    status: "failed",
                    error: error.message
                });

                database.logActivity({
                    sessionId,
                    workflowId: workflow.id,
                    stepId: step.id,
                    action: plannedStep.action,
                    description: `Action failed: ${plannedStep.action}`,
                    status: "failed",
                    details: { error: error.message }
                });

                results.push({
                    step: index + 1,
                    action: plannedStep.action,
                    status: "failed",
                    error: error.message
                });

                throw error;
            }
        }

        const finalResult = {
            success: true,
            completedSteps: results.length,
            results
        };

        database.updateWorkflow(workflow.id, {
            status: "completed",
            result: finalResult
        });

        database.logActivity({
            sessionId,
            workflowId: workflow.id,
            action: "workflow.completed",
            description: `Workflow completed: ${goal}`,
            status: "completed",
            details: finalResult
        });

        return {
            workflowId: workflow.id,
            status: "completed",
            ...finalResult
        };

    } catch (error) {
        database.updateWorkflow(workflow.id, {
            status: "failed",
            error: error.message,
            result: {
                success: false,
                results
            }
        });

        database.logActivity({
            sessionId,
            workflowId: workflow.id,
            action: "workflow.failed",
            description: `Workflow failed: ${goal}`,
            status: "failed",
            details: {
                error: error.message,
                completedSteps: results.filter(
                    item => item.status === "completed"
                ).length
            }
        });

        return {
            workflowId: workflow.id,
            status: "failed",
            success: false,
            error: error.message,
            results
        };
    }
}

// --------------------------------------------------
// CRASH RECOVERY
// --------------------------------------------------

function recoverInterruptedWorkflows() {
    let recoveredWorkflows = 0;
    let recoveredSteps = 0;

    try {
        const workflows = database.getWorkflows();

        for (const workflow of workflows) {
            if (workflow.status !== "running") {
                continue;
            }

            const steps = database.getWorkflowSteps(workflow.id);

            for (const step of steps) {
                if (step.status === "running") {
                    database.updateWorkflowStep(step.id, {
                        status: "interrupted",
                        error: "Execution was interrupted by a server shutdown or crash."
                    });

                    recoveredSteps++;
                }
            }

            database.updateWorkflow(workflow.id, {
                status: "interrupted",
                error: "Workflow execution was interrupted. Manual review is required."
            });

            database.logActivity({
                sessionId: workflow.session_id || null,
                workflowId: workflow.id,
                action: "workflow.interrupted",
                description: `Workflow interrupted: ${workflow.goal}`,
                status: "interrupted",
                details: {
                    recoveredSteps,
                    message: "No interrupted actions were automatically retried."
                }
            });

            recoveredWorkflows++;
        }

        console.log(
            `JARVIS recovery: ${recoveredWorkflows} interrupted workflow(s), ${recoveredSteps} interrupted step(s).`
        );

        return {
            success: true,
            recoveredWorkflows,
            recoveredSteps
        };

    } catch (error) {
        console.error("Workflow recovery error:", error.message);

        return {
            success: false,
            error: error.message,
            recoveredWorkflows,
            recoveredSteps
        };
    }
}

// --------------------------------------------------
// WORKFLOW INFORMATION
// --------------------------------------------------

function getWorkflowDetails(workflowId) {
    const workflow = database.getWorkflow(workflowId);

    if (!workflow) {
        return null;
    }

    return {
        ...workflow,
        steps: database.getWorkflowSteps(workflowId)
    };
}

function getRecentActivity(limit = 20) {
    return database.getActivityLogs(limit);
}

// Recover unfinished work when this module loads.
const recoveryResult = recoverInterruptedWorkflows();

module.exports = {
    executeWorkflow,
    getWorkflowDetails,
    getRecentActivity,
    getAvailableActions,
    recoverInterruptedWorkflows,
    recoveryResult
};
