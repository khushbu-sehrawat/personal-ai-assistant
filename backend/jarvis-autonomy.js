
"use strict";

/**
 * JARVIS AUTONOMY ENGINE
 * File: backend/jarvis-autonomy.js
 *
 * Built for Node.js 26+ using node:sqlite.
 * Safe by default: actions require approval unless explicitly marked safe.
 */

const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");
const crypto = require("node:crypto");

const db = new DatabaseSync(
  path.join(__dirname, "jarvis-autonomy.db")
);

db.exec(`
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS workflows (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  goal TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned',
  priority TEXT NOT NULL DEFAULT 'medium',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS workflow_steps (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  action_type TEXT DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'pending',
  requires_approval INTEGER NOT NULL DEFAULT 1,
  approved_at TEXT,
  result TEXT,
  error TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(workflow_id) REFERENCES workflows(id)
);

CREATE TABLE IF NOT EXISTS linked_memory (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  relation TEXT NOT NULL,
  object TEXT NOT NULL,
  source TEXT DEFAULT 'jarvis',
  confidence REAL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS action_audit (
  id TEXT PRIMARY KEY,
  workflow_id TEXT,
  step_id TEXT,
  action TEXT NOT NULL,
  status TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_feedback (
  id TEXT PRIMARY KEY,
  workflow_id TEXT,
  step_id TEXT,
  expected TEXT,
  actual TEXT,
  rating INTEGER,
  lesson TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS registered_actions (
  name TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  requires_approval INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_steps_workflow
ON workflow_steps(workflow_id);

CREATE INDEX IF NOT EXISTS idx_steps_status
ON workflow_steps(status);

CREATE INDEX IF NOT EXISTS idx_audit_created
ON action_audit(created_at);
`);

const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();

