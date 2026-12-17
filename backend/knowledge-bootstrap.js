
const knowledgeRouter = require("./knowledge-routes");
const knowledgeService = require("./knowledge-service");
const knowledgeScheduler = require("./knowledge-scheduler");

let initialized = false;
let initializationPromise = null;

async function initializeKnowledge(app) {
    if (!app) {
        throw new Error("An Express application instance is required.");
    }

    if (initialized) {
        return {
            success: true,
            message: "Knowledge system is already initialized."
        };
    }

    if (initializationPromise) {
        return initializationPromise;
    }

    initializationPromise = (async () => {
        try {
            // Register knowledge API routes once.
            app.use("/api", knowledgeRouter);

            // Initialize service, event handlers and supporting systems.
            if (typeof knowledgeService.initialize === "function") {
                await knowledgeService.initialize();
            }

            // Build the searchable knowledge index.
            if (typeof knowledgeService.rebuildIndex === "function") {
                await knowledgeService.rebuildIndex();
            }

            // Start periodic index maintenance.
            if (typeof knowledgeScheduler.startScheduler === "function") {
                knowledgeScheduler.startScheduler();
            }

            initialized = true;

            return {
                success: true,
                message: "Knowledge system initialized successfully.",
                status: knowledgeService.getKnowledgeServiceStatus()
            };
        } catch (error) {
            // Avoid leaving a partially initialized service running.
            try {
                if (typeof knowledgeScheduler.shutdownScheduler === "function") {
                    knowledgeScheduler.shutdownScheduler();
                }

                if (typeof knowledgeService.shutdown === "function") {
                    await knowledgeService.shutdown();
                }
            } catch (shutdownError) {
                console.error(
                    "Knowledge cleanup failed:",
                    shutdownError.message
                );
            }

            throw error;
        } finally {
            initializationPromise = null;
        }
    })();

    return initializationPromise;
}

async function shutdownKnowledge() {
    try {
        if (typeof knowledgeScheduler.shutdownScheduler === "function") {
            knowledgeScheduler.shutdownScheduler();
        }

        if (typeof knowledgeService.shutdown === "function") {
            await knowledgeService.shutdown();
        }

        initialized = false;

        return {
            success: true,
            message: "Knowledge system shut down successfully."
        };
    } catch (error) {
        return {
            success: false,
            error: error.message
        };
    }
}

function getBootstrapStatus() {
    return {
        initialized,
        initializing: Boolean(initializationPromise),
        scheduler:
            typeof knowledgeScheduler.getSchedulerStatus === "function"
                ? knowledgeScheduler.getSchedulerStatus()
                : null
    };
}

module.exports = {
    initializeKnowledge,
    shutdownKnowledge,
    getBootstrapStatus
};
