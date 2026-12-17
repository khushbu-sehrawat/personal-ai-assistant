
const { randomUUID } = require("crypto");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const {
    planWorkflow,
    executePlannedWorkflow
} = require("./workflow-service");

const {
    getAvailableActions
} = require("./agent-runtime");

const db = new DatabaseSync(
    path.join(__dirname, "jarvis.db")
);

const PLAN_EXPIRY_MS = 15 * 60 * 1000;
const MAX_PENDING_PLANS = 100;

db.exec(`
    CREATE TABLE IF NOT EXISTS pending_agent_plans (
        plan_id TEXT PRIMARY KEY,
        goal TEXT NOT NULL,
        session_id TEXT NOT NULL,
        plan_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_pending_agent_plans_session
    ON pending_agent_plans(session_id);

    CREATE INDEX IF NOT EXISTS idx_pending_agent_plans_expiry
    ON pending_agent_plans(expires_at);
`);

function recoverInterruptedPlans() {
    const result = db.prepare(`
        UPDATE pending_agent_plans
        SET status = 'interrupted'
        WHERE status = 'executing'
    `).run();

    if (result.changes > 0) {
        console.log(
            `JARVIS agent recovery: ${result.changes} interrupted plan(s) need review.`
        );
    }

    return result.changes;
}

// Do not automatically retry actions from interrupted plans.
const recoveredInterruptedPlans = recoverInterruptedPlans();

function removeExpiredPlans() {
    db.prepare(`
        DELETE FROM pending_agent_plans
        WHERE expires_at <= ?
          AND status = 'pending'
    `).run(Date.now());
}

function getPendingPlanCount() {
    const result = db.prepare(`
        SELECT COUNT(*) AS count
        FROM pending_agent_plans
        WHERE status = 'pending'
          AND expires_at > ?
    `).get(Date.now());

    return result.count;
}

function savePendingPlan(planId, plan, goal, sessionId) {
    const now = Date.now();

    db.prepare(`
        INSERT INTO pending_agent_plans (
            plan_id,
            goal,
            session_id,
            plan_json,
            status,
            created_at,
            expires_at
        )
        VALUES (?, ?, ?, ?, 'pending', ?, ?)
    `).run(
        planId,
        goal,
        sessionId,
        JSON.stringify(plan),
        now,
        now + PLAN_EXPIRY_MS
    );
}

function getPendingPlan(planId) {
    return db.prepare(`
        SELECT *
        FROM pending_agent_plans
        WHERE plan_id = ?
          AND status = 'pending'
    `).get(planId);
}

function claimPendingPlan(planId, sessionId) {
    const result = db.prepare(`
        UPDATE pending_agent_plans
        SET status = 'executing'
        WHERE plan_id = ?
          AND session_id = ?
          AND status = 'pending'
          AND expires_at > ?
    `).run(planId, sessionId, Date.now());

    return result.changes === 1;
}

function completePendingPlan(planId, status) {
    db.prepare(`
        UPDATE pending_agent_plans
        SET status = ?
        WHERE plan_id = ?
    `).run(status, planId);
}

async function understandGoal(goal, sessionId) {
    if (typeof goal !== "string" || !goal.trim()) {
        throw new Error("Please provide a goal.");
    }

    if (
        typeof sessionId !== "string" ||
        !sessionId.trim() ||
        sessionId.length > 150
    ) {
        throw new Error("A valid session ID is required.");
    }

    removeExpiredPlans();

    const normalizedGoal = goal.trim();
    const normalizedSessionId = sessionId.trim();

    const plan = await planWorkflow(normalizedGoal);

    if (!plan || plan.success !== true) {
        throw new Error("JARVIS could not create a workflow plan.");
    }

    const hasActions =
        Array.isArray(plan.steps) && plan.steps.length > 0;

    if (!hasActions) {
        return {
            success: true,
            goal: normalizedGoal,
            message: plan.message || "No actions are required.",
            plan,
            availableActions: getAvailableActions(),
            requiresConfirmation: false,
            status: "no_actions"
        };
    }

    if (getPendingPlanCount() >= MAX_PENDING_PLANS) {
        throw new Error(
            "Too many pending plans. Please confirm or wait for existing plans to expire."
        );
    }

    const planId = randomUUID();

    savePendingPlan(
        planId,
        plan,
        normalizedGoal,
        normalizedSessionId
    );

    return {
        success: true,
        planId,
        goal: normalizedGoal,
        message: plan.message || "",
        plan,
        availableActions: getAvailableActions(),
        requiresConfirmation: true,
        status: "awaiting_user_confirmation",
        expiresInSeconds: PLAN_EXPIRY_MS / 1000
    };
}

async function confirmAndExecutePlan(planId, sessionId) {
    if (typeof planId !== "string" || !planId.trim()) {
        throw new Error("A valid plan ID is required.");
    }

    if (
        typeof sessionId !== "string" ||
        !sessionId.trim() ||
        sessionId.length > 150
    ) {
        throw new Error("A valid session ID is required.");
    }

    const normalizedPlanId = planId.trim();
    const normalizedSessionId = sessionId.trim();

    removeExpiredPlans();

    const entry = getPendingPlan(normalizedPlanId);

    if (!entry) {
        throw new Error(
            "Plan not found, expired, or no longer pending. Please create a new plan."
        );
    }

    if (entry.session_id !== normalizedSessionId) {
        throw new Error("This plan belongs to a different session.");
    }

    let savedPlan;

    try {
        savedPlan = JSON.parse(entry.plan_json);
    } catch {
        throw new Error(
            "The saved plan is corrupted. Please create a new plan."
        );
    }

    const claimed = claimPendingPlan(
        normalizedPlanId,
        normalizedSessionId
    );

    if (!claimed) {
        throw new Error(
            "This plan has already been claimed or has expired."
        );
    }

    try {
        const execution = await executePlannedWorkflow(
            savedPlan,
            normalizedSessionId
        );

        completePendingPlan(
            normalizedPlanId,
            execution.success ? "completed" : "failed"
        );

        return {
            success: execution.success,
            planId: normalizedPlanId,
            goal: entry.goal,
            status: execution.status,
            message: execution.message,
            workflow: execution.workflow,
            execution
        };

    } catch (error) {
        completePendingPlan(normalizedPlanId, "failed");
        throw error;
    }
}

function getPendingPlans(sessionId) {
    if (
        typeof sessionId !== "string" ||
        !sessionId.trim()
    ) {
        throw new Error("A valid session ID is required.");
    }

    removeExpiredPlans();

    return db.prepare(`
        SELECT
            plan_id AS planId,
            goal,
            status,
            created_at AS createdAt,
            expires_at AS expiresAt
        FROM pending_agent_plans
        WHERE session_id = ?
          AND status = 'pending'
          AND expires_at > ?
        ORDER BY created_at DESC
    `).all(sessionId.trim(), Date.now());
}

function getInterruptedPlans(sessionId) {
    if (
        typeof sessionId !== "string" ||
        !sessionId.trim()
    ) {
        throw new Error("A valid session ID is required.");
    }

    return db.prepare(`
        SELECT
            plan_id AS planId,
            goal,
            status,
            created_at AS createdAt
        FROM pending_agent_plans
        WHERE session_id = ?
          AND status = 'interrupted'
        ORDER BY created_at DESC
    `).all(sessionId.trim());
}

module.exports = {
    understandGoal,
    confirmAndExecutePlan,
    getPendingPlans,
    getInterruptedPlans,
    recoverInterruptedPlans,
    recoveredInterruptedPlans
};
