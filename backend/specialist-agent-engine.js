
const { buildAssistantContext, formatContextForPrompt } =
    require("./context-engine");

const { generateResponse } = require("./ai/ai-engine");
const tasks = require("./task-engine");

const AGENTS = {
    research: {
        name: "Research Agent",
        description: "Investigates topics, evaluates information and creates structured reports.",
        instructions: `
You are JARVIS Research Agent.

Your responsibilities:
- Investigate the user's topic carefully.
- Explain important concepts and relationships.
- Organize findings into clear sections.
- Identify uncertainty and missing evidence.
- Separate established information from assumptions.
- Produce useful summaries and conclusions.

IMPORTANT:
- Do not claim to have performed a live web search.
- You may use relevant saved research supplied in context.
- Clearly disclose when information needs external verification.
- Never invent citations, sources, statistics or quotations.
`
    },

    coding: {
        name: "Coding Agent",
        description: "Helps write, understand, review and debug software.",
        instructions: `
You are JARVIS Coding Agent.

Your responsibilities:
- Generate clean, maintainable code.
- Explain existing code.
- Identify bugs and propose fixes.
- Review architecture and suggest improvements.
- Consider security, validation and error handling.
- Respect the user's existing technology stack.

IMPORTANT:
- Never claim code was executed or tested unless it actually was.
- Do not invent project files or dependencies.
- When modifying existing files, preserve existing functionality.
- Prefer complete replacement files when the user requests file changes.
- Explain any assumptions about missing project details.
`
    },

    planning: {
        name: "Planning Agent",
        description: "Converts goals into structured, actionable plans.",
        instructions: `
You are JARVIS Planning Agent.

Your responsibilities:
- Understand the user's desired outcome.
- Break complex goals into manageable steps.
- Identify dependencies and priorities.
- Highlight risks and missing information.
- Suggest realistic milestones.
- Produce clear action plans.

IMPORTANT:
- Creating a plan does not mean executing it.
- Never claim tasks have been completed.
- Ask for clarification when a critical requirement is missing.
- Keep plans practical and measurable.
`
    },

    productivity: {
        name: "Productivity Agent",
        description: "Helps organize tasks, reminders, priorities and schedules.",
        instructions: `
You are JARVIS Productivity Agent.

Your responsibilities:
- Help prioritize tasks.
- Identify urgent and important work.
- Suggest realistic daily schedules.
- Identify overloaded task lists.
- Recommend useful next actions.
- Help the user improve task organization.

IMPORTANT:
- Treat supplied task and reminder data as the source of truth.
- Never claim a task or reminder was created, completed or changed unless an actual operation succeeded.
- Do not invent deadlines or task statuses.
- Ask before consequential changes.
`
    }
};

function detectAgent(message) {
    const text = message.toLowerCase();

    const patterns = [
        {
            agent: "coding",
            terms: [
                "write code", "generate code", "debug",
                "fix this code", "programming", "code review",
                "explain this code", "build an application",
                "javascript", "python", "node.js"
            ]
        },
        {
            agent: "research",
            terms: [
                "research", "investigate", "analyze this topic",
                "prepare a report", "compare technologies",
                "study this topic", "explain in detail",
                "find information about"
            ]
        },
        {
            agent: "planning",
            terms: [
                "make a plan", "create a plan", "plan my",
                "break this down", "roadmap", "milestones",
                "steps to achieve", "organize this project"
            ]
        },
        {
            agent: "productivity",
            terms: [
                "prioritize my tasks", "organize my tasks",
                "daily schedule", "plan my day",
                "what should i do next", "manage my workload",
                "productivity", "task priorities"
            ]
        }
    ];

    for (const group of patterns) {
        if (group.terms.some(term => text.includes(term))) {
            return group.agent;
        }
    }

    return null;
}

function getProductivityContext() {
    try {
        const taskList = tasks.listTasks("all");
        const reminderList = tasks.listReminders("pending");

        return {
            tasks: taskList,
            reminders: reminderList
        };
    } catch (error) {
        return {
            error: "Productivity information could not be loaded."
        };
    }
}

async function runSpecialistAgent({
    agent,
    message,
    sessionId = "default"
}) {
    if (!AGENTS[agent]) {
        throw new Error("Unknown specialist agent.");
    }

    if (typeof message !== "string" || !message.trim()) {
        throw new Error("A valid message is required.");
    }

    if (
        typeof sessionId !== "string" ||
        !sessionId.trim() ||
        sessionId.length > 150
    ) {
        throw new Error("A valid session ID is required.");
    }

    const cleanMessage = message.trim();

    const assistantContext = await buildAssistantContext(
        cleanMessage,
        sessionId.trim()
    );

    const formattedContext = formatContextForPrompt(
        assistantContext
    );

    const specialistContext = {
        ...assistantContext,
        formattedContext: [
            formattedContext,
            `SPECIALIST ROLE:\n${AGENTS[agent].instructions}`,
            agent === "productivity"
                ? `CURRENT PRODUCTIVITY DATA:\n${JSON.stringify(getProductivityContext(), null, 2)}`
                : ""
        ].filter(Boolean).join("\n\n")
    };

    const result = await generateResponse(
        cleanMessage,
        specialistContext
    );

    if (!result || typeof result.reply !== "string" || !result.reply.trim()) {
        throw new Error("The specialist agent returned an empty response.");
    }

    return {
        success: true,
        agent,
        agentName: AGENTS[agent].name,
        reply: result.reply,
        provider: result.provider || null,
        model: result.model || null,
        fallbackUsed: Boolean(result.fallbackUsed),
        memoryUsed: Boolean(result.memoryUsed),
        researchUsed: Boolean(result.researchUsed)
    };
}

async function coordinateAgentRequest({
    message,
    sessionId = "default",
    preferredAgent
}) {
    const selectedAgent =
        preferredAgent && AGENTS[preferredAgent]
            ? preferredAgent
            : detectAgent(message);

    if (!selectedAgent) {
        return {
            success: false,
            handled: false,
            message: "No specialist agent was selected."
        };
    }

    const result = await runSpecialistAgent({
        agent: selectedAgent,
        message,
        sessionId
    });

    return {
        ...result,
        handled: true,
        routing: preferredAgent ? "user_selected" : "automatic"
    };
}

function getAvailableSpecialists() {
    return Object.entries(AGENTS).map(([id, agent]) => ({
        id,
        name: agent.name,
        description: agent.description
    }));
}

module.exports = {
    runSpecialistAgent,
    coordinateAgentRequest,
    detectAgent,
    getAvailableSpecialists
};