function parseJSON(value, fallback = null) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function audit(action, status, details = {}, workflowId = null, stepId = null) {
  db.prepare(`
    INSERT INTO action_audit
    (id, workflow_id, step_id, action, status, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id(), workflowId, stepId, action, status,
    JSON.stringify(details), now()
  );
}

function safeRow(row) {
  if (!row) return null;
  return { ...row };
}

// --------------------------------------------------
// 1. INTENT DETECTION
// --------------------------------------------------

function detectIntent(message = "") {
  const text = String(message).toLowerCase().trim();

  const patterns = [
    {
      type: "create_task",
      patterns: [/create (a )?task/, /remind me/, /add (a )?task/, /i need to/]
    },
    {
      type: "plan_workflow",
      patterns: [/plan (how|a|my)/, /break (this|it) down/, /make a plan/, /help me complete/]
    },
    {
      type: "research",
      patterns: [/research/, /find information/, /look up/, /compare/]
    },
    {
      type: "career",
      patterns: [/internship/, /job application/, /job search/, /career/]
    },
    {
      type: "study",
      patterns: [/study plan/, /revise/, /exam preparation/, /syllabus/]
    },
    {
      type: "email",
      patterns: [/email/, /inbox/, /reply to/, /draft a reply/]
    },
    {
      type: "linkedin",
      patterns: [/linkedin/, /professional post/, /networking/]
    },
    {
      type: "status",
      patterns: [/what is pending/, /my progress/, /status report/, /what should i do/]
    }
  ];

  for (const item of patterns) {
    if (item.patterns.some(pattern => pattern.test(text))) {
      return { type: item.type, confidence: 0.85, original: message };
    }
  }

  return { type: "conversation", confidence: 0.5, original: message };
}

// --------------------------------------------------
// 2. WORKFLOW BUILDER
// --------------------------------------------------

function createWorkflow({ title, goal, priority = "medium", steps = [] }) {
  if (!title || !goal) throw new Error("Workflow title and goal are required.");

  const workflowId = id();
  const timestamp = now();

  const insertWorkflow = db.prepare(`
    INSERT INTO workflows
    (id, title, goal, priority, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'planned', ?, ?)
  `);

  const insertStep = db.prepare(`
    INSERT INTO workflow_steps
    (id, workflow_id, title, description, action_type,
     status, requires_approval, position, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)
  `);

  const transaction = db.transaction(() => {
    insertWorkflow.run(
      workflowId, title, goal, priority, timestamp, timestamp
    );

    steps.forEach((step, index) => {
      insertStep.run(
        id(),
        workflowId,
        step.title,
        step.description || "",
        step.actionType || "manual",
        step.requiresApproval === false ? 0 : 1,
        index,
        timestamp,
        timestamp
      );
    });
  });

  transaction();
  audit("workflow_created", "success", { title, stepCount: steps.length }, workflowId);

  return getWorkflow(workflowId);
}

function getWorkflow(workflowId) {
  const workflow = db.prepare(
    "SELECT * FROM workflows WHERE id = ?"
  ).get(workflowId);

  if (!workflow) return null;

  workflow.steps = db.prepare(`
    SELECT * FROM workflow_steps
    WHERE workflow_id = ?
    ORDER BY position ASC
  `).all(workflowId);

  return workflow;
}

function listWorkflows(status = "all") {
  if (status === "all") {
    return db.prepare(`
      SELECT * FROM workflows ORDER BY updated_at DESC
    `).all();
  }

  return db.prepare(`
    SELECT * FROM workflows WHERE status = ?
    ORDER BY updated_at DESC
  `).all(status);
}

// --------------------------------------------------
// 3. STEP STATUS AND APPROVAL MANAGEMENT
// --------------------------------------------------

function updateStep(stepId, status, details = {}) {
  const allowed = [
    "pending", "awaiting_approval", "approved",
    "running", "completed", "failed", "skipped"
  ];

  if (!allowed.includes(status)) {
    throw new Error("Invalid step status.");
  }

  const step = db.prepare(
    "SELECT * FROM workflow_steps WHERE id = ?"
  ).get(stepId);

  if (!step) throw new Error("Workflow step not found.");

  if (status === "completed" && step.status !== "running") {
    throw new Error("Only running steps can be completed.");
  }

  if (status === "running" && step.requires_approval && !step.approved_at) {
    throw new Error("This action requires approval first.");
  }

  db.prepare(`
    UPDATE workflow_steps
    SET status = ?, result = ?, error = ?, updated_at = ?
    WHERE id = ?
  `).run(
    status,
    details.result ? JSON.stringify(details.result) : step.result,
    details.error || null,
    now(),
    stepId
  );

  db.prepare(`
    UPDATE workflows SET updated_at = ? WHERE id = ?
  `).run(now(), step.workflow_id);

  audit("step_status_changed", status, details, step.workflow_id, stepId);

  refreshWorkflowStatus(step.workflow_id);
  return getWorkflow(step.workflow_id);
}

function approveStep(stepId) {
  const step = db.prepare(
    "SELECT * FROM workflow_steps WHERE id = ?"
  ).get(stepId);

  if (!step) throw new Error("Step not found.");
  if (step.status === "completed") throw new Error("Step already completed.");

  db.prepare(`
    UPDATE workflow_steps
    SET status = 'approved', approved_at = ?, updated_at = ?
    WHERE id = ?
  `).run(now(), now(), stepId);

  audit("approval_granted", "approved", {}, step.workflow_id, stepId);
  return getWorkflow(step.workflow_id);
}

function rejectStep(stepId, reason = "Rejected by user") {
  const step = db.prepare(
    "SELECT * FROM workflow_steps WHERE id = ?"
  ).get(stepId);

  if (!step) throw new Error("Step not found.");

  db.prepare(`
    UPDATE workflow_steps
    SET status = 'skipped', error = ?, updated_at = ?
    WHERE id = ?
  `).run(reason, now(), stepId);

  audit("approval_rejected", "rejected", { reason }, step.workflow_id, stepId);
  return getWorkflow(step.workflow_id);
}

function refreshWorkflowStatus(workflowId) {
  const steps = db.prepare(`
    SELECT status FROM workflow_steps WHERE workflow_id = ?
  `).all(workflowId);

  if (!steps.length) return;

  const statuses = steps.map(s => s.status);
  let status = "in_progress";

  if (statuses.every(s => ["completed", "skipped"].includes(s))) {
    status = "completed";
  } else if (statuses.some(s => s === "failed")) {
    status = "attention_required";
  } else if (statuses.every(s => s === "pending")) {
    status = "planned";
  } else if (statuses.some(s => s === "awaiting_approval")) {
    status = "awaiting_approval";
  }

  db.prepare(`
    UPDATE workflows
    SET status = ?, updated_at = ?,
        completed_at = CASE WHEN ? = 'completed' THEN ? ELSE completed_at END
    WHERE id = ?
  `).run(status, now(), status, now(), workflowId);
}

// --------------------------------------------------
// 4. ACTION REGISTRY
// --------------------------------------------------

const actionHandlers = new Map();

function registerAction({ name, description, requiresApproval = true, handler }) {
  if (!name || typeof handler !== "function") {
    throw new Error("Action name and handler are required.");
  }

  actionHandlers.set(name, handler);

  db.prepare(`
    INSERT INTO registered_actions
    (name, description, requires_approval, enabled)
    VALUES (?, ?, ?, 1)
    ON CONFLICT(name) DO UPDATE SET
      description = excluded.description,
      requires_approval = excluded.requires_approval,
      enabled = 1
  `).run(name, description || name, requiresApproval ? 1 : 0);

  return true;
}

function listActions() {
  return db.prepare(`
    SELECT name, description, requires_approval, enabled
    FROM registered_actions ORDER BY name
  `).all();
}

async function executeAction(name, payload = {}, approved = false) {
  const action = db.prepare(`
    SELECT * FROM registered_actions WHERE name = ? AND enabled = 1
  `).get(name);

  if (!action) throw new Error("Action is not registered or enabled.");

  if (action.requires_approval && !approved) {
    audit("action_blocked", "awaiting_approval", { name, payload });
    return {
      success: false,
      requiresApproval: true,
      message: "Approval required before execution."
    };
  }

  const handler = actionHandlers.get(name);
  if (!handler) throw new Error("Action handler is unavailable.");

  audit("action_started", "running", { name });

  try {
    const result = await handler(payload);
    audit("action_finished", "success", { name, result });
    return { success: true, result };
  } catch (error) {
    audit("action_finished", "failed", { name, error: error.message });
    throw error;
  }
}

// --------------------------------------------------
// 5. LINKED MEMORY
// --------------------------------------------------

function rememberLink({ subject, relation, object, source = "jarvis", confidence = 1 }) {
  if (!subject || !relation || !object) {
    throw new Error("Subject, relation and object are required.");
  }

  const existing = db.prepare(`
    SELECT id FROM linked_memory
    WHERE subject = ? AND relation = ? AND object = ?
  `).get(subject, relation, object);

  if (existing) return existing.id;

  const memoryId = id();

  db.prepare(`
    INSERT INTO linked_memory
    (id, subject, relation, object, source, confidence, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(memoryId, subject, relation, object, source, confidence, now());

  audit("memory_link_created", "success", { subject, relation, object });
  return memoryId;
}

function findRelatedMemory(value) {
  const term = `%${String(value).trim()}%`;

  return db.prepare(`
    SELECT * FROM linked_memory
    WHERE subject LIKE ? OR object LIKE ?
    ORDER BY confidence DESC, created_at DESC
    LIMIT 100
  `).all(term, term);
}

// --------------------------------------------------
// 6. PREDICTIVE ALERTS
// --------------------------------------------------

function getPredictions() {
  const alerts = [];
  const currentTime = Date.now();
  const soon = currentTime + 48 * 60 * 60 * 1000;

  const steps = db.prepare(`
    SELECT * FROM workflow_steps
    WHERE status IN ('pending', 'awaiting_approval', 'failed')
  `).all();

  for (const step of steps) {
    if (step.status === "failed") {
      alerts.push({
        type: "failed_work",
        severity: "high",
        title: `Failed workflow step: ${step.title}`,
        recommendation: "Review the failure and retry or revise the step."
      });
    }

    if (step.status === "awaiting_approval") {
      alerts.push({
        type: "approval_waiting",
        severity: "medium",
        title: `Approval needed: ${step.title}`,
        recommendation: "Review this action to unblock the workflow."
      });
    }
  }

  const unfinished = db.prepare(`
    SELECT COUNT(*) AS count FROM workflows
    WHERE status NOT IN ('completed', 'cancelled')
  `).get();

  if (unfinished.count >= 5) {
    alerts.push({
      type: "workload",
      severity: "medium",
      title: "Several workflows are still active",
      recommendation: "Prioritize existing work before creating more."
    });
  }

  const failures = db.prepare(`
    SELECT COUNT(*) AS count FROM action_audit
    WHERE status = 'failed'
      AND created_at >= ?
  `).get(new Date(currentTime - 24 * 60 * 60 * 1000).toISOString());

  if (failures.count > 0) {
    alerts.push({
      type: "system_reliability",
      severity: "high",
      title: `${failures.count} action failure(s) in the last 24 hours`,
      recommendation: "Inspect the audit log and resolve recurring errors."
    });
  }

  return alerts;
}

// --------------------------------------------------
// 7. SELF-EVALUATION AND LEARNING
// --------------------------------------------------

function recordEvaluation({
  workflowId = null,
  stepId = null,
  expected = "",
  actual = "",
  rating = 3,
  lesson = ""
}) {
  const safeRating = Math.max(1, Math.min(5, Number(rating) || 3));

  const feedbackId = id();

  db.prepare(`
    INSERT INTO agent_feedback
    (id, workflow_id, step_id, expected, actual, rating, lesson, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    feedbackId, workflowId, stepId,
    expected, actual, safeRating, lesson, now()
  );

  audit("evaluation_recorded", "success", {
    rating: safeRating,
    lesson
  }, workflowId, stepId);

  return feedbackId;
}

function getLessons(limit = 30) {
  return db.prepare(`
    SELECT * FROM agent_feedback
    WHERE lesson != ''
    ORDER BY created_at DESC
    LIMIT ?
  `).all(Math.max(1, Math.min(100, Number(limit) || 30)));
}

// --------------------------------------------------
// 8. RECOVERY AFTER RESTART
// --------------------------------------------------

function recoverInterruptedWork() {
  const interrupted = db.prepare(`
    SELECT * FROM workflow_steps WHERE status = 'running'
  `).all();

  for (const step of interrupted) {
    db.prepare(`
      UPDATE workflow_steps
      SET status = 'failed',
          error = 'Interrupted by server restart; verification required.',
          updated_at = ?
      WHERE id = ?
    `).run(now(), step.id);

    audit(
      "interrupted_step_recovered",
      "attention_required",
      { title: step.title },
      step.workflow_id,
      step.id
    );

    refreshWorkflowStatus(step.workflow_id);
  }

  return { recovered: interrupted.length };
}

// --------------------------------------------------
// 9. AUDIT HISTORY
// --------------------------------------------------

function getAuditHistory(limit = 100) {
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));

  return db.prepare(`
    SELECT * FROM action_audit
    ORDER BY created_at DESC
    LIMIT ?
  `).all(safeLimit).map(row => ({
    ...row,
    details: parseJSON(row.details, {})
  }));
}

// --------------------------------------------------
// 10. JARVIS AUTONOMY OVERVIEW
// --------------------------------------------------

function getOverview() {
  const count = (sql) => db.prepare(sql).get().count;

  return {
    workflows: {
      total: count("SELECT COUNT(*) AS count FROM workflows"),
      active: count("SELECT COUNT(*) AS count FROM workflows WHERE status NOT IN ('completed', 'cancelled')"),
      completed: count("SELECT COUNT(*) AS count FROM workflows WHERE status = 'completed'"),
      attentionRequired: count("SELECT COUNT(*) AS count FROM workflows WHERE status = 'attention_required'")
    },
    steps: {
      pending: count("SELECT COUNT(*) AS count FROM workflow_steps WHERE status = 'pending'"),
      awaitingApproval: count("SELECT COUNT(*) AS count FROM workflow_steps WHERE status = 'awaiting_approval'"),
      failed: count("SELECT COUNT(*) AS count FROM workflow_steps WHERE status = 'failed'"),
      completed: count("SELECT COUNT(*) AS count FROM workflow_steps WHERE status = 'completed'")
    },
    memoryLinks: count("SELECT COUNT(*) AS count FROM linked_memory"),
    registeredActions: count("SELECT COUNT(*) AS count FROM registered_actions WHERE enabled = 1"),
    alerts: getPredictions()
  };
}

function getContext() {
  return {
    overview: getOverview(),
    activeWorkflows: listWorkflows("in_progress"),
    awaitingApproval: db.prepare(`
      SELECT * FROM workflow_steps WHERE status = 'awaiting_approval'
      ORDER BY created_at DESC
    `).all(),
    recentLessons: getLessons(10),
    recentActivity: getAuditHistory(20)
  };
}

// --------------------------------------------------
// 11. INITIALIZATION
// --------------------------------------------------

const recovery = recoverInterruptedWork();

module.exports = {
  detectIntent,
  createWorkflow,
  getWorkflow,
  listWorkflows,
  updateStep,
  approveStep,
  rejectStep,
  registerAction,
  listActions,
  executeAction,
  rememberLink,
  findRelatedMemory,
  getPredictions,
  recordEvaluation,
  getLessons,
  recoverInterruptedWork,
  getAuditHistory,
  getOverview,
  getContext,
  recovery
};
