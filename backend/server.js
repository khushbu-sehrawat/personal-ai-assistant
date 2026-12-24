
require("dotenv").config();

const express = require("express");
const path = require("node:path");

const {
    saveMessage,
    getMessages,
    getMemories,
    deleteMemory,
    getWorkflows
} = require("./database");

const { processIntelligence } =
    require("./intelligence-coordinator");

const {
    coordinateAgentRequest
} = require("./specialist-agent-engine");

const {
    reviewMemoryQueue,
    approveMemory,
    rejectMemory
} = require("./ai/memory-pipeline");

const taskManagerRoutes = require("./task-routes");
const { handleTaskChat } = require("./task-chat-engine");

const {
    planWorkflow,
    executePlannedWorkflow
} = require("./workflow-service");

const researchRouter = require("./research-routes");
const agentRouter = require("./agent-routes");
const specialistAgentRouter = require("./specialist-agent-routes");

const knowledgeBootstrap = require("./knowledge-bootstrap");
const knowledgeService = require("./knowledge-service");
const approvalBootstrap = require("./approval-bootstrap");

const app = express();
const PORT = process.env.PORT || 3000;
const frontendPath = path.join(__dirname, "../frontend");

app.use(express.json({ limit: "20kb" }));
app.use("/api/windows", require("./jarvis-windows-routes"));
app.use("/api/memory", require("./jarvis-memory-routes"));

app.use("/api", researchRouter);
app.use("/api", agentRouter);
app.use("/api", specialistAgentRouter);
app.use("/api/task-manager", taskManagerRoutes);
app.use(express.static(frontendPath));

app.get("/task-manager.html", (req, res) => {
    res.sendFile(path.join(frontendPath, "task-manager.html"));
});

// STATUS
app.get("/api/status", (req, res) => {
    let knowledgeStatus = {};

    try {
        knowledgeStatus = knowledgeService.getKnowledgeServiceStatus();
    } catch (error) {
        knowledgeStatus = { error: error.message };
    }

    res.json({
        assistant: "JARVIS",
        status: "online",
        version: "2.0.0",
        aiProvider: process.env.AI_PROVIDER || "mock",
        intelligenceCoordinator: "enabled",
        memorySystem: "enabled",
        memoryApproval: "enabled",
        taskEngine: "enabled",
        taskManager: "enabled",
        workflowEngine: "enabled",
        researchEngine: "enabled",
        agentEngine: "enabled",
        specialistAgentEngine: "enabled",
        automaticSpecialistRouting: "enabled",
        knowledgeEngine: knowledgeStatus,
        approvalEngine: approvalBootstrap.getBootstrapStatus()
    });
});

