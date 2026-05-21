import { describe, expect, it, vi } from "vitest";
import { parseChatResponse, runChatTurn, type ChatMessage } from "./chat.js";
import type { GenerateTextRequest, GenerateTextResponse, PipelineLlmClient } from "./llm/vertex.js";

function fakeLlm(response: GenerateTextResponse | ((request: GenerateTextRequest) => GenerateTextResponse)): PipelineLlmClient {
  return {
    async generateText(request) {
      return typeof response === "function" ? response(request) : response;
    }
  };
}

describe("parseChatResponse", () => {
  it("parses a clean JSON response", () => {
    const result = parseChatResponse('{"reply":"hello","document":"# Chapter 1"}');
    expect(result.reply).toBe("hello");
    expect(result.document).toBe("# Chapter 1");
  });

  it("parses a JSON response wrapped in markdown fences", () => {
    const result = parseChatResponse('```json\n{"reply":"hi","document":"draft"}\n```');
    expect(result.reply).toBe("hi");
    expect(result.document).toBe("draft");
  });

  it("falls back to raw text when JSON parsing fails", () => {
    const result = parseChatResponse("just plain text from the model");
    expect(result.reply).toBe("just plain text from the model");
    expect(result.document).toBe("");
  });
});

describe("runChatTurn", () => {
  it("returns assistant message and updated document on a clean turn", async () => {
    const llm = fakeLlm({
      text: '{"reply":"Sounds magical!","document":"# Chapter 1\\nA dragon woke up."}',
      model: "gemini-pro",
      inputTokens: 120,
      outputTokens: 80
    });

    const result = await runChatTurn(
      {
        jobId: "job-1",
        history: [],
        userMessage: "Tell me a story about a sleepy dragon.",
        draftDocument: ""
      },
      { llm, now: () => new Date("2026-05-21T12:00:00Z") }
    );

    expect(result.assistantMessage.role).toBe("assistant");
    expect(result.assistantMessage.content).toBe("Sounds magical!");
    expect(result.updatedDocument).toBe("# Chapter 1\nA dragon woke up.");
    expect(result.tokens?.input).toBe(120);
    expect(result.tokens?.output).toBe(80);
  });

  it("includes prior history in the prompt", async () => {
    let promptSeen = "";
    const llm = fakeLlm((request) => {
      promptSeen = request.prompt;
      return {
        text: '{"reply":"continuing","document":"updated"}',
        model: "gemini-pro"
      };
    });

    const history: ChatMessage[] = [
      { role: "user", content: "Make it short" },
      { role: "assistant", content: "Got it — short and sweet." }
    ];

    await runChatTurn(
      {
        jobId: "job-1",
        history,
        userMessage: "Now add a friendly bird",
        draftDocument: "# Chapter 1\nA dragon."
      },
      { llm }
    );

    expect(promptSeen).toContain("Creator: Make it short");
    expect(promptSeen).toContain("Narrio: Got it — short and sweet.");
    expect(promptSeen).toContain("Creator: Now add a friendly bird");
    expect(promptSeen).toContain("# Chapter 1");
  });

  it("preserves the current draft if the model returns an empty document", async () => {
    const llm = fakeLlm({
      text: '{"reply":"What tone do you want?","document":""}',
      model: "gemini-pro"
    });

    const result = await runChatTurn(
      {
        jobId: "job-1",
        history: [],
        userMessage: "I want a bedtime story",
        draftDocument: "(existing draft kept verbatim)"
      },
      { llm }
    );

    expect(result.assistantMessage.content).toBe("What tone do you want?");
    expect(result.updatedDocument).toBe("(existing draft kept verbatim)");
  });

  it("includes preferences in the prompt when provided", async () => {
    let promptSeen = "";
    const llm = fakeLlm((request) => {
      promptSeen = request.prompt;
      return { text: '{"reply":"ok","document":"doc"}', model: "gemini-pro" };
    });

    await runChatTurn(
      {
        jobId: "job-1",
        history: [],
        userMessage: "Go",
        draftDocument: "",
        preferences: { ageRange: "5-7", targetWordCount: 1500, mood: "cozy" }
      },
      { llm }
    );

    expect(promptSeen).toContain("Age range: 5-7");
    expect(promptSeen).toContain("Target word count: 1500");
    expect(promptSeen).toContain("Mood: cozy");
  });

  it("uses the configured model and temperature in the request", async () => {
    const generateText = vi.fn<(request: GenerateTextRequest) => Promise<GenerateTextResponse>>(
      async () => ({
        text: '{"reply":"r","document":"d"}',
        model: "gemini-flash"
      })
    );
    const llm: PipelineLlmClient = { generateText };

    await runChatTurn(
      {
        jobId: "job-1",
        history: [],
        userMessage: "Hello",
        draftDocument: ""
      },
      { llm, model: "gemini-flash" }
    );

    expect(generateText).toHaveBeenCalledOnce();
    const call = generateText.mock.calls[0]?.[0];
    expect(call?.model).toBe("gemini-flash");
    expect(call?.temperature).toBe(0.85);
  });
});
