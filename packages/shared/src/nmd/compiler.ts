import { parseNmd } from "./parser.js";
import {
  NMD_SENTENCE_BREAK,
  normalizePauseValue,
  type NmdDirectiveNode,
  type NmdDocument,
  type NmdInlineNode,
  type NmdUnknownDirective
} from "./spec.js";

export interface AmbientCue {
  chapterIndex: number;
  blockIndex: number;
  offset: number;
  ambient: string;
}

export interface CaptionMark {
  chapterIndex: number;
  blockIndex: number;
  offset: number;
  kind: "sentence_break";
}

export interface CompileNmdResult {
  ssml: string;
  ambientCues: AmbientCue[];
  captionMarks: CaptionMark[];
  unknownDirectives: NmdUnknownDirective[];
}

interface CompileState {
  voice: string;
  pace: string;
  pitch: string | undefined;
  character: string | undefined;
  emotion: string | undefined;
  expression: string | undefined;
}

export function compileNmd(input: string | NmdDocument): CompileNmdResult {
  const document = typeof input === "string" ? parseNmd(input) : input;
  const ambientCues: AmbientCue[] = [];
  const captionMarks: CaptionMark[] = [];
  const unknownDirectives: NmdUnknownDirective[] = [];
  const parts = ["<speak>"];
  let plainTextOffset = 0;

  document.chapters.forEach((chapter, chapterIndex) => {
    const chapterVoice = chapter.metadata.voice ?? document.frontmatter.defaultVoice;
    const chapterPace = String(chapter.metadata.pace ?? document.frontmatter.defaultPace);
    const chapterAmbient = chapter.metadata.ambient ?? document.frontmatter.defaultSoundscape;

    if (chapterAmbient) {
      ambientCues.push({
        chapterIndex,
        blockIndex: 0,
        offset: plainTextOffset,
        ambient: chapterAmbient
      });
    }

    const chapterState: CompileState = {
      voice: chapterVoice,
      pace: chapterPace,
      pitch: undefined,
      character: undefined,
      emotion: undefined,
      expression: undefined
    };

    chapter.blocks.forEach((block, blockIndex) => {
      const compiled = compileBlock(block.children, {
        chapterIndex,
        blockIndex,
        initialState: chapterState,
        plainTextOffset,
        captionMarks,
        ambientCues,
        unknownDirectives
      });

      parts.push(`<p>${compiled.ssml}</p>`);
      plainTextOffset = compiled.plainTextOffset;

      chapterState.voice = compiled.finalState.voice;
      chapterState.pace = compiled.finalState.pace;
      chapterState.pitch = compiled.finalState.pitch;
      chapterState.character = compiled.finalState.character;
      chapterState.emotion = compiled.finalState.emotion;
      chapterState.expression = compiled.finalState.expression;
    });
  });

  parts.push("</speak>");

  return {
    ssml: parts.join(""),
    ambientCues,
    captionMarks,
    unknownDirectives
  };
}

function compileBlock(
  nodes: NmdInlineNode[],
  options: {
    chapterIndex: number;
    blockIndex: number;
    initialState: CompileState;
    plainTextOffset: number;
    captionMarks: CaptionMark[];
    ambientCues: AmbientCue[];
    unknownDirectives: NmdUnknownDirective[];
  }
) {
  const state: CompileState = { ...options.initialState };
  const parts: string[] = [];
  let buffer = "";
  let offset = options.plainTextOffset;
  let lastTextEndedWithWhitespace = false;

  const flush = () => {
    if (!buffer) return;
    const value = lastTextEndedWithWhitespace ? buffer.replace(/^[ \t]+/, "") : buffer;
    buffer = "";

    if (!value) return;

    parts.push(renderText(value, state));
    offset += countVisibleCharacters(value);
    lastTextEndedWithWhitespace = /\s$/u.test(value);
  };

  for (const node of nodes) {
    if (node.type === "text") {
      buffer += node.value;
      continue;
    }

    const shouldCarryWhitespace = node.type === "directive" && buffer.trim() === "";
    if (!shouldCarryWhitespace) {
      flush();
    } else {
      buffer = "";
    }

    if (node.type === "sentence_break") {
      parts.push('<break time="250ms"/>');
      lastTextEndedWithWhitespace = false;
      options.captionMarks.push({
        chapterIndex: options.chapterIndex,
        blockIndex: options.blockIndex,
        offset,
        kind: "sentence_break"
      });
      continue;
    }

    applyDirective(node, state, parts, {
      chapterIndex: options.chapterIndex,
      blockIndex: options.blockIndex,
      offset,
      ambientCues: options.ambientCues,
      unknownDirectives: options.unknownDirectives
    });
  }

  flush();

  return {
    ssml: parts.join(""),
    plainTextOffset: offset,
    finalState: state
  };
}

function applyDirective(
  node: NmdDirectiveNode,
  state: CompileState,
  parts: string[],
  options: {
    chapterIndex: number;
    blockIndex: number;
    offset: number;
    ambientCues: AmbientCue[];
    unknownDirectives: NmdUnknownDirective[];
  }
) {
  switch (node.kind) {
    case "emotion":
      state.emotion = node.value;
      return;
    case "expression":
      state.expression = node.name;
      return;
    case "pace":
      state.pace = node.value ?? state.pace;
      return;
    case "pitch":
      state.pitch = node.value;
      return;
    case "voice":
      state.voice = node.value ?? state.voice;
      state.character = undefined;
      return;
    case "character":
      state.character = node.value;
      return;
    case "pause":
      parts.push(`<break time="${escapeAttribute(normalizePauseValue(node.value ?? ""))}"/>`);
      return;
    case "soundscape":
      if (node.value) {
        options.ambientCues.push({
          chapterIndex: options.chapterIndex,
          blockIndex: options.blockIndex,
          offset: options.offset,
          ambient: node.value
        });
      }
      return;
    case "unknown":
      options.unknownDirectives.push({
        chapterIndex: options.chapterIndex,
        blockIndex: options.blockIndex,
        raw: node.raw,
        name: node.name
      });
      return;
    default:
      return assertNever(node.kind);
  }
}

function renderText(value: string, state: CompileState): string {
  const escaped = escapeText(value);
  const tagPrefix = [state.emotion, state.expression]
    .filter(Boolean)
    .map((tag) => `[${tag}]`)
    .join("");
  const tagSeparator = tagPrefix && escaped && !/^\s/u.test(escaped) ? " " : "";
  const voiceName = state.character ?? state.voice;

  const prosodyAttributes = [
    `rate="${escapeAttribute(state.pace)}"`,
    state.pitch ? `pitch="${escapeAttribute(state.pitch)}"` : null
  ]
    .filter(Boolean)
    .join(" ");

  return `<voice name="${escapeAttribute(voiceName)}"><prosody ${prosodyAttributes}>${tagPrefix}${tagSeparator}${escaped}</prosody></voice>`;
}

function escapeText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeAttribute(value: string): string {
  return escapeText(value).replaceAll('"', "&quot;");
}

function countVisibleCharacters(value: string): number {
  return value.replaceAll(NMD_SENTENCE_BREAK, "").length;
}

function assertNever(_value: never): never {
  throw new Error("Unexpected NMD directive kind.");
}
