
const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");

const dbPath = path.join(__dirname, "jarvis.db");
const db = new DatabaseSync(dbPath);

db.exec(`
    CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        timestamp TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_messages_session
    ON messages(session_id);

    CREATE TABLE IF NOT EXISTS memories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        memory_key TEXT NOT NULL UNIQUE,
        memory_value TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_memories_category
    ON memories(category);

    CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending'
            CHECK(status IN ('pending', 'completed')),
        created_at TEXT NOT NULL,
        completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS reminders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        due_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending'
            CHECK(status IN ('pending', 'triggered', 'dismissed')),
        created_at TEXT NOT NULL,
        triggered_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_status
    ON tasks(status);

    CREATE INDEX IF NOT EXISTS idx_reminders_due
    ON reminders(status, due_at);

    -- NEW: Complete workflows requested from JARVIS.
    CREATE TABLE IF NOT EXISTS workflow_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT,
        goal TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued'
            CHECK(status IN (
                'queued',
                'running',
                'awaiting_approval',
                'completed',
                'failed',
                'cancelled'
            )),
        plan_json TEXT NOT NULL DEFAULT '[]',
        result_json TEXT,
        error TEXT,
        created_at TEXT NOT NULL,
        started_at TEXT,
        completed_at TEXT,
        updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_workflow_runs_status
    ON workflow_runs(status);

    CREATE INDEX IF NOT EXISTS idx_workflow_runs_created
    ON workflow_runs(created_at);

    -- NEW: Individual actions belonging to a workflow.
    CREATE TABLE IF NOT EXISTS workflow_steps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        workflow_id INTEGER NOT NULL,
        step_order INTEGER NOT NULL,
        action TEXT NOT NULL,
        input_json TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'queued'
            CHECK(status IN (
                'queued',
                'running',
                'awaiting_approval',
                'completed',
                'failed',
                'skipped'
            )),
        result_json TEXT,
        error TEXT,
        created_at TEXT NOT NULL,
        started_at TEXT,
        completed_at TEXT,
        FOREIGN KEY(workflow_id)
            REFERENCES workflow_runs(id) ON DELETE CASCADE,
        UNIQUE(workflow_id, step_order)
    );

    CREATE INDEX IF NOT EXISTS idx_workflow_steps_workflow
    ON workflow_steps(workflow_id, step_order);

    CREATE INDEX IF NOT EXISTS idx_workflow_steps_status
    ON workflow_steps(status);

    -- NEW: A permanent record of what JARVIS actually does.
    CREATE TABLE IF NOT EXISTS activity_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT,
        workflow_id INTEGER,
        step_id INTEGER,
        action TEXT NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'completed'
            CHECK(status IN (
                'completed',
                'failed',
                'pending',
                'approval_required'
            )),
        details_json TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY(workflow_id)
            REFERENCES workflow_runs(id) ON DELETE SET NULL,
        FOREIGN KEY(step_id)
            REFERENCES workflow_steps(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_activity_created
    ON activity_logs(created_at);

    CREATE INDEX IF NOT EXISTS idx_activity_workflow
    ON activity_logs(workflow_id);
`);

const now = () => new Date().toISOString();

function serialize(value) {
    if (value === undefined || value === null) return null;
    return JSON.stringify(value);
}

function parseJson(value, fallback = null) {
    if (!value) return fallback;

    try {
        return JSON.parse(value);
    } catch {
        return fallback;
    }
}

// -------------------- MESSAGES --------------------

function saveMessage(sessionId, role, content) {
    db.prepare(`
        INSERT INTO messages (session_id, role, content, timestamp)
        VALUES (?, ?, ?, ?)
    `).run(sessionId, role, content, now());
}

function getMessages(sessionId) {
    return db.prepare(`
        SELECT id, role, content, timestamp
        FROM messages
        WHERE session_id = ?
        ORDER BY id ASC
    `).all(sessionId);
}

// -------------------- MEMORIES --------------------

function saveMemory(key, value, category = "general") {
    if (
        typeof key !== "string" || !key.trim() ||
        typeof value !== "string" || !value.trim()
    ) {
        throw new Error("Memory key and value are required.");
    }

    const timestamp = now();

    db.prepare(`
        INSERT INTO memories (
            memory_key, memory_value, category, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(memory_key)
        DO UPDATE SET
            memory_value = excluded.memory_value,
            category = excluded.category,
            updated_at = excluded.updated_at
    `).run(
        key.trim().toLowerCase(),
        value.trim(),
        category.trim(),
        timestamp,
        timestamp
    );
}

function getMemories() {
    return db.prepare(`
        SELECT id, memory_key, memory_value, category, created_at, updated_at
        FROM memories
        ORDER BY updated_at DESC
    `).all();
}

function getMemory(key) {
    return db.prepare(`
        SELECT id, memory_key, memory_value, category, created_at, updated_at
        FROM memories
        WHERE memory_key = ?
    `).get(key.trim().toLowerCase());
}

function deleteMemory(key) {
    return db.prepare(`
        DELETE FROM memories WHERE memory_key = ?
    `).run(key.trim().toLowerCase()).changes > 0;
}

