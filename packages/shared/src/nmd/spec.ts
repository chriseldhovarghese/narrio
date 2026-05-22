export const NMD_SENTENCE_BREAK = "\u23b5";

export const NMD_REQUIRED_FRONTMATTER_FIELDS = [
  "title",
  "author",
  "ageRange",
  "defaultVoice",
  "defaultPace",
  "defaultMood"
] as const;

export const NMD_OPTIONAL_FRONTMATTER_FIELDS = [
  "defaultSoundscape"
] as const;

export const NMD_CHAPTER_METADATA_FIELDS = [
  "mood",
  "pace",
  "ambient",
  "voice"
] as const;

export const NMD_EXPRESSION_TAGS = [
  "happy",
  "sad",
  "angry",
  "annoyed",
  "appalled",
  "sarcastic",
  "crying",
  "elated",
  "whispering",
  "whispers",
  "whisper",
  "laughing",
  "laughs",
  "laughs harder",
  "starts laughing",
  "chuckles",
  "wheezing",
  "snorts",
  "sighs",
  "sigh",
  "frustrated sigh",
  "exhales",
  "exhales sharply",
  "inhales deeply",
  "gasps",
  "happy gasp",
  "clears throat",
  "swallows",
  "gulps",
  "excited",
  "excitedly",
  "curious",
  "curiously",
  "nervous",
  "thoughtful",
  "surprised",
  "mischievously",
  "cautiously",
  "cheerfully",
  "indecisive",
  "quizzically",
  "warmly",
  "softly",
  "muttering",
  "giggling",
  "footsteps",
  "gentle footsteps",
  "door-creaks",
  "door creaks",
  "wind-rustling",
  "wind rustling",
  "leaves-rustling",
  "leaves rustling",
  "soft-chime",
  "soft chime",
  "coin-clinks",
  "coin clinks",
  "distant-thunder",
  "distant thunder",
  "page-turns",
  "page turns",
  "heartbeat",
  "applause",
  "clapping",
  "short pause",
  "long pause"
] as const;

export const NMD_MOODS = [
  "cozy",
  "dramatic",
  "whispered",
  "bedtime"
] as const;

export const NMD_EMOTION_TAGS = [
  "curious"
] as const;

export const NMD_DIRECTIVE_NAMES = [
  "emotion",
  "pace",
  "pitch",
  "voice",
  "character",
  "pause",
  "soundscape",
  ...NMD_EXPRESSION_TAGS
] as const;

export type NmdMood = (typeof NMD_MOODS)[number];
export type NmdExpressionTag = (typeof NMD_EXPRESSION_TAGS)[number];
export type NmdEmotionTag = (typeof NMD_EMOTION_TAGS)[number];
export type NmdRequiredFrontmatterField = (typeof NMD_REQUIRED_FRONTMATTER_FIELDS)[number];
export type NmdOptionalFrontmatterField = (typeof NMD_OPTIONAL_FRONTMATTER_FIELDS)[number];
export type NmdChapterMetadataField = (typeof NMD_CHAPTER_METADATA_FIELDS)[number];

export interface NmdFrontmatter {
  title: string;
  author: string;
  ageRange: string;
  defaultVoice: string;
  defaultPace: number;
  defaultMood: NmdMood;
  defaultSoundscape?: string;
}

export interface NmdChapterMetadata {
  mood?: NmdMood;
  pace?: number;
  ambient?: string;
  voice?: string;
}

export type NmdDirectiveKind =
  | "emotion"
  | "expression"
  | "pace"
  | "pitch"
  | "voice"
  | "character"
  | "pause"
  | "soundscape"
  | "unknown";

export interface NmdTextNode {
  type: "text";
  value: string;
}

export interface NmdSentenceBreakNode {
  type: "sentence_break";
}

export interface NmdDirectiveNode {
  type: "directive";
  raw: string;
  name: string;
  kind: NmdDirectiveKind;
  value: string | undefined;
}

export type NmdInlineNode =
  | NmdTextNode
  | NmdSentenceBreakNode
  | NmdDirectiveNode;

export interface NmdParagraphBlock {
  type: "paragraph";
  raw: string;
  children: NmdInlineNode[];
}

export interface NmdChapter {
  heading: string;
  metadata: NmdChapterMetadata;
  blocks: NmdParagraphBlock[];
}

export interface NmdDocument {
  frontmatter: NmdFrontmatter;
  chapters: NmdChapter[];
}

export interface NmdUnknownDirective {
  chapterIndex: number;
  blockIndex: number;
  raw: string;
  name: string;
}

const directiveNamePattern = /^[a-z][a-z-]*$/;

export function isValidDirectiveName(value: string): boolean {
  return directiveNamePattern.test(value);
}

export function isNmdExpressionTag(value: string): value is NmdExpressionTag {
  return (NMD_EXPRESSION_TAGS as readonly string[]).includes(value);
}

export function isNmdEmotionTag(value: string): value is NmdEmotionTag {
  return (NMD_EMOTION_TAGS as readonly string[]).includes(value);
}

export function isNmdMood(value: string): value is NmdMood {
  return (NMD_MOODS as readonly string[]).includes(value);
}

export function normalizePauseValue(value: string): string {
  const normalized = value.trim().toLowerCase();

  if (normalized === "short") return "300ms";
  if (normalized === "medium") return "600ms";
  if (normalized === "long") return "1200ms";

  return normalized;
}

export function classifyDirective(name: string, value?: string): NmdDirectiveKind {
  if (isNmdExpressionTag(name)) return "expression";
  if (name === "emotion" && value) return "emotion";
  if (name === "pace") return "pace";
  if (name === "pitch") return "pitch";
  if (name === "voice") return "voice";
  if (name === "character") return "character";
  if (name === "pause") return "pause";
  if (name === "soundscape") return "soundscape";
  return "unknown";
}
