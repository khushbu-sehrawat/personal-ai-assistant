
async function generate({
  message,
  context = {},
  systemInstruction,
  responseMimeType = "text/plain",
  temperature = 0.7,
  maxOutputTokens = 2048
}) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing from the environment.");
  }

  if (typeof message !== "string" || !message.trim()) {
    throw new Error("Message cannot be empty.");
  }

  const history = context.conversationHistory || [];

  const contents = [
    ...history.map((item) => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.content }]
    })),
    {
      role: "user",
      parts: [{ text: message.trim() }]
    }
  ];

  const generationConfig = {
    temperature,
    maxOutputTokens
  };

  if (responseMimeType === "application/json") {
    generationConfig.responseMimeType = "application/json";
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction || "" }]
        },
        contents,
        generationConfig
      }),
      signal: AbortSignal.timeout(30000)
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.error?.message || `Gemini API error: ${response.status}`
    );
  }

  const text = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || "")
    .join("")
    .trim();

  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }

  return {
    text,
    provider: "gemini",
    model,
    usage: data.usageMetadata || null
  };
}

module.exports = { generate };
