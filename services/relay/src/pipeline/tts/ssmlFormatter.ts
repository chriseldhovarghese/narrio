import type { ModuleBridges } from "@narrio/shared";
import { NMD_SENTENCE_BREAK } from "@narrio/shared";
import {
  applyBracketDirective,
  applyTagDirective,
  escapeSsmlText,
  parseDirectiveToken,
  renderBreak,
  renderTextWithState,
  sanitizeBreakTime,
  sanitizeProsodyAttributes,
  sanitizeVoiceName,
  type FormatterState,
  type ParsedDirective
} from "./directiveMap.js";

export interface FormatTtsSsmlInput {
  moduleNmd: string;
  bridges: ModuleBridges;
  defaultVoice?: string;
}

interface StateFrame {
  tagName: string;
  state: FormatterState;
}

interface CompileParagraphResult {
  ssml: string;
  finalState: FormatterState;
}

const DIRECTIVE_TOKEN_PATTERN =
  /\[[a-z][a-z0-9-]*(?:\s+[a-z0-9-]+)*(?::[^\]]+)?\]|<\/?(?:voice|pause|break|mood|prosody|character|charector)\b[^>]*\/?>|\u23b5/giu;

export function formatTtsSsml(input: FormatTtsSsmlInput): string {
  const initialState = createInitialState(input.defaultVoice);
  const parts: string[] = [];

  const intro = input.bridges.intro.trim();
  if (intro) {
    parts.push(renderParagraph(intro, initialState).ssml);
  }

  let bodyState = initialState;
  for (const block of extractModuleProseBlocks(input.moduleNmd)) {
    const compiled = renderParagraph(block, bodyState);
    if (compiled.ssml) {
      parts.push(compiled.ssml);
      bodyState = compiled.finalState;
    }
  }

  const outro = input.bridges.outro.trim();
  if (outro) {
    parts.push(renderParagraph(outro, initialState).ssml);
  }

  if (parts.length === 0) {
    return "<speak/>";
  }

  return `<speak>${parts.join("")}</speak>`;
}

export const formatModuleSsml = formatTtsSsml;

export function extractModuleProseBlocks(moduleNmd: string): string[] {
  const withoutFrontmatter = stripFrontmatter(moduleNmd).replace(/\r\n/g, "\n").trim();
  if (!withoutFrontmatter) return [];

  const blocks: string[] = [];
  let pendingDirectives = "";
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join("\n").trim();
    buffer = [];
    if (text) {
      blocks.push(text);
    }
  };

  for (const line of withoutFrontmatter.split("\n")) {
    const trimmed = line.trim();

    if (!trimmed) {
      flush();
      continue;
    }

    if (trimmed.startsWith("#")) {
      flush();
      continue;
    }

    if (isMetadataLine(trimmed)) {
      pendingDirectives += metadataLineToDirectives(trimmed);
      continue;
    }

    if (pendingDirectives && buffer.length === 0) {
      buffer.push(pendingDirectives.trim());
      pendingDirectives = "";
    }
    buffer.push(line);
  }

  flush();
  return blocks;
}

export function isValidSsml(ssml: string): boolean {
  if (ssml === "<speak/>") return true;
  if (!ssml.startsWith("<speak>") || !ssml.endsWith("</speak>")) return false;

  const stack: string[] = [];
  const tagPattern = /<\/?([a-z][a-z0-9-]*)\b[^>]*\/?>/giu;
  let match = tagPattern.exec(ssml);

  while (match) {
    const raw = match[0];
    const name = match[1]?.toLowerCase();
    if (!name || !["speak", "p", "voice", "prosody", "break"].includes(name)) {
      return false;
    }

    const closing = raw.startsWith("</");
    const selfClosing = raw.endsWith("/>") || name === "break";

    if (closing) {
      if (stack.pop() !== name) return false;
    } else if (!selfClosing) {
      stack.push(name);
    }

    match = tagPattern.exec(ssml);
  }

  return stack.length === 0;
}

