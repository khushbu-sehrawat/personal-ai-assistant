
const dotenv = require("dotenv");

dotenv.config();

const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

function extractResearchSources(metadata = {}) {
    const chunks = metadata.groundingChunks || [];
    const sources = [];
    const seen = new Set();

    for (const chunk of chunks) {
        const web = chunk.web;

        if (!web || !web.uri || seen.has(web.uri)) {
            continue;
        }

        seen.add(web.uri);

        sources.push({
            title: web.title || "Untitled source",
            url: web.uri
        });
    }

    return sources;
}

async function researchTopic(topic, options = {}) {
    if (!topic || typeof topic !== "string" || !topic.trim()) {
        throw new Error("Please provide a research topic.");
    }

    if (topic.length > 4000) {
        throw new Error("Research topic is too long. Maximum 4000 characters.");
    }

    if (!API_KEY) {
        throw new Error("GEMINI_API_KEY is missing from the backend .env file.");
    }

    const depth = options.depth || "detailed";

    const depthInstructions = {
        brief: "Give a concise research report with the most important findings.",
        detailed: "Give a detailed, well-organized research report with explanations and evidence.",
        comprehensive: "Give a comprehensive research report covering background, major findings, different perspectives, limitations, and open questions."
    };

    const instruction = `
You are JARVIS Research Agent, an evidence-focused research assistant.

Research the user's topic using Google Search.

RESEARCH REQUIREMENTS:
1. Use current web information wherever relevant.
2. Prioritize official documentation, research papers, government sources,
   recognized institutions, and reputable publications.
3. Distinguish verified facts from interpretations and uncertain claims.
4. Never invent statistics, quotations, publications, or source URLs.
5. Explain disagreements between sources when relevant.
6. Mention when information is unavailable or cannot be verified.
7. Do not present outdated information as current.
8. Do not fabricate citations.

REPORT FORMAT:
# Research Report
## Overview
## Key Findings
## Detailed Analysis
## Limitations and Uncertainties
## Conclusion
## Sources

${depthInstructions[depth] || depthInstructions.detailed}

Use readable Markdown.
Include source references in the report wherever relevant.

Research topic:
${topic.trim()}
`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90000);

    try {
        const response = await fetch(`${API_URL}?key=${API_KEY}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                contents: [
                    {
                        role: "user",
                        parts: [
                            {
                                text: instruction
                            }
                        ]
                    }
                ],
                tools: [
                    {
                        googleSearch: {}
                    }
                ],
                generationConfig: {
                    temperature: 1.0,
                    maxOutputTokens: 8192
                }
            }),
            signal: controller.signal
        });

        const data = await response.json();

        if (!response.ok) {
            const message =
                data.error?.message ||
                `Gemini research request failed with status ${response.status}.`;

            throw new Error(message);
        }

        const candidate = data.candidates?.[0];

        if (!candidate) {
            throw new Error("JARVIS did not receive a research response.");
        }

        const answer = (candidate.content?.parts || [])
            .map(part => part.text || "")
            .join("\n")
            .trim();

        if (!answer) {
            throw new Error("The research response was empty.");
        }

        const metadata = candidate.groundingMetadata || {};

        return {
            success: true,
            topic: topic.trim(),
            answer,
            sources: extractResearchSources(metadata),
            searchQueries: metadata.webSearchQueries || [],
            searchSuggestions: metadata.searchEntryPoint?.renderedContent || null,
            groundingSupports: metadata.groundingSupports || [],
            provider: "gemini",
            model: MODEL,
            usage: data.usageMetadata || null,
            researchedAt: new Date().toISOString()
        };

    } catch (error) {
        if (error.name === "AbortError") {
            throw new Error("Research timed out. Please try again.");
        }

        throw error;

    } finally {
        clearTimeout(timeout);
    }
}

module.exports = {
    researchTopic
};