
const mockProvider = require("./providers/mock-provider");
const geminiProvider = require("./providers/gemini-provider");

const providers = {
    mock: mockProvider,
    gemini: geminiProvider
};

function getProvider(name = process.env.AI_PROVIDER || "mock") {
    const provider = providers[name];

    if (!provider) {
        throw new Error(`Unknown AI provider: ${name}`);
    }

    return provider;
}

function getFallbackProvider() {
    return mockProvider;
}

module.exports = {
    getProvider,
    getFallbackProvider
};