function renderParagraph(raw: string, initialState: FormatterState): CompileParagraphResult {
  const parts: string[] = [];
  const frames: StateFrame[] = [];
  let state: FormatterState = cloneState(initialState);
  let cursor = 0;
  DIRECTIVE_TOKEN_PATTERN.lastIndex = 0;
  let match = DIRECTIVE_TOKEN_PATTERN.exec(raw);

  while (match) {
    const token = match[0];
    if (match.index > cursor) {
      parts.push(renderTextWithState(raw.slice(cursor, match.index), state));
    }

    if (token === NMD_SENTENCE_BREAK) {
      parts.push(renderBreak("250ms"));
    } else {
      const parsed = parseDirectiveToken(token);
      if (!parsed) {
        parts.push(renderTextWithState(token, state));
      } else {
        const result = applyDirective(parsed, state, frames);
        state = result.state;
        if (result.ssml) {
          parts.push(isAudioTagText(result.ssml) ? renderTextWithState(result.ssml, state) : result.ssml);
        }
      }
    }

    cursor = match.index + token.length;
    match = DIRECTIVE_TOKEN_PATTERN.exec(raw);
  }

  if (cursor < raw.length) {
    parts.push(renderTextWithState(raw.slice(cursor), state));
  }

  return {
    ssml: `<p>${parts.join("")}</p>`,
    finalState: state
  };
}

function isAudioTagText(value: string): boolean {
  return /^\[[^\]]+\]\s*$/u.test(value);
}

function applyDirective(
  directive: ParsedDirective,
  state: FormatterState,
  frames: StateFrame[]
): { state: FormatterState; ssml?: string } {
  if (directive.syntax === "bracket") {
    return applyBracketDirective(directive, state);
  }

  if (directive.name === "pause" || directive.name === "break") {
    const duration = directive.attributes.duration ?? directive.attributes.time ?? directive.value;
    return { state, ssml: renderBreak(sanitizeBreakTime(duration ?? "medium")) };
  }

  if (directive.closing) {
    return { state: restoreFrame(directive.name, state, frames) };
  }

  if (directive.name === "voice" || directive.name === "prosody" || directive.name === "mood") {
    const nextState = applyTagDirective(directive, state);
    if (directive.selfClosing) {
      return { state };
    }
    frames.push({ tagName: directive.name, state: cloneState(state) });
    return { state: nextState };
  }

  return { state };
}

function restoreFrame(tagName: string, currentState: FormatterState, frames: StateFrame[]): FormatterState {
  for (let index = frames.length - 1; index >= 0; index -= 1) {
    const frame = frames[index];
    if (frame?.tagName === tagName) {
      frames.splice(index, 1);
      return frame.state;
    }
  }

  return currentState;
}

function createInitialState(defaultVoice: string | undefined): FormatterState {
  const voice = sanitizeVoiceName(defaultVoice);
  return {
    ...(voice ? { voice } : {}),
    prosody: {}
  };
}

function cloneState(state: FormatterState): FormatterState {
  return {
    ...(state.voice ? { voice: state.voice } : {}),
    prosody: { ...state.prosody }
  };
}

function stripFrontmatter(source: string): string {
  return source.replace(/^\s*---\n[\s\S]*?\n---\n?/u, "");
}

function isMetadataLine(value: string): boolean {
  return value.startsWith("{") && value.endsWith("}");
}

function metadataLineToDirectives(value: string): string {
  const inner = value.slice(1, -1);
  const directives: string[] = [];

  for (const entry of inner.split(",")) {
    const separatorIndex = entry.indexOf(":");
    if (separatorIndex === -1) continue;

    const key = entry.slice(0, separatorIndex).trim();
    const rawValue = entry.slice(separatorIndex + 1).trim();
    if (!key || !rawValue) continue;

    if (key === "voice") {
      const voice = sanitizeVoiceName(rawValue);
      if (voice) directives.push(`[voice: ${voice}]`);
    } else if (key === "pace") {
      const rate = sanitizeProsodyAttributes({ rate: rawValue }).rate;
      if (rate) directives.push(`[pace: ${rate}]`);
    } else if (key === "mood") {
      directives.push(`[mood: ${rawValue}]`);
    }
  }

  if (directives.length === 0) return "";
  return `${directives.join(" ")} `;
}

export function textContentFromSsml(ssml: string): string {
  return ssml
    .replace(/<break\b[^>]*\/>/giu, " ")
    .replace(/<[^>]+>/gu, "")
    .replace(/&quot;/gu, '"')
    .replace(/&gt;/gu, ">")
    .replace(/&lt;/gu, "<")
    .replace(/&amp;/gu, "&")
    .replace(/\s+/gu, " ")
    .trim();
}

export function escapePlainTextForSsml(value: string): string {
  return escapeSsmlText(value);
}
