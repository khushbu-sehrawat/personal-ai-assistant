async function generate({ message, context = {} }) {
    const history = context.conversationHistory || [];

    return {
        text: `JARVIS received: ${message}\nI received ${history.length} previous messages.`,
        provider: "mock",
        model: "mock-model",
        usage: null
    };
}

module.exports = { generate };