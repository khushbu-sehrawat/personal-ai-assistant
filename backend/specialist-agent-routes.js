
const express = require("express");

const {
    coordinateAgentRequest,
    getAvailableSpecialists
} = require("./specialist-agent-engine");

const router = express.Router();

function validateSessionId(sessionId) {
    return (
        typeof sessionId === "string" &&
        sessionId.trim().length > 0 &&
        sessionId.length <= 150
    );
}

// Get all available specialist agents
router.get("/agent/specialists", (req, res) => {
    try {
        return res.json({
            success: true,
            specialists: getAvailableSpecialists()
        });
    } catch (error) {
        console.error("Specialist listing error:", error);

        return res.status(500).json({
            success: false,
            error: "Unable to load specialist agents."
        });
    }
});

// Send a request to the specialist agent coordinator
router.post("/agent/specialist", async (req, res) => {
    try {
        const {
            message,
            sessionId,
            agent
        } = req.body || {};

        if (
            typeof message !== "string" ||
            !message.trim() ||
            message.length > 15000
        ) {
            return res.status(400).json({
                success: false,
                error: "A valid message is required."
            });
        }

        if (!validateSessionId(sessionId)) {
            return res.status(400).json({
                success: false,
                error: "A valid session ID is required."
            });
        }

        if (
            agent !== undefined &&
            (
                typeof agent !== "string" ||
                !["research", "coding", "planning", "productivity"].includes(agent)
            )
        ) {
            return res.status(400).json({
                success: false,
                error: "Invalid specialist agent."
            });
        }

        const result = await coordinateAgentRequest({
            message: message.trim(),
            sessionId: sessionId.trim(),
            preferredAgent: agent
        });

        if (!result.handled) {
            return res.status(200).json({
                success: true,
                handled: false,
                message: "No specialist agent was selected."
            });
        }

        return res.json({
            success: true,
            handled: true,
            agent: result.agent,
            agentName: result.agentName,
            reply: result.reply,
            provider: result.provider,
            model: result.model,
            fallbackUsed: result.fallbackUsed,
            memoryUsed: result.memoryUsed,
            researchUsed: result.researchUsed,
            routing: result.routing
        });

    } catch (error) {
        console.error("Specialist agent error:", error);

        return res.status(500).json({
            success: false,
            error: "The specialist agent could not process this request."
        });
    }
});

module.exports = router;
