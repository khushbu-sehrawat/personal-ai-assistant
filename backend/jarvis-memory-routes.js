
"use strict";

const express = require("express");
const router = express.Router();

const memory = require("./jarvis-memory");

function respond(res, callback) {
    try {
        return res.json({
            success: true,
            ...callback()
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            error: error.message
        });
    }
}

// Shared context for all JARVIS agents.
router.get("/context", (req, res) => {
    respond(res, () => ({
        context: memory.getContext({
            query: req.query.query,
            limit: req.query.limit
        })
    }));
});

// Memory statistics.
router.get("/stats", (req, res) => {
    respond(res, () => ({
        stats: memory.getMemoryStats()
    }));
});

// Search memories.
router.get("/", (req, res) => {
    respond(res, () => ({
        memories: memory.searchMemories({
            query: req.query.query,
            category: req.query.category,
            limit: req.query.limit,
            pinned: req.query.pinned === "true"
        })
    }));
});

// Create memory.
router.post("/", (req, res) => {
    respond(res, () => ({
        memory: memory.saveMemory(req.body)
    }));
});

// Memory history.
router.get("/history", (req, res) => {
    respond(res, () => ({
        history: memory.getMemoryHistory(req.query.limit)
    }));
});

// Retrieve one memory.
router.get("/:id", (req, res) => {
    respond(res, () => {
        const result = memory.getMemory(req.params.id);

        if (!result) {
            throw new Error("Memory not found.");
        }

        return { memory: result };
    });
});

// Update memory.
router.patch("/:id", (req, res) => {
    respond(res, () => ({
        memory: memory.updateMemory(
            req.params.id,
            req.body
        )
    }));
});

// Delete memory.
router.delete("/:id", (req, res) => {
    respond(res, () => {
        const deleted = memory.deleteMemory(req.params.id);

        if (!deleted) {
            throw new Error("Memory not found.");
        }

        return { deleted: true };
    });
});

module.exports = router;
