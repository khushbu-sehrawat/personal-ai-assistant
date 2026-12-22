
"use strict";

/*
 * JARVIS TASK METADATA STORE
 * Feature 2 of 7
 *
 * Persistent metadata for existing tasks.
 * Uses a separate JSON file and does not modify task-manager.db.
 */

const fs = require("node:fs");
const path = require("node:path");

const DATA_DIRECTORY = path.join(__dirname, "data");
const DATA_FILE = path.join(
    DATA_DIRECTORY,
    "task-metadata.json"
);

function ensureStorage() {
    if (!fs.existsSync(DATA_DIRECTORY)) {
        fs.mkdirSync(DATA_DIRECTORY, { recursive: true });
    }

    if (!fs.existsSync(DATA_FILE)) {
        fs.writeFileSync(
            DATA_FILE,
            JSON.stringify({ tasks: {} }, null, 2),
            "utf8"
        );
    }
}

function readStorage() {
    ensureStorage();

    try {
        const content = fs.readFileSync(DATA_FILE, "utf8");
        const parsed = JSON.parse(content);

        if (
            !parsed ||
            typeof parsed !== "object" ||
            !parsed.tasks ||
            typeof parsed.tasks !== "object" ||
            Array.isArray(parsed.tasks)
        ) {
            throw new Error("Invalid task metadata database.");
        }

        return parsed;

    } catch (error) {
        throw new Error(
            `Could not read task metadata: ${error.message}`
        );
    }
}

function writeStorage(data) {
    ensureStorage();

    const temporaryFile = `${DATA_FILE}.tmp`;

    fs.writeFileSync(
        temporaryFile,
        JSON.stringify(data, null, 2),
        "utf8"
    );

    fs.renameSync(temporaryFile, DATA_FILE);
}

function validateTaskId(taskId) {
    if (
        taskId === undefined ||
        taskId === null ||
        !String(taskId).trim()
    ) {
        throw new Error("A valid task ID is required.");
    }

    const id = String(taskId).trim();

    if (id.length > 150) {
        throw new Error("Task ID is too long.");
    }

    return id;
}

function cleanText(value, field, maxLength = 200) {
    if (value === undefined || value === null) {
        return "";
    }

    if (typeof value !== "string") {
        throw new Error(`${field} must be text.`);
    }

    const result = value.trim();

    if (result.length > maxLength) {
        throw new Error(`${field} is too long.`);
    }

    return result;
}

function validatePriority(priority) {
    const value = String(priority || "medium").toLowerCase();

    const allowed = [
        "low",
        "medium",
        "high",
        "critical"
    ];

    if (!allowed.includes(value)) {
        throw new Error(
            "Priority must be low, medium, high or critical."
        );
    }

    return value;
}

function validateDeadline(value) {
    if (value === null || value === "") {
        return null;
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new Error("Please provide a valid deadline.");
    }

    return date.toISOString();
}

function validateProgress(value) {
    if (value === undefined) return 0;

    const progress = Number(value);

    if (
        !Number.isFinite(progress) ||
        progress < 0 ||
        progress > 100
    ) {
        throw new Error(
            "Progress must be a number between 0 and 100."
        );
    }

    return Math.round(progress);
}

function validateTags(tags) {
    if (tags === undefined) return [];

    if (!Array.isArray(tags)) {
        throw new Error("Tags must be an array.");
    }

    return [
        ...new Set(
            tags.map(tag => {
                if (typeof tag !== "string") {
                    throw new Error("Every tag must be text.");
                }

                return tag.trim().slice(0, 40);
            }).filter(Boolean)
        )
    ].slice(0, 20);
}

function validateDependencies(dependencies, taskId) {
    if (dependencies === undefined) return [];

    if (!Array.isArray(dependencies)) {
        throw new Error("Dependencies must be an array.");
    }

    const result = [
        ...new Set(
            dependencies.map(id => validateTaskId(id))
        )
    ];

    if (result.includes(taskId)) {
        throw new Error(
            "A task cannot depend on itself."
        );
    }

    if (result.length > 50) {
        throw new Error(
            "A task cannot have more than 50 dependencies."
        );
    }

    return result;
}

