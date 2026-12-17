const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");

const db = new DatabaseSync(
    path.join(__dirname, "task-manager.db")
);

db.exec(`
    CREATE TABLE IF NOT EXISTS managed_tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        priority TEXT DEFAULT 'medium',
        due_date TEXT,
        status TEXT DEFAULT 'pending',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        completed_at TEXT
    )
`);

function createTask({ title, description = "", priority = "medium", due_date = null }) {
    if (typeof title !== "string" || !title.trim()) {
        throw new Error("Task title is required.");
    }

    if (!["low", "medium", "high"].includes(priority)) {
        throw new Error("Invalid priority.");
    }

    const result = db.prepare(`
        INSERT INTO managed_tasks
        (title, description, priority, due_date)
        VALUES (?, ?, ?, ?)
    `).run(title.trim(), description, priority, due_date);

    return getTask(Number(result.lastInsertRowid));
}

function getTasks(status = "all") {
    if (!["all", "pending", "completed"].includes(status)) {
        throw new Error("Invalid task status.");
    }

    if (status === "all") {
        return db.prepare(`
            SELECT * FROM managed_tasks
            ORDER BY created_at DESC
        `).all();
    }

    return db.prepare(`
        SELECT * FROM managed_tasks
        WHERE status = ?
        ORDER BY created_at DESC
    `).all(status);
}

function getTask(id) {
    return db.prepare(`
        SELECT * FROM managed_tasks WHERE id = ?
    `).get(Number(id));
}

function completeTask(id) {
    db.prepare(`
        UPDATE managed_tasks
        SET status = 'completed',
            completed_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `).run(Number(id));

    return getTask(id);
}

function deleteTask(id) {
    return db.prepare(`
        DELETE FROM managed_tasks WHERE id = ?
    `).run(Number(id)).changes > 0;
}

module.exports = {
    createTask,
    getTasks,
    getTask,
    completeTask,
    deleteTask
};