// -------------------- TASKS --------------------

function createTask(title, description = "") {
    const result = db.prepare(`
        INSERT INTO tasks (title, description, created_at)
        VALUES (?, ?, ?)
    `).run(title.trim(), description.trim(), now());

    return getTask(Number(result.lastInsertRowid));
}

function getTask(id) {
    return db.prepare(`
        SELECT * FROM tasks WHERE id = ?
    `).get(id);
}

function getTasks(status = "all") {
    if (status === "all") {
        return db.prepare(`
            SELECT * FROM tasks ORDER BY id DESC
        `).all();
    }

    return db.prepare(`
        SELECT * FROM tasks WHERE status = ? ORDER BY id DESC
    `).all(status);
}

function completeTask(id) {
    const result = db.prepare(`
        UPDATE tasks
        SET status = 'completed', completed_at = ?
        WHERE id = ? AND status = 'pending'
    `).run(now(), id);

    return result.changes > 0;
}

function deleteTask(id) {
    return db.prepare(`
        DELETE FROM tasks WHERE id = ?
    `).run(id).changes > 0;
}

// -------------------- REMINDERS --------------------

function createReminder(title, dueAt) {
    const result = db.prepare(`
        INSERT INTO reminders (title, due_at, created_at)
        VALUES (?, ?, ?)
    `).run(title.trim(), dueAt, now());

    return db.prepare(`
        SELECT * FROM reminders WHERE id = ?
    `).get(Number(result.lastInsertRowid));
}

function getReminders(status = "all") {
    if (status === "all") {
        return db.prepare(`
            SELECT * FROM reminders ORDER BY due_at ASC
        `).all();
    }

    return db.prepare(`
        SELECT * FROM reminders
        WHERE status = ?
        ORDER BY due_at ASC
    `).all(status);
}

function getDueReminders() {
    return db.prepare(`
        SELECT * FROM reminders
        WHERE status = 'pending'
        AND due_at <= ?
        ORDER BY due_at ASC
    `).all(now());
}

function acknowledgeReminder(id) {
    return db.prepare(`
        UPDATE reminders
        SET status = 'triggered', triggered_at = ?
        WHERE id = ? AND status = 'pending'
    `).run(now(), id).changes > 0;
}

function dismissReminder(id) {
    return db.prepare(`
        UPDATE reminders
        SET status = 'dismissed'
        WHERE id = ? AND status = 'pending'
    `).run(id).changes > 0;
}

function deleteReminder(id) {
    return db.prepare(`
        DELETE FROM reminders WHERE id = ?
    `).run(id).changes > 0;
}

// -------------------- WORKFLOW ENGINE --------------------

function createWorkflow(goal, sessionId = null, plan = []) {
    if (typeof goal !== "string" || !goal.trim()) {
        throw new Error("A workflow goal is required.");
    }

    const timestamp = now();

    const result = db.prepare(`
        INSERT INTO workflow_runs (
            session_id, goal, plan_json, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?)
    `).run(
        sessionId,
        goal.trim(),
        serialize(plan) || "[]",
        timestamp,
        timestamp
    );

    return getWorkflow(Number(result.lastInsertRowid));
}

function getWorkflow(id) {
    const workflow = db.prepare(`
        SELECT * FROM workflow_runs WHERE id = ?
    `).get(id);

    if (!workflow) return null;

    return {
        ...workflow,
        plan: parseJson(workflow.plan_json, []),
        result: parseJson(workflow.result_json)
    };
}

function getWorkflows(status = "all", limit = 50) {
    const safeLimit = Math.max(1, Math.min(Number(limit) || 50, 200));

    const rows = status === "all"
        ? db.prepare(`
            SELECT * FROM workflow_runs
            ORDER BY id DESC LIMIT ?
        `).all(safeLimit)
        : db.prepare(`
            SELECT * FROM workflow_runs
            WHERE status = ?
            ORDER BY id DESC LIMIT ?
        `).all(status, safeLimit);

    return rows.map(row => ({
        ...row,
        plan: parseJson(row.plan_json, []),
        result: parseJson(row.result_json)
    }));
}

function updateWorkflow(id, updates = {}) {
    const allowedStatuses = [
        "queued",
        "running",
        "awaiting_approval",
        "completed",
        "failed",
        "cancelled"
    ];

    const workflow = getWorkflow(id);
    if (!workflow) return null;

    const status = updates.status ?? workflow.status;

    if (!allowedStatuses.includes(status)) {
        throw new Error("Invalid workflow status.");
    }

    const timestamp = now();
    const startedAt = updates.started_at ??
        (status === "running" && !workflow.started_at
            ? timestamp
            : workflow.started_at);

    const completedAt = updates.completed_at ??
        (["completed", "failed", "cancelled"].includes(status)
            ? timestamp
            : workflow.completed_at);

    db.prepare(`
        UPDATE workflow_runs
        SET status = ?,
            result_json = ?,
            error = ?,
            started_at = ?,
            completed_at = ?,
            updated_at = ?
        WHERE id = ?
    `).run(
        status,
        updates.result !== undefined
            ? serialize(updates.result)
            : workflow.result_json,
        updates.error !== undefined
            ? updates.error
            : workflow.error,
        startedAt,
        completedAt,
        timestamp,
        id
    );

    return getWorkflow(id);
}