// CENTRAL CHAT ENDPOINT
app.post("/api/chat", async (req, res) => {
    try {
        const { message, sessionId = "default" } = req.body;

        if (typeof message !== "string" || !message.trim()) {
            return res.status(400).json({
                success: false,
                error: "A valid message is required."
            });
        }

        if (
            typeof sessionId !== "string" ||
            !sessionId.trim() ||
            sessionId.length > 150
        ) {
            return res.status(400).json({
                success: false,
                error: "A valid session ID is required."
            });
        }

        const cleanMessage = message.trim();

        // Save the user's message once.
        saveMessage(sessionId, "user", cleanMessage);

        // PRIORITY 1: Existing task command system.
        const taskResponse = handleTaskChat(cleanMessage);

        if (taskResponse) {
            saveMessage(sessionId, "assistant", taskResponse);

            return res.json({
                success: true,
                reply: taskResponse,
                type: "task",
                agent: null
            });
        }

        // PRIORITY 2: Automatic specialist agent routing.
        const specialistResult = await coordinateAgentRequest({
            message: cleanMessage,
            sessionId
        });

        if (
            specialistResult &&
            specialistResult.handled === true
        ) {
            const reply = specialistResult.reply;

            if (typeof reply !== "string" || !reply.trim()) {
                throw new Error(
                    "The specialist agent returned an empty response."
                );
            }

            // Save specialist response in the same conversation history.
            saveMessage(sessionId, "assistant", reply);

            return res.json({
                success: true,
                reply,
                type: "specialist_agent",
                agent: specialistResult.agent || null,
                agentName: specialistResult.agentName || null,
                routing: specialistResult.routing || "automatic",
                provider: specialistResult.provider || null,
                model: specialistResult.model || null,
                fallbackUsed: Boolean(specialistResult.fallbackUsed),
                memoryUsed: Boolean(specialistResult.memoryUsed),
                researchUsed: Boolean(specialistResult.researchUsed)
            });
        }

        // PRIORITY 3: Existing intelligence coordinator.
        const result = await processIntelligence({
            message: cleanMessage,
            sessionId
        });

        const reply = result.reply;

        if (typeof reply !== "string" || !reply.trim()) {
            throw new Error(
                "The intelligence coordinator returned an empty response."
            );
        }

        saveMessage(sessionId, "assistant", reply);

        return res.json({
            success: true,
            reply,
            type: result.responseType,
            intent: result.intent,
            provider: result.aiResult?.provider || null,
            memoryAction: result.memoryAction || null,
            requiresConfirmation: result.requiresConfirmation || false,
            memoryData: result.memoryData || null,
            memorySuggestions: result.memorySuggestions || [],
            contextStats: result.contextStats || null,
            capabilities: result.capabilities || [],
            agent: null
        });

    } catch (error) {
        console.error("JARVIS intelligence error:", error);

        return res.status(500).json({
            success: false,
            error: error.message || "JARVIS could not process the message."
        });
    }
});

