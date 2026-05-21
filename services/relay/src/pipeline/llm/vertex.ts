import { VertexAI } from "@google-cloud/vertexai";
import { GoogleGenAI } from "@google/genai";

export type GeminiModel = "gemini-flash" | "gemini-pro";

export interface GenerateTextRequest {
  model: GeminiModel;
  prompt: string;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface GenerateTextResponse {
  text: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface PipelineLlmClient {
  generateText(request: GenerateTextRequest): Promise<GenerateTextResponse>;
}

export const SUPPORTED_VERTEX_MODELS = [
  "gemini-3.1-pro-preview",
  "gemini-3.1-flash-lite-preview",
  "gemini-2.5-flash",
  "gemini-2.5-pro"
] as const;

export type SupportedVertexModel = (typeof SUPPORTED_VERTEX_MODELS)[number];

export const SUPPORTED_VERTEX_LOCATIONS = [
  "global",
  "us-central1",
  "europe-west1",
  "asia-southeast1"
] as const;

export type SupportedVertexLocation = (typeof SUPPORTED_VERTEX_LOCATIONS)[number];

export const DEFAULT_VERTEX_LOCATION: SupportedVertexLocation = "us-central1";

const MODEL_LOCATION_OVERRIDES: Partial<Record<SupportedVertexModel, SupportedVertexLocation>> = {
  "gemini-3.1-pro-preview": "global",
  "gemini-3.1-flash-lite-preview": "global"
};

export function getLocationForModel(modelId: SupportedVertexModel): SupportedVertexLocation {
  return MODEL_LOCATION_OVERRIDES[modelId] ?? DEFAULT_VERTEX_LOCATION;
}

function shouldUseGenAI(modelId: string): boolean {
  return modelId.startsWith("gemini-3");
}

export interface VertexGeminiClientOptions {
  projectId?: string;
  modelNames?: Partial<Record<GeminiModel, SupportedVertexModel>>;
}

export function createVertexGeminiClient(options: VertexGeminiClientOptions = {}): PipelineLlmClient {
  return new VertexGeminiClient(options);
}

export class VertexGeminiClient implements PipelineLlmClient {
  private readonly projectId: string | undefined;
  private readonly modelNames: Record<GeminiModel, SupportedVertexModel>;
  private readonly vertexInstances = new Map<SupportedVertexLocation, VertexAI>();
  private readonly genAIInstances = new Map<SupportedVertexLocation, GoogleGenAI>();

  constructor(options: VertexGeminiClientOptions = {}) {
    this.projectId = options.projectId
      ?? process.env.VERTEX_AI_PROJECT_ID
      ?? process.env.GOOGLE_CLOUD_PROJECT
      ?? process.env.GCLOUD_PROJECT
      ?? process.env.GCP_PROJECT;
    this.modelNames = {
      "gemini-flash": options.modelNames?.["gemini-flash"]
        ?? (process.env.VERTEX_AI_GEMINI_FLASH_MODEL as SupportedVertexModel | undefined)
        ?? "gemini-3.1-flash-lite-preview",
      "gemini-pro": options.modelNames?.["gemini-pro"]
        ?? (process.env.VERTEX_AI_GEMINI_PRO_MODEL as SupportedVertexModel | undefined)
        ?? "gemini-3.1-pro-preview"
    };
  }

  private getVertexAI(location: SupportedVertexLocation): VertexAI {
    let instance = this.vertexInstances.get(location);
    if (!instance) {
      if (!this.projectId) {
        throw new Error("VERTEX_AI_PROJECT_ID or GOOGLE_CLOUD_PROJECT is required.");
      }
      instance = new VertexAI({ project: this.projectId, location });
      this.vertexInstances.set(location, instance);
    }
    return instance;
  }

  private getGenAI(location: SupportedVertexLocation): GoogleGenAI {
    let instance = this.genAIInstances.get(location);
    if (!instance) {
      if (!this.projectId) {
        throw new Error("VERTEX_AI_PROJECT_ID or GOOGLE_CLOUD_PROJECT is required.");
      }
      instance = new GoogleGenAI({
        vertexai: true,
        project: this.projectId,
        location
      });
      this.genAIInstances.set(location, instance);
    }
    return instance;
  }

  async generateText(request: GenerateTextRequest): Promise<GenerateTextResponse> {
    const modelId = this.modelNames[request.model];
    const location = getLocationForModel(modelId);
    const generationConfig = {
      temperature: request.temperature ?? 0.2,
      maxOutputTokens: request.maxOutputTokens ?? 4096
    };

    if (shouldUseGenAI(modelId)) {
      const genAI = this.getGenAI(location);
      const result = await genAI.models.generateContent({
        model: modelId,
        contents: [{ role: "user", parts: [{ text: request.prompt }] }],
        config: generationConfig
      });
      const text = result.text ?? "";
      if (!text) throw new Error(`Vertex AI (${modelId}) returned an empty response.`);
      const usage = result.usageMetadata;
      return {
        text: text.trim(),
        model: modelId,
        ...(usage?.promptTokenCount !== undefined ? { inputTokens: usage.promptTokenCount } : {}),
        ...(usage?.candidatesTokenCount !== undefined ? { outputTokens: usage.candidatesTokenCount } : {})
      };
    }

    const vertexAI = this.getVertexAI(location);
    const generativeModel = vertexAI.getGenerativeModel({ model: modelId, generationConfig });
    const result = await generativeModel.generateContent({
      contents: [{ role: "user", parts: [{ text: request.prompt }] }]
    });
    const response = result.response;
    const text = response.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim() ?? "";
    if (!text) throw new Error(`Vertex AI (${modelId}) returned an empty response.`);
    const usage = response.usageMetadata;
    return {
      text,
      model: modelId,
      ...(usage?.promptTokenCount !== undefined ? { inputTokens: usage.promptTokenCount } : {}),
      ...(usage?.candidatesTokenCount !== undefined ? { outputTokens: usage.candidatesTokenCount } : {})
    };
  }
}
