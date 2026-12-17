
const { createWorkflowPlan, validatePlan } = require("./workflow-planner");
const { executeWorkflow, getWorkflowDetails } = require("./action-engine");

async function planWorkflow(goal) {
  const plan = await createWorkflowPlan(goal);

  return {
    success: true,
    status: plan.steps.length > 0 ? "planned" : "no_actions",
    goal: plan.goal,
    message: plan.message,
    steps: plan.steps,
    provider: plan.provider,
    model: plan.model
  };
}

async function executePlannedWorkflow(plan, sessionId) {
  if (!plan || typeof plan !== "object") {
    throw new Error("A valid workflow plan is required.");
  }

  if (!sessionId || typeof sessionId !== "string") {
    throw new Error("A valid session ID is required.");
  }

  const validatedPlan = validatePlan({
    goal: plan.goal,
    message: plan.message,
    steps: plan.steps
  });

  if (validatedPlan.steps.length === 0) {
    return {
      success: true,
      status: "no_actions",
      message: validatedPlan.message || "No actions are required.",
      workflow: null
    };
  }

  const execution = await executeWorkflow(
    validatedPlan.goal,
    sessionId,
    validatedPlan.steps
  );

  return {
    success: execution.success,
    status: execution.status,
    message: execution.success
      ? "Workflow completed successfully."
      : "Workflow execution failed.",
    workflow: getWorkflowDetails(execution.workflowId),
    execution
  };
}

module.exports = {
  planWorkflow,
  executePlannedWorkflow
};
