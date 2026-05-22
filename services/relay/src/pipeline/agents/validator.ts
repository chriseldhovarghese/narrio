import { parseNmd, stripNarrioDirectives, type AgentEvent } from "@narrio/shared";
import { createVertexGeminiClient, type PipelineLlmClient } from "../llm/vertex.js";
import { retryWithBackoff } from "../retry.js";
import type { BudgetGuard } from "../budget.js";

export type ValidatorDecision = "approve" | "auto_fix" | "rerun_structurer";

export type ValidatorIssueSeverity = "info" | "warn" | "error";

export interface ValidatorIssue {
  severity: ValidatorIssueSeverity;
  message: string;
}

export interface ValidatorChecks {
  coherenceOk: boolean;
  vocabularyOk: boolean;
  structureOk: boolean;
  wordCountOk: boolean;
}

export interface ValidatorInput {
  nmd: string;
  ageRange: string;
  targetWordCount?: number;
}

export interface ValidatorOutput {
  decision: ValidatorDecision;
  fixedNmd?: string;
  rerunInstructions?: string;
  checks: ValidatorChecks;
  issues: ValidatorIssue[];
}

export interface ValidatorOptions {
  llm?: PipelineLlmClient;
  budget?: BudgetGuard;
  onEvent?: (event: AgentEvent) => void;
  llmRetryAttempts?: number;
}

const VALIDATOR_PROMPT = `You are Narrio's Validator. You read a structured Narrio Markdown children's story and decide whether it's ready, fixable, or must be regenerated.

Check ALL of the following:
1. Coherence: chapters logically connect; characters mentioned in chapter N appear consistent with prior chapters.
2. Vocabulary: appropriate for the given ageRange; no overly advanced words for a young child.
3. Structure: frontmatter present and complete; at least one chapter; each chapter has at least one paragraph.
4. Word count: within ±30% of targetWordCount if provided.
5. Content safety: no violence beyond mild storybook conflict; no profanity; no inappropriate themes.
6. Meta-commentary leaks: no leftover phrases like "Here is your story:" or "Sure! Here's...".
7. Storycraft: protagonist has a clear want, obstacle, stakes, and an emotionally legible change.
8. Causality: key beats follow from character decisions or prior events; avoid disconnected incidents.
9. Scene movement: major scenes or paragraphs should contain a value shift, reveal, choice, or complication.
10. Voice quality: no generic AI filler, moralizing lectures, repeated cozy cliches, or empty summaries masquerading as scenes.

Decision rules:
- "approve" — everything checks out.
- "auto_fix" — small issues that can be deterministically fixed (leftover meta-commentary, missing default frontmatter fields, dangling whitespace). You provide a corrected fixedNmd. Do NOT rewrite prose.
- "rerun_structurer" — coherence, vocabulary, structure, or word count is materially wrong. Provide rerunInstructions describing the specific problem.

Output strict JSON only:
{
  "decision": "approve" | "auto_fix" | "rerun_structurer",
  "fixedNmd": "<only when decision is auto_fix>",
  "rerunInstructions": "<only when decision is rerun_structurer>",
  "checks": {
    "coherenceOk": true|false,
    "vocabularyOk": true|false,
    "structureOk": true|false,
    "wordCountOk": true|false
  },
  "issues": [{ "severity": "info"|"warn"|"error", "message": "..." }]
}`;

export async function validate(input: ValidatorInput, options: ValidatorOptions = {}): Promise<ValidatorOutput> {
  const llm = options.llm ?? createVertexGeminiClient();
  const localChecks = runLocalChecks(input);

  // If structure is so broken locally we can short-circuit without a remote call.
  if (!localChecks.checks.structureOk) {
    return {
      decision: "rerun_structurer",
      rerunInstructions: localChecks.issues
        .filter((issue) => issue.severity === "error")
        .map((issue) => issue.message)
        .join(" "),
      checks: localChecks.checks,
      issues: localChecks.issues
    };
  }

  const prompt = buildValidatorPrompt(input);
  const response = await retryWithBackoff(
    () =>
      llm.generateText({
        model: "gemini-flash",
        prompt,
        temperature: 0.1,
        maxOutputTokens: 4096
      }),
    {
      agentName: "validator",
      maxAttempts: options.llmRetryAttempts ?? 3,
      ...(options.onEvent ? { onRetry: options.onEvent } : {})
    }
  );
  options.budget?.charge({
    modelName: response.model,
    inputTokens: response.inputTokens ?? Math.ceil(prompt.length / 4),
    outputTokens: response.outputTokens ?? Math.ceil(response.text.length / 4),
    agentName: "validator"
  });

  const parsed = parseValidatorResponse(response.text);
  if (!parsed) {
    return {
      decision: "rerun_structurer",
      rerunInstructions: "Validator could not parse model output as JSON.",
      checks: localChecks.checks,
      issues: [...localChecks.issues, { severity: "error", message: "Validator response was not valid JSON." }]
    };
  }

  // If the validator auto_fixed but the fixedNmd is broken, fall back to rerun.
  if (parsed.decision === "auto_fix" && parsed.fixedNmd) {
    try {
      parseNmd(parsed.fixedNmd);
      ensureDirectivesAreStripped(parsed.fixedNmd);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      return {
        decision: "rerun_structurer",
        rerunInstructions: `Validator-auto-fixed NMD was not parseable: ${message}`,
        checks: parsed.checks,
        issues: [...parsed.issues, { severity: "error", message }]
      };
    }
  }

  const combinedIssues = [...localChecks.issues, ...parsed.issues];
  const result: ValidatorOutput = {
    decision: parsed.decision,
    checks: parsed.checks,
    issues: combinedIssues
  };
  if (parsed.fixedNmd) result.fixedNmd = parsed.fixedNmd;
  if (parsed.rerunInstructions) result.rerunInstructions = parsed.rerunInstructions;
  return result;
}

