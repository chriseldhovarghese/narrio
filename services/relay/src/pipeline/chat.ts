import type { PipelineLlmClient } from "./llm/vertex.js";

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
  createdAt?: string;
}

export interface ChatTurnRequest {
  jobId: string;
  history: ChatMessage[];
  userMessage: string;
  draftDocument: string;
  webContext?: WebSearchContext;
  preferences?: {
    ageRange?: string;
    targetWordCount?: number;
    title?: string;
    mood?: string;
  };
}

export interface WebSearchContext {
  query: string;
  answer?: string;
  results: Array<{
    title: string;
    url: string;
    content: string;
  }>;
}

export interface ChatTurnResult {
  assistantMessage: ChatMessage;
  updatedDocument: string;
  rawResponse: string;
  tokens?: {
    input?: number;
    output?: number;
  };
}

export interface RunChatTurnOptions {
  llm: PipelineLlmClient;
  systemPrompt?: string;
  model?: "gemini-pro" | "gemini-flash";
  now?: () => Date;
}

const DEFAULT_SYSTEM_PROMPT = `You are Narrio's story-writing collaborator. You help a creator (often a parent) iteratively shape a short children's story.

Rules:
- Respond as a thoughtful co-writer. Ask one clarifying question when input is vague.
- Maintain an updated full story draft in plain prose, separate from your reply.
- The story is for a child audience; keep tone warm, vocabulary age-appropriate, no violence beyond mild storybook conflict.
- NEVER include Narrio Markdown directives (e.g. [emotion: ...], {mood: ...}). The Enricher will add those later.
- If web search context is provided, use it only as factual reference material. Do not invent sources or claims beyond that context.
- You CANNOT run the enricher, build a preview, finalize the script, or send the story to the library. Those steps happen only when the creator clicks the Build preview or Send to library button in the UI. Never claim that you have sent, published, finalized, enriched, or moved the story. If the creator asks you to do those things, point them at the buttons above the document.

Output format (strict JSON, no prose around it):
{
  "reply": "<your short conversational reply to the creator>",
  "document": "<the FULL updated story draft, plain prose, with chapter markers like '# Chapter 1: Title' on their own lines>"
}`;

export async function runChatTurn(
  request: ChatTurnRequest,
  options: RunChatTurnOptions
): Promise<ChatTurnResult> {
  const now = options.now ?? (() => new Date());
  const prompt = buildPrompt(request, options.systemPrompt ?? DEFAULT_SYSTEM_PROMPT);
  const response = await options.llm.generateText({
    model: options.model ?? "gemini-pro",
    prompt,
    temperature: 0.85,
    maxOutputTokens: 4096
  });

  const parsed = parseChatResponse(response.text);
  const reply = parsed.reply.trim() || "Let me know what you'd like to change next.";
  const document = parsed.document.trim() || request.draftDocument;

  const tokens: ChatTurnResult["tokens"] = {};
  if (typeof response.inputTokens === "number") tokens.input = response.inputTokens;
  if (typeof response.outputTokens === "number") tokens.output = response.outputTokens;

  return {
    assistantMessage: {
      role: "assistant",
      content: reply,
      createdAt: now().toISOString()
    },
    updatedDocument: document,
    rawResponse: response.text,
    ...(Object.keys(tokens).length > 0 ? { tokens } : {})
  };
}

function buildPrompt(request: ChatTurnRequest, systemPrompt: string): string {
  const preferenceLines: string[] = [];
  if (request.preferences?.ageRange) preferenceLines.push(`Age range: ${request.preferences.ageRange}`);
  if (request.preferences?.targetWordCount)
    preferenceLines.push(`Target word count: ${request.preferences.targetWordCount}`);
  if (request.preferences?.title) preferenceLines.push(`Working title: ${request.preferences.title}`);
  if (request.preferences?.mood) preferenceLines.push(`Mood: ${request.preferences.mood}`);

  const historyText = request.history
    .filter((message) => message.role !== "system")
    .map((message) => `${roleLabel(message.role)}: ${message.content.trim()}`)
    .join("\n\n");

  return [
    systemPrompt,
    "",
    preferenceLines.length > 0 ? `Story preferences:\n${preferenceLines.join("\n")}` : "Story preferences: (none yet)",
    "",
    "Current draft (the document the creator can see and edit):",
    "```",
    request.draftDocument.trim() || "(no draft yet)",
    "```",
    "",
    "Web search context:",
    renderWebContext(request.webContext),
    "",
    "Conversation so far:",
    historyText || "(no prior turns)",
    "",
    `Creator: ${request.userMessage.trim()}`,
    "",
    "Respond with strict JSON in the format described above."
  ].join("\n");
}

function renderWebContext(context: WebSearchContext | undefined): string {
  if (!context || context.results.length === 0) return "(none)";
  return [
    `Query: ${context.query}`,
    context.answer ? `Answer summary: ${context.answer}` : undefined,
    ...context.results.map((result, index) => [
      `[${index + 1}] ${result.title}`,
      result.url,
      result.content
    ].join("\n"))
  ].filter(Boolean).join("\n\n");
}

export function parseChatResponse(raw: string): { reply: string; document: string } {
  const candidate = extractJsonBlock(raw);
  try {
    const parsed = JSON.parse(candidate) as { reply?: unknown; document?: unknown };
    if (typeof parsed.reply === "string" && typeof parsed.document === "string") {
      return { reply: parsed.reply, document: parsed.document };
    }
  } catch {
    // fall through to recovery
  }

  return {
    reply: raw.trim(),
    document: ""
  };
}

function extractJsonBlock(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) return trimmed;

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/u);
  if (fenceMatch && fenceMatch[1]) return fenceMatch[1].trim();

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start !== -1 && end > start) return trimmed.slice(start, end + 1);

  return trimmed;
}

function roleLabel(role: ChatRole): string {
  if (role === "assistant") return "Narrio";
  if (role === "user") return "Creator";
  return "System";
}
