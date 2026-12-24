
"use strict";

const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");
const crypto = require("node:crypto");

const db = new DatabaseSync(
    path.join(__dirname, "jarvis-memory.db")
);

db.exec(`
    CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        tags TEXT NOT NULL DEFAULT '[]',
        source TEXT NOT NULL DEFAULT 'user',
        importance INTEGER NOT NULL DEFAULT 3,
        pinned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_accessed TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_memory_category
    ON memories(category);

    CREATE INDEX IF NOT EXISTS idx_memory_importance
    ON memories(importance DESC);

    CREATE TABLE IF NOT EXISTS memory_events (
        id TEXT PRIMARY KEY,
        memory_id TEXT,
        event TEXT NOT NULL,
        details TEXT,
        created_at TEXT NOT NULL
    );
`);

function now() {
    return new Date().toISOString();
}

function parseMemory(row) {
    if (!row) return null;

    return {
        ...row,
        tags: JSON.parse(row.tags || "[]"),
        pinned: Boolean(row.pinned)
    };
}

function logEvent(memoryId, event, details = {}) {
    db.prepare(`
        INSERT INTO memory_events
        (id, memory_id, event, details, created_at)
        VALUES (?, ?, ?, ?, ?)
    `).run(
        crypto.randomUUID(),
        memoryId,
        event,
        JSON.stringify(details),
        now()
    );
}

function saveMemory(input = {}) {
    const title = String(input.title || "").trim();
    const content = String(input.content || "").trim();

    if (!title || !content) {
        throw new Error("Memory title and content are required.");
    }

    const importance = Math.max(
        1,
        Math.min(5, Number(input.importance) || 3)
    );

    const category = String(input.category || "general").trim();
    const source = String(input.source || "user").trim();

    const tags = Array.isArray(input.tags)
        ? [...new Set(input.tags.map(String))]
        : [];

    const timestamp = now();
    const id = crypto.randomUUID();

    db.prepare(`
        INSERT INTO memories (
            id, title, content, category, tags,
            source, importance, pinned,
            created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        id,
        title,
        content,
        category,
        JSON.stringify(tags),
        source,
        importance,
        input.pinned ? 1 : 0,
        timestamp,
        timestamp
    );

    logEvent(id, "created", { category, importance });

    return getMemory(id);
}

function getMemory(id) {
    const row = db.prepare(`
        SELECT * FROM memories WHERE id = ?
    `).get(id);

    if (row) {
        db.prepare(`
            UPDATE memories SET last_accessed = ? WHERE id = ?
        `).run(now(), id);
    }

    return parseMemory(row);
}

function searchMemories(options = {}) {
    const query = String(options.query || "").trim();
    const category = String(options.category || "").trim();
    const limit = Math.max(
        1,
        Math.min(100, Number(options.limit) || 30)
    );

    let sql = "SELECT * FROM memories WHERE 1=1";
    const params = [];

    if (query) {
        sql += `
            AND (
                title LIKE ?
                OR content LIKE ?
                OR tags LIKE ?
            )
        `;

        const term = `%${query}%`;
        params.push(term, term, term);
    }

    if (category) {
        sql += " AND category = ?";
        params.push(category);
    }

    if (options.pinned === true) {
        sql += " AND pinned = 1";
    }

    sql += `
        ORDER BY pinned DESC, importance DESC, updated_at DESC
        LIMIT ?
    `;

    params.push(limit);

    return db.prepare(sql)
        .all(...params)
        .map(parseMemory);
}

function updateMemory(id, changes = {}) {
    const existing = db.prepare(`
        SELECT * FROM memories WHERE id = ?
    `).get(id);

    if (!existing) {
        throw new Error("Memory not found.");
    }

    const title = changes.title !== undefined
        ? String(changes.title).trim()
        : existing.title;

    const content = changes.content !== undefined
        ? String(changes.content).trim()
        : existing.content;

    if (!title || !content) {
        throw new Error("Title and content cannot be empty.");
    }

    const category = changes.category !== undefined
        ? String(changes.category).trim()
        : existing.category;

    const tags = changes.tags !== undefined
        ? JSON.stringify(Array.isArray(changes.tags) ? changes.tags : [])
        : existing.tags;

    const importance = changes.importance !== undefined
        ? Math.max(1, Math.min(5, Number(changes.importance) || 3))
        : existing.importance;

    const pinned = changes.pinned !== undefined
        ? (changes.pinned ? 1 : 0)
        : existing.pinned;

    db.prepare(`
        UPDATE memories
        SET title = ?,
            content = ?,
            category = ?,
            tags = ?,
            importance = ?,
            pinned = ?,
            updated_at = ?
        WHERE id = ?
    `).run(
        title,
        content,
        category,
        tags,
        importance,
        pinned,
        now(),
        id
    );

    logEvent(id, "updated", changes);

    return getMemory(id);
}

function deleteMemory(id) {
    const existing = db.prepare(`
        SELECT id FROM memories WHERE id = ?
    `).get(id);

    if (!existing) return false;

    logEvent(id, "deleted");

    db.prepare("DELETE FROM memories WHERE id = ?").run(id);

    return true;
}

function getContext(options = {}) {
    const limit = Math.max(
        1,
        Math.min(50, Number(options.limit) || 15)
    );

    const memories = searchMemories({
        query: options.query || "",
        limit
    });

    return {
        generatedAt: now(),
        count: memories.length,
        memories: memories.map(memory => ({
            id: memory.id,
            title: memory.title,
            content: memory.content,
            category: memory.category,
            tags: memory.tags,
            importance: memory.importance,
            pinned: memory.pinned
        }))
    };
}

function getMemoryStats() {
    const total = db.prepare(`
        SELECT COUNT(*) AS count FROM memories
    `).get().count;

    const pinned = db.prepare(`
        SELECT COUNT(*) AS count FROM memories WHERE pinned = 1
    `).get().count;

    const categories = db.prepare(`
        SELECT category, COUNT(*) AS count
        FROM memories
        GROUP BY category
        ORDER BY count DESC
    `).all();

    return {
        total,
        pinned,
        categories
    };
}

function getMemoryHistory(limit = 30) {
    return db.prepare(`
        SELECT * FROM memory_events
        ORDER BY created_at DESC
        LIMIT ?
    `).all(Math.max(1, Math.min(100, Number(limit) || 30)))
    .map(row => ({
        ...row,
        details: JSON.parse(row.details || "{}")
    }));
}

module.exports = {
    saveMemory,
    getMemory,
    searchMemories,
    updateMemory,
    deleteMemory,
    getContext,
    getMemoryStats,
    getMemoryHistory
};
