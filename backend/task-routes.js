const express = require("express");
const router = express.Router();
const taskManager = require("./task-manager");

router.get("/", (req, res) => {
    try {
        const status = req.query.status || "all";
        res.json({
            success: true,
            tasks: taskManager.getTasks(status)
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

router.post("/", (req, res) => {
    try {
        const task = taskManager.createTask(req.body);

        res.status(201).json({
            success: true,
            task
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

router.patch("/:id/complete", (req, res) => {
    try {
        const task = taskManager.completeTask(req.params.id);

        if (!task) {
            return res.status(404).json({
                success: false,
                error: "Task not found."
            });
        }

        res.json({
            success: true,
            task
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

router.delete("/:id", (req, res) => {
    try {
        const deleted = taskManager.deleteTask(req.params.id);

        if (!deleted) {
            return res.status(404).json({
                success: false,
                error: "Task not found."
            });
        }

        res.json({ success: true });
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

module.exports = router;