// CHAT HISTORY
app.get("/api/history/:sessionId", (req, res) => {
    try {
        res.json({
            success: true,
            messages: getMessages(req.params.sessionId)
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// DATABASE MEMORY ENDPOINTS
app.get("/api/memories", (req, res) => {
    try {
        res.json({
            success: true,
            memories: getMemories()
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

app.delete("/api/memories/:key", (req, res) => {
    try {
        const deleted = deleteMemory(req.params.key);

        res.json({
            success: deleted,
            message: deleted ? "Memory deleted." : "Memory not found."
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// MEMORY APPROVAL API
app.get("/api/memory/pending", (req, res) => {
    try {
        const sessionId = req.query.sessionId || "default";

        if (
            typeof sessionId !== "string" ||
            !sessionId.trim() ||
            sessionId.length > 150
        ) {
            return res.status(400).json({
                success: false,
                error: "A valid session ID is required."
            });
        }

        const suggestions = reviewMemoryQueue(sessionId);

        res.json({
            success: true,
            count: suggestions.length,
            suggestions
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// APPROVE MEMORY
app.post("/api/memory/approve/:id", (req, res) => {
    try {
        const sessionId = req.body.sessionId || "default";

        if (
            typeof sessionId !== "string" ||
            !sessionId.trim() ||
            sessionId.length > 150
        ) {
            return res.status(400).json({
                success: false,
                error: "A valid session ID is required."
            });
        }

        const result = approveMemory(
            req.params.id,
            sessionId
        );

        if (!result.success) {
            return res.status(404).json(result);
        }

        res.json(result);
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// REJECT MEMORY
app.post("/api/memory/reject/:id", (req, res) => {
    try {
        const sessionId = req.body.sessionId || "default";

        if (
            typeof sessionId !== "string" ||
            !sessionId.trim() ||
            sessionId.length > 150
        ) {
            return res.status(400).json({
                success: false,
                error: "A valid session ID is required."
            });
        }

        const result = rejectMemory(
            req.params.id,
            sessionId
        );

        if (!result.success) {
            return res.status(404).json(result);
        }

        res.json(result);
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// TASKS
const tasks = require("./task-engine");

app.get("/api/tasks", (req, res) => {
    try {
        res.json({
            success: true,
            tasks: tasks.listTasks(req.query.status || "all")
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

app.post("/api/tasks", (req, res) => {
    try {
        const task = tasks.createTask(
            req.body.title,
            req.body.description || ""
        );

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

app.patch("/api/tasks/:id/complete", (req, res) => {
    try {
        const task = tasks.finishTask(req.params.id);

        if (!task) {
            return res.status(404).json({
                success: false,
                error: "Task not found."
            });
        }

        res.json({ success: true, task });
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

app.delete("/api/tasks/:id", (req, res) => {
    try {
        const deleted = tasks.removeTask(req.params.id);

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

// REMINDERS
app.get("/api/reminders", (req, res) => {
    try {
        res.json({
            success: true,
            reminders: tasks.listReminders(req.query.status || "all")
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

app.post("/api/reminders", (req, res) => {
    try {
        const reminder = tasks.createReminder(
            req.body.title,
            req.body.dueAt
        );

        res.status(201).json({
            success: true,
            reminder
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

app.patch("/api/reminders/:id/acknowledge", (req, res) => {
    try {
        const reminder = tasks.acknowledgeReminder(req.params.id);

        if (!reminder) {
            return res.status(404).json({
                success: false,
                error: "Reminder not found."
            });
        }

        res.json({ success: true, reminder });
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

app.patch("/api/reminders/:id/dismiss", (req, res) => {
    try {
        const reminder = tasks.dismissReminder(req.params.id);

        if (!reminder) {
            return res.status(404).json({
                success: false,
                error: "Reminder not found."
            });
        }

        res.json({ success: true, reminder });
    } catch (error) {
        res.status(400).json({
            success: false,
            error: error.message
        });
    }
});

app.delete("/api/reminders/:id", (req, res) => {
    try {
        const deleted = tasks.removeReminder(req.params.id);

        if (!deleted) {
            return res.status(404).json({
                success: false,
                error: "Reminder not found."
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

// WORKFLOWS
app.post("/api/workflows/plan", async (req, res) => {
    try {
        const { goal } = req.body;

        if (typeof goal !== "string" || !goal.trim()) {
            return res.status(400).json({
                success: false,
                error: "A workflow goal is required."
            });
        }

        const plan = await planWorkflow(goal.trim());

        res.json({ success: true, plan });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

app.post("/api/workflows/execute", async (req, res) => {
    try {
        const { plan, sessionId = "default" } = req.body;

        if (!plan) {
            return res.status(400).json({
                success: false,
                error: "A workflow plan is required."
            });
        }

        const result = await executePlannedWorkflow(plan, sessionId);

        res.json({ success: true, result });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

app.get("/api/workflows", (req, res) => {
    try {
        res.json({
            success: true,
            workflows: getWorkflows()
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// KNOWLEDGE STATUS
app.get("/api/knowledge/status", (req, res) => {
    try {
        res.json({
            success: true,
            status: knowledgeService.getKnowledgeServiceStatus()
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// APPROVAL SYSTEM
approvalBootstrap.initializeApprovalSystem(app);

// SERVER START
const server = app.listen(PORT, async () => {
    console.log(`JARVIS server running on port ${PORT}`);

    try {
        await knowledgeBootstrap.initializeKnowledge(app);
        console.log("JARVIS knowledge system initialized.");
    } catch (error) {
        console.error("Knowledge initialization error:", error.message);
    }
});

// GRACEFUL SHUTDOWN
let shuttingDown = false;

async function shutdown(signal) {
    if (shuttingDown) return;

    shuttingDown = true;
    console.log(`${signal} received. Shutting down JARVIS...`);

    try {
        await knowledgeBootstrap.shutdownKnowledge();
    } catch (error) {
        console.error("Knowledge shutdown error:", error.message);
    }

    server.close(() => {
        console.log("JARVIS server stopped.");
        process.exit(0);
    });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

module.exports = { app, server };

app.get('/dashboard.html', (req, res) => res.sendFile(path.join(frontendPath, 'dashboard.html')));