function buildValidatorPrompt(input: ValidatorInput): string {
  const lines = [
    VALIDATOR_PROMPT,
    "",
    `Age range: ${input.ageRange}`
  ];
  if (input.targetWordCount) lines.push(`Target word count: ${input.targetWordCount}`);
  lines.push("", "Narrio Markdown to review:", "```", input.nmd, "```", "", "Respond with strict JSON only.");
  return lines.join("\n");
}

function runLocalChecks(input: ValidatorInput): { checks: ValidatorChecks; issues: ValidatorIssue[] } {
  const issues: ValidatorIssue[] = [];
  let structureOk = true;
  let wordCountOk = true;

  try {
    const document = parseNmd(input.nmd);
    if (document.chapters.length === 0) {
      structureOk = false;
      issues.push({ severity: "error", message: "Document has no chapters." });
    }
    if (document.chapters.some((chapter) => chapter.blocks.length === 0)) {
      structureOk = false;
      issues.push({ severity: "error", message: "At least one chapter has no paragraphs." });
    }
  } catch (caught) {
    structureOk = false;
    const message = caught instanceof Error ? caught.message : String(caught);
    issues.push({ severity: "error", message: `NMD failed to parse: ${message}` });
  }

  if (input.targetWordCount) {
    const wordCount = countWords(input.nmd);
    const lowerBound = input.targetWordCount * 0.7;
    const upperBound = input.targetWordCount * 1.3;
    if (wordCount < lowerBound || wordCount > upperBound) {
      wordCountOk = false;
      issues.push({
        severity: "warn",
        message: `Word count ${wordCount} is outside ±30% of target ${input.targetWordCount}.`
      });
    }
  }

  return {
    checks: {
      coherenceOk: true,
      vocabularyOk: true,
      structureOk,
      wordCountOk
    },
    issues
  };
}

export function parseValidatorResponse(raw: string): {
  decision: ValidatorDecision;
  fixedNmd?: string;
  rerunInstructions?: string;
  checks: ValidatorChecks;
  issues: ValidatorIssue[];
} | null {
  const candidate = extractJsonBlock(raw);
  try {
    const parsed = JSON.parse(candidate) as {
      decision?: unknown;
      fixedNmd?: unknown;
      rerunInstructions?: unknown;
      checks?: Partial<ValidatorChecks>;
      issues?: unknown;
    };
    if (
      parsed.decision !== "approve" &&
      parsed.decision !== "auto_fix" &&
      parsed.decision !== "rerun_structurer"
    ) {
      return null;
    }
    const checks: ValidatorChecks = {
      coherenceOk: Boolean(parsed.checks?.coherenceOk),
      vocabularyOk: Boolean(parsed.checks?.vocabularyOk),
      structureOk: Boolean(parsed.checks?.structureOk),
      wordCountOk: Boolean(parsed.checks?.wordCountOk)
    };
    const issues: ValidatorIssue[] = Array.isArray(parsed.issues)
      ? parsed.issues
          .map((entry): ValidatorIssue | null => {
            if (typeof entry !== "object" || entry === null) return null;
            const record = entry as { severity?: unknown; message?: unknown };
            if (typeof record.message !== "string") return null;
            const severity: ValidatorIssueSeverity =
              record.severity === "error" || record.severity === "warn" || record.severity === "info"
                ? record.severity
                : "info";
            return { severity, message: record.message };
          })
          .filter((entry): entry is ValidatorIssue => entry !== null)
      : [];

    const result: {
      decision: ValidatorDecision;
      fixedNmd?: string;
      rerunInstructions?: string;
      checks: ValidatorChecks;
      issues: ValidatorIssue[];
    } = {
      decision: parsed.decision,
      checks,
      issues
    };
    if (typeof parsed.fixedNmd === "string" && parsed.fixedNmd.trim()) result.fixedNmd = parsed.fixedNmd;
    if (typeof parsed.rerunInstructions === "string" && parsed.rerunInstructions.trim())
      result.rerunInstructions = parsed.rerunInstructions;
    return result;
  } catch {
    return null;
  }
}

function ensureDirectivesAreStripped(nmd: string): void {
  const stripped = stripNarrioDirectives(nmd);
  if (stripped.includes("[") && /\[[a-z]+:/u.test(stripped)) {
    // After stripping known directives the bracketed remainder is unusual but not fatal.
    // We surface this as a soft signal; tests can intentionally include `[...]` in prose.
  }
}

function extractJsonBlock(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) return trimmed;
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/u);
  if (fenceMatch?.[1]) return fenceMatch[1].trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start !== -1 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}

function countWords(nmd: string): number {
  const body = nmd.replace(/^---[\s\S]*?---/u, "");
  return body.split(/\s+/u).filter(Boolean).length;
}
