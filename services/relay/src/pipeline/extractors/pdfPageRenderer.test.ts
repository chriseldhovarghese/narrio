import { describe, expect, it } from "vitest";
import {
  createPdfJsPageRenderer,
  createUnavailablePdfPageRenderer,
  type CanvasFactory,
  type CanvasLike,
  type CanvasContext
} from "./pdfPageRenderer.js";

describe("createUnavailablePdfPageRenderer", () => {
  it("throws an actionable error when invoked", async () => {
    const renderer = createUnavailablePdfPageRenderer();
    await expect(renderer.renderPages(new Uint8Array([1]))).rejects.toThrow(/not configured/u);
  });
});

describe("createPdfJsPageRenderer", () => {
  it("renders each page through the injected pdfjs module and canvas factory", async () => {
    const rendered: Array<{ pageNumber: number; width: number; height: number }> = [];
    const importPdfJs = async () => ({
      getDocument(options: { data: Uint8Array }) {
        expect(options.data).toEqual(new Uint8Array([1, 2, 3]));
        return {
          promise: Promise.resolve({
            numPages: 2,
            async getPage(pageNumber: number) {
              return {
                pageNumber,
                getViewport({ scale }: { scale: number }) {
                  return { width: 100 * scale, height: 50 * scale };
                },
                render({ viewport }: { viewport: { width: number; height: number } }) {
                  rendered.push({
                    pageNumber,
                    width: Math.ceil(viewport.width),
                    height: Math.ceil(viewport.height)
                  });
                  return { promise: Promise.resolve() };
                },
                cleanup() {}
              };
            },
            async destroy() {}
          })
        };
      }
    });

    const canvasFactory = createFakeCanvasFactory();
    const renderer = createPdfJsPageRenderer({
      importPdfJs,
      createCanvasFactory: async () => canvasFactory,
      encodeCanvas: async (canvas) => new Uint8Array([canvas.width & 0xff, canvas.height & 0xff])
    });

    const pages = await renderer.renderPages(new Uint8Array([1, 2, 3]), { scale: 1 });

    expect(pages).toHaveLength(2);
    expect(pages[0]?.pageNumber).toBe(1);
    expect(pages[0]?.mimeType).toBe("image/png");
    expect(pages[0]?.content).toEqual(new Uint8Array([100, 50]));
    expect(rendered).toEqual([
      { pageNumber: 1, width: 100, height: 50 },
      { pageNumber: 2, width: 100, height: 50 }
    ]);
  });

  it("respects firstPage and lastPage bounds", async () => {
    const pagesRendered: number[] = [];
    const importPdfJs = async () => ({
      getDocument() {
        return {
          promise: Promise.resolve({
            numPages: 5,
            async getPage(pageNumber: number) {
              pagesRendered.push(pageNumber);
              return {
                pageNumber,
                getViewport() {
                  return { width: 10, height: 10 };
                },
                render() {
                  return { promise: Promise.resolve() };
                },
                cleanup() {}
              };
            },
            async destroy() {}
          })
        };
      }
    });

    const renderer = createPdfJsPageRenderer({
      importPdfJs,
      createCanvasFactory: async () => createFakeCanvasFactory(),
      encodeCanvas: async () => new Uint8Array([0])
    });

    const pages = await renderer.renderPages(new Uint8Array([0]), { firstPage: 2, lastPage: 4 });

    expect(pages.map((page) => page.pageNumber)).toEqual([2, 3, 4]);
    expect(pagesRendered).toEqual([2, 3, 4]);
  });

  it("throws when pdfjs-dist does not expose getDocument", async () => {
    const renderer = createPdfJsPageRenderer({
      importPdfJs: async () => ({})
    });
    await expect(renderer.renderPages(new Uint8Array([1]))).rejects.toThrow(/getDocument/u);
  });
});

function createFakeCanvasFactory(): CanvasFactory {
  return {
    create(width, height) {
      const canvas: CanvasLike = {
        width,
        height,
        async encode() {
          return Buffer.from([width & 0xff, height & 0xff]);
        }
      };
      const context: CanvasContext = { canvas };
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
