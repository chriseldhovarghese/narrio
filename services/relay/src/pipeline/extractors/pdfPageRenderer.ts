import type { OcrPageInput } from "./ocr.js";

export interface PdfPageRenderOptions {
  scale?: number;
  firstPage?: number;
  lastPage?: number;
}

export interface PdfPageRenderer {
  renderPages(input: Uint8Array, options?: PdfPageRenderOptions): Promise<OcrPageInput[]>;
}

interface PdfJsViewport {
  width: number;
  height: number;
}

interface PdfJsPage {
  pageNumber: number;
  getViewport(options: { scale: number }): PdfJsViewport;
  render(options: {
    canvasContext: unknown;
    viewport: PdfJsViewport;
    canvasFactory?: unknown;
  }): { promise: Promise<void> };
  cleanup(): void;
}

interface PdfJsDocument {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfJsPage>;
  destroy(): Promise<void>;
}

interface PdfJsLoadingTask {
  promise: Promise<PdfJsDocument>;
}

interface PdfJsModule {
  getDocument(options: {
    data: Uint8Array;
    disableFontFace?: boolean;
    useSystemFonts?: boolean;
    isEvalSupported?: boolean;
    standardFontDataUrl?: string;
  }): PdfJsLoadingTask;
}

export interface CanvasContext {
  readonly canvas: CanvasLike;
}

export interface CanvasLike {
  width: number;
  height: number;
  toBuffer?(mimeType?: string): Buffer;
  encode?(format: string): Promise<Buffer>;
}

export interface CanvasFactory {
  create(width: number, height: number): { canvas: CanvasLike; context: CanvasContext };
  reset(target: { canvas: CanvasLike; context: CanvasContext }, width: number, height: number): void;
  destroy(target: { canvas: CanvasLike; context: CanvasContext }): void;
}

export interface PdfJsPageRendererOptions {
  /** Optional override that returns the loaded pdfjs-dist module (used for tests/DI). */
  importPdfJs?: () => Promise<unknown>;
  /** Optional override that returns a canvas factory (used for tests/DI). */
  createCanvasFactory?: () => Promise<CanvasFactory>;
  /** Optional override for converting a finished canvas to PNG bytes. */
  encodeCanvas?: (canvas: CanvasLike) => Promise<Uint8Array>;
  /** DPI relative to PDF default 72dpi. Default 200dpi (scale 2.78) yields good OCR accuracy without blowing memory. */
  defaultDpi?: number;
}

export function createPdfJsPageRenderer(options: PdfJsPageRendererOptions = {}): PdfPageRenderer {
  return {
    async renderPages(input, renderOptions = {}) {
      const pdfjs = await loadPdfJs(options.importPdfJs);
      const canvasFactory = await (options.createCanvasFactory
        ? options.createCanvasFactory()
        : loadDefaultCanvasFactory());
      const encode = options.encodeCanvas ?? defaultEncodeCanvas;
      const defaultDpi = options.defaultDpi ?? 200;
      const scale = renderOptions.scale ?? defaultDpi / 72;

      const loadingTask = pdfjs.getDocument({
        data: input,
        disableFontFace: true,
        useSystemFonts: false,
        isEvalSupported: false
      });
      const document = await loadingTask.promise;
      try {
        const firstPage = Math.max(1, renderOptions.firstPage ?? 1);
        const lastPage = Math.min(document.numPages, renderOptions.lastPage ?? document.numPages);
        const pages: OcrPageInput[] = [];

        for (let pageNumber = firstPage; pageNumber <= lastPage; pageNumber += 1) {
          const page = await document.getPage(pageNumber);
          try {
            const viewport = page.getViewport({ scale });
            const target = canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
            try {
              await page.render({
                canvasContext: target.context,
                viewport,
                canvasFactory
              }).promise;
              const content = await encode(target.canvas);
              pages.push({
                pageNumber,
                content,
                mimeType: "image/png"
              });
            } finally {
              canvasFactory.destroy(target);
            }
          } finally {
            page.cleanup();
          }
        }

        return pages;
      } finally {
        await document.destroy();
      }
    }
  };
}

export function createUnavailablePdfPageRenderer(): PdfPageRenderer {
  return {
    async renderPages() {
      throw new Error(
        "PDF page renderer is not configured. Provide a renderer (e.g. createPdfJsPageRenderer) before processing scanned PDFs."
      );
    }
  };
}

async function loadPdfJs(importPdfJs?: () => Promise<unknown>): Promise<PdfJsModule> {
  const loaded = importPdfJs
    ? await importPdfJs()
    : await dynamicImport("pdfjs-dist/legacy/build/pdf.mjs");

  const module = loaded as PdfJsModule & { default?: PdfJsModule };
  const candidate = typeof module.getDocument === "function" ? module : module.default;

  if (!candidate || typeof candidate.getDocument !== "function") {
    throw new Error("pdfjs-dist did not expose getDocument.");
  }

  return candidate;
}

async function loadDefaultCanvasFactory(): Promise<CanvasFactory> {
  const loaded = (await dynamicImport("@napi-rs/canvas")) as {
    createCanvas?: (width: number, height: number) => CanvasLike & { getContext(type: "2d"): CanvasContext };
  };

  if (typeof loaded.createCanvas !== "function") {
    throw new Error("@napi-rs/canvas did not expose createCanvas. Install it or pass a custom canvasFactory.");
  }

  const create = loaded.createCanvas;
  return {
    create(width, height) {
      const canvas = create(width, height);
      const context = canvas.getContext("2d");
      return { canvas, context };
    },
    reset(target, width, height) {
      target.canvas.width = width;
      target.canvas.height = height;
    },
    destroy(target) {
      target.canvas.width = 0;
      target.canvas.height = 0;
    }
  };
}

async function defaultEncodeCanvas(canvas: CanvasLike): Promise<Uint8Array> {
  if (typeof canvas.encode === "function") {
    return new Uint8Array(await canvas.encode("png"));
  }

  if (typeof canvas.toBuffer === "function") {
    return new Uint8Array(canvas.toBuffer("image/png"));
  }

  throw new Error("Canvas does not expose encode() or toBuffer(); provide encodeCanvas in renderer options.");
}

async function dynamicImport(specifier: string): Promise<unknown> {
  const importer = new Function("specifier", "return import(specifier)") as (value: string) => Promise<unknown>;
  return importer(specifier);
}