function normalizeMetadata(input, taskId, existing = {}) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new Error("Task metadata must be an object.");
    }

    const allowedFields = [
        "priority",
        "deadline",
        "category",
        "tags",
        "progress",
        "dependencies",
        "notes"
    ];

    for (const field of Object.keys(input)) {
        if (!allowedFields.includes(field)) {
            throw new Error(
                `Unsupported metadata field: ${field}`
            );
        }
    }

    const metadata = {
        priority: existing.priority || "medium",
        deadline: existing.deadline || null,
        category: existing.category || "general",
        tags: existing.tags || [],
        progress: existing.progress ?? 0,
        dependencies: existing.dependencies || [],
        notes: existing.notes || ""
    };

    if ("priority" in input) {
        metadata.priority = validatePriority(input.priority);
    }

    if ("deadline" in input) {
        metadata.deadline = validateDeadline(input.deadline);
    }

    if ("category" in input) {
        metadata.category = cleanText(
            input.category,
            "Category",
            80
        ) || "general";
    }

    if ("tags" in input) {
        metadata.tags = validateTags(input.tags);
    }

    if ("progress" in input) {
        metadata.progress = validateProgress(input.progress);
    }

    if ("dependencies" in input) {
        metadata.dependencies = validateDependencies(
            input.dependencies,
            taskId
        );
    }

    if ("notes" in input) {
        metadata.notes = cleanText(
            input.notes,
            "Notes",
            3000
        );
    }

    return metadata;
}

// Create or update metadata for a task.
function saveTaskMetadata(taskId, input) {
    const id = validateTaskId(taskId);
    const storage = readStorage();

    const existing = storage.tasks[id] || {};

    const metadata = normalizeMetadata(
        input,
        id,
        existing
    );

    const now = new Date().toISOString();

    storage.tasks[id] = {
        taskId: id,
        ...metadata,
        createdAt: existing.createdAt || now,
        updatedAt: now
    };

    writeStorage(storage);

    return {
        success: true,
        metadata: storage.tasks[id]
    };
}

// Retrieve metadata for one task.
function getTaskMetadata(taskId) {
    const id = validateTaskId(taskId);
    const storage = readStorage();

    return storage.tasks[id] || null;
}

// Retrieve metadata for every task.
function getAllTaskMetadata() {
    const storage = readStorage();

    return Object.values(storage.tasks);
}

// Remove metadata for a task.
function deleteTaskMetadata(taskId) {
    const id = validateTaskId(taskId);
    const storage = readStorage();

    if (!storage.tasks[id]) {
        return {
            success: false,
            message: "No metadata found for this task."
        };
    }

    delete storage.tasks[id];

    writeStorage(storage);

    return {
        success: true,
        message: "Task metadata deleted."
    };
}

// Find tasks by category.
function getTasksByCategory(category) {
    const cleanCategory = cleanText(
        category,
        "Category",
        80
    ).toLowerCase();

    return getAllTaskMetadata().filter(task =>
        task.category.toLowerCase() === cleanCategory
    );
}

// Find tasks by priority.
function getTasksByPriority(priority) {
    const cleanPriority = validatePriority(priority);

    return getAllTaskMetadata().filter(task =>
        task.priority === cleanPriority
    );
}

// Get tasks with upcoming deadlines.
function getUpcomingDeadlines(days = 7) {
    const safeDays = Number(days);

    if (
        !Number.isFinite(safeDays) ||
        safeDays < 1 ||
        safeDays > 365
    ) {
        throw new Error(
            "Days must be between 1 and 365."
        );
    }

    const now = Date.now();
    const end = now + safeDays * 86400000;

    return getAllTaskMetadata()
        .filter(task => {
            if (!task.deadline) return false;

            const deadline = new Date(task.deadline).getTime();

            return deadline >= now && deadline <= end;
        })
        .sort((a, b) =>
            new Date(a.deadline) - new Date(b.deadline)
        );
}

module.exports = {
    saveTaskMetadata,
    getTaskMetadata,
    getAllTaskMetadata,
    deleteTaskMetadata,
    getTasksByCategory,
    getTasksByPriority,
    getUpcomingDeadlines
};