// -------------------- WORKFLOW STEPS --------------------

function createWorkflowStep(workflowId, stepOrder, action, input = {}) {
    if (!getWorkflow(workflowId)) {
        throw new Error("Workflow not found.");
    }

    if (!Number.isInteger(stepOrder) || stepOrder < 1) {
        throw new Error("Step order must be a positive integer.");
    }

    if (typeof action !== "string" || !action.trim()) {
        throw new Error("Step action is required.");
    }

    const result = db.prepare(`
        INSERT INTO workflow_steps (
            workflow_id, step_order, action, input_json, created_at
        )
        VALUES (?, ?, ?, ?, ?)
    `).run(
        workflowId,
        stepOrder,
        action.trim(),
        serialize(input) || "{}",
        now()
    );

    return getWorkflowStep(Number(result.lastInsertRowid));
}

function getWorkflowStep(id) {
    const step = db.prepare(`
        SELECT * FROM workflow_steps WHERE id = ?
    `).get(id);

    if (!step) return null;

    return {
        ...step,
        input: parseJson(step.input_json, {}),
        result: parseJson(step.result_json)
    };
}

function getWorkflowSteps(workflowId) {
    return db.prepare(`
        SELECT * FROM workflow_steps
        WHERE workflow_id = ?
        ORDER BY step_order ASC
    `).all(workflowId).map(step => ({
        ...step,
        input: parseJson(step.input_json, {}),
        result: parseJson(step.result_json)
    }));
}

function updateWorkflowStep(id, updates = {}) {
    const allowedStatuses = [
        "queued",
        "running",
        "awaiting_approval",
        "completed",
        "failed",
        "skipped"
    ];

    const step = getWorkflowStep(id);
    if (!step) return null;

    const status = updates.status ?? step.status;

    if (!allowedStatuses.includes(status)) {
        throw new Error("Invalid workflow step status.");
    }

    const timestamp = now();
    const startedAt = updates.started_at ??
        (status === "running" && !step.started_at
            ? timestamp
            : step.started_at);

    const completedAt = updates.completed_at ??
        (["completed", "failed", "skipped"].includes(status)
            ? timestamp
            : step.completed_at);

    db.prepare(`
        UPDATE workflow_steps
        SET status = ?,
            result_json = ?,
            error = ?,
            started_at = ?,
            completed_at = ?
        WHERE id = ?
    `).run(
        status,
        updates.result !== undefined
            ? serialize(updates.result)
            : step.result_json,
        updates.error !== undefined
            ? updates.error
            : step.error,
        startedAt,
        completedAt,
        id
    );

    return getWorkflowStep(id);
}

// -------------------- ACTIVITY HISTORY --------------------

function logActivity({
    sessionId = null,
    workflowId = null,
    stepId = null,
    action,
    description,
    status = "completed",
    details = null
}) {
    if (!action || !description) {
        throw new Error("Activity action and description are required.");
    }

    const allowedStatuses = [
        "completed",
        "failed",
        "pending",
        "approval_required"
    ];

    if (!allowedStatuses.includes(status)) {
        throw new Error("Invalid activity status.");
    }

    const result = db.prepare(`
        INSERT INTO activity_logs (
            session_id, workflow_id, step_id,
            action, description, status, details_json, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        sessionId,
        workflowId,
        stepId,
        action,
        description,
        status,
        serialize(details),
        now()
    );

    return getActivity(Number(result.lastInsertRowid));
}

function getActivity(id) {
    const item = db.prepare(`
        SELECT * FROM activity_logs WHERE id = ?
    `).get(id);

    if (!item) return null;

    return {
        ...item,
        details: parseJson(item.details_json)
    };
}

function getActivityLogs(limit = 50, workflowId = null) {
    const safeLimit = Math.max(1, Math.min(Number(limit) || 50, 200));

    const rows = workflowId === null
        ? db.prepare(`
            SELECT * FROM activity_logs
            ORDER BY id DESC LIMIT ?
        `).all(safeLimit)
        : db.prepare(`
            SELECT * FROM activity_logs
            WHERE workflow_id = ?
            ORDER BY id DESC LIMIT ?
        `).all(workflowId, safeLimit);

    return rows.map(item => ({
        ...item,
        details: parseJson(item.details_json)
    }));
}

// -------------------- EXPORTS --------------------

module.exports = {
    saveMessage,
    getMessages,

    saveMemory,
    getMemories,
    getMemory,
    deleteMemory,

    createTask,
    getTask,
    getTasks,
    completeTask,
    deleteTask,

    createReminder,
    getReminders,
    getDueReminders,
    acknowledgeReminder,
    dismissReminder,
    deleteReminder,

    createWorkflow,
    getWorkflow,
    getWorkflows,
    updateWorkflow,

    createWorkflowStep,
    getWorkflowStep,
    getWorkflowSteps,
    updateWorkflowStep,

    logActivity,
    getActivity,
    getActivityLogs
};

console.log("JARVIS database initialized.");
