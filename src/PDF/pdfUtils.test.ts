import { readFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFRef,
  decodePDFRawStream,
  degrees,
} from "pdf-lib";

import {
  addTextToPage,
  applyAnnotationsToPdf,
  applyPageAction,
  deletePages,
  extractPages,
  findUnsupportedCharacters,
  pageFrame,
  setUnicodeFontLoader,
  type PdfAnnotation,
  movePagesTo,
  parsePageRanges,
  getPageCount,
  highlightPageText,
  isPdfFile,
  mergePdfs,
  movePageTo,
  rotatePages,
  splitPdfByRanges,
  splitPdfIntoPages,
} from "./pdfUtils";
import { updateThumbnailSelection } from "./pageSelection";

describe("thumbnail selection", () => {
  it("selects a single page and uses it as the range anchor", () => {
    const result = updateThumbnailSelection(new Set([1, 3]), 4, 1, {
      shiftKey: false,
      additive: false,
    });

    expect([...result.selectedPages]).toEqual([4]);
    expect(result.anchorPageNumber).toBe(4);
  });

  it("toggles pages with additive selection", () => {
    const selected = updateThumbnailSelection(new Set([2, 4]), 2, 4, {
      shiftKey: false,
      additive: true,
    });

    expect([...selected.selectedPages]).toEqual([4]);
    expect(selected.anchorPageNumber).toBe(2);
  });

  it("selects an inclusive range from the anchor in either direction", () => {
    const result = updateThumbnailSelection(new Set([1]), 2, 4, {
      shiftKey: true,
      additive: false,
    });

    expect([...result.selectedPages]).toEqual([2, 3, 4]);
    expect(result.anchorPageNumber).toBe(4);
  });

  it("adds a range to the existing selection with Shift and Ctrl/Cmd", () => {
    const result = updateThumbnailSelection(new Set([1, 5]), 3, 2, {
      shiftKey: true,
      additive: true,
    });

    expect([...result.selectedPages]).toEqual([1, 5, 2, 3]);
  });
});

async function createPdf(pageCount: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let index = 0; index < pageCount; index += 1) {
    pdf.addPage([300 + index, 400 + index]);
  }
  return pdf.save();
}

describe("pdfUtils", () => {
  it("detects PDF paths case-insensitively", () => {
    expect(isPdfFile("documento.PDF")).toBe(true);
    expect(isPdfFile("documento.txt")).toBe(false);
  });

  it("removes a page without allowing a document with zero pages", async () => {
    const source = await createPdf(2);
    const result = await applyPageAction(source, "delete", 2);

    expect(getPageCount(await PDFDocument.load(result))).toBe(1);
    await expect(applyPageAction(result, "delete", 1)).rejects.toThrow(
      "El PDF debe conservar al menos una página."
    );
  });

  it("moves pages and rejects invalid page numbers", async () => {
    const source = await createPdf(3);
    const moved = await movePageTo(source, 1, 3);
    const movedPdf = await PDFDocument.load(moved);

    expect(movedPdf.getPage(0).getWidth()).toBe(301);
    expect(movedPdf.getPage(2).getWidth()).toBe(300);
    await expect(movePageTo(source, 0, 2)).rejects.toThrow(
      "La página de origen o destino no es válida."
    );
  });

  it("keeps metadata, form fields and bookmarks when pages are moved", async () => {
    const pdf = await PDFDocument.create();
    pdf.setTitle("Informe anual");
    for (let page = 0; page < 3; page += 1) pdf.addPage([300 + page, 400]);
    pdf.getForm().createTextField("nombre").addToPage(pdf.getPage(0));
    pdf.catalog.set(
      PDFName.of("Outlines"),
      pdf.context.register(pdf.context.obj({ Type: "Outlines", Count: 0 }))
    );
    const source = await pdf.save();

    for (const moved of [
      await applyPageAction(source, "move-down", 1),
      await movePagesTo(source, [1], 3),
    ]) {
      const result = await PDFDocument.load(moved);
      expect(result.getTitle()).toBe("Informe anual");
      expect(result.getForm().getFields().map((field) => field.getName())).toEqual(["nombre"]);
      expect(result.catalog.has(PDFName.of("Outlines"))).toBe(true);
    }
  });

  it("keeps attributes inherited from nested page tree nodes when reordering", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([300, 400]);
    pdf.addPage([500, 600]);
    const [first, second] = pdf.getPages();
    // La primera página hereda su tamaño de un nodo intermedio del árbol.
    const rootRef = pdf.catalog.get(PDFName.of("Pages")) as PDFRef;
    const middleRef = pdf.context.register(pdf.context.obj({
      Type: "Pages",
      Parent: rootRef,
      Kids: [first.ref],
      Count: 1,
      MediaBox: [0, 0, 300, 400],
    }));
    first.node.delete(PDFName.of("MediaBox"));
    first.node.setParent(middleRef);
    pdf.catalog.Pages().set(PDFName.of("Kids"), pdf.context.obj([middleRef, second.ref]));
    const source = await pdf.save();

    const moved = await PDFDocument.load(await movePagesTo(source, [1], 2));

    expect(moved.getPages().map((page) => [page.getWidth(), page.getHeight()]))
      .toEqual([[500, 600], [300, 400]]);
  });

  it("moves selected pages together while preserving their order", async () => {
    const source = await createPdf(5);
    const moved = await movePagesTo(source, [2, 4], 5);
    const pdf = await PDFDocument.load(moved);

    expect(pdf.getPages().map((page) => page.getWidth())).toEqual([300, 302, 304, 301, 303]);
    await expect(movePagesTo(source, [0], 2)).rejects.toThrow(
      "La selección contiene páginas no válidas."
    );
  });

  it("deletes selected pages in one operation and preserves one page", async () => {
    const source = await createPdf(4);
    const deleted = await deletePages(source, [2, 4]);
    const pdf = await PDFDocument.load(deleted);

    expect(pdf.getPages().map((page) => page.getWidth())).toEqual([300, 302]);
    await expect(deletePages(source, [1, 2, 3, 4])).rejects.toThrow(
      "El PDF debe conservar al menos una página."
    );
  });

  it("extracts selected pages in document order", async () => {
    const source = await createPdf(4);
    const extracted = await extractPages(source, [4, 2]);
    const pdf = await PDFDocument.load(extracted);

    expect(pdf.getPages().map((page) => page.getWidth())).toEqual([301, 303]);
  });

  it("parses and validates page ranges", () => {
    expect(parsePageRanges("1-3, 5, 7-8", 8)).toEqual([
      { start: 1, end: 3 },
      { start: 5, end: 5 },
      { start: 7, end: 8 },
    ]);
    expect(() => parsePageRanges("1-3, 3-4", 8)).toThrow("aparece en más de un rango");
    expect(() => parsePageRanges("4-2", 8)).toThrow("debe ir de menor a mayor");
    expect(() => parsePageRanges("1, 9", 8)).toThrow("entre 1 y 8");
  });

  it("splits PDFs by ranges or into one file per page", async () => {
    const source = await createPdf(4);
    const parts = await splitPdfByRanges(source, parsePageRanges("1-2, 4", 4));
    expect(await Promise.all(parts.map(async (part) =>
      getPageCount(await PDFDocument.load(part))
    ))).toEqual([2, 1]);

    const pages = await splitPdfIntoPages(source);
    expect(await Promise.all(pages.map(async (page) =>
      getPageCount(await PDFDocument.load(page))
    ))).toEqual([1, 1, 1, 1]);
  });

  it("merges PDFs and reports progress for each input", async () => {
    const progress: Array<[number, number]> = [];
    const result = await mergePdfs(
      [
        { bytes: await createPdf(1), name: "uno.pdf" },
        { bytes: await createPdf(2), name: "dos.pdf" },
      ],
      (current, total) => progress.push([current, total])
    );

    expect(getPageCount(await PDFDocument.load(result))).toBe(3);
    expect(progress).toEqual([[1, 2], [2, 2]]);
  });

  it("rotates a page without changing the page count", async () => {
    const source = await createPdf(1);
    const result = await applyPageAction(source, "rotate-right", 1);
    const pdf = await PDFDocument.load(result);

    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getRotation().angle).toBe(90);
  });

  it("rotates multiple selected pages in one PDF operation", async () => {
    const source = await createPdf(4);
    const result = await rotatePages(source, [4, 2, 2], "left");
    const pdf = await PDFDocument.load(result);

    expect(pdf.getPages().map((page) => page.getRotation().angle)).toEqual([0, -90, 0, -90]);
  });

  it("rejects empty or invalid page selections when rotating", async () => {
    const source = await createPdf(2);

    await expect(rotatePages(source, [], "right")).rejects.toThrow(
      "La selección contiene páginas no válidas."
    );
    await expect(rotatePages(source, [1, 3], "right")).rejects.toThrow(
      "La selección contiene páginas no válidas."
    );
  });

  it("applies text and highlight annotations to the output PDF", async () => {
    const source = await createPdf(1);
    const annotated = await applyAnnotationsToPdf(source, [
      {
        id: "text-1",
        kind: "text",
        pageNumber: 1,
        x: 0.1,
        y: 0.1,
        width: 0.3,
        height: 0.08,
        text: "Texto de prueba",
      },
      {
        id: "highlight-1",
        kind: "highlight",
        pageNumber: 1,
        x: 0.1,
        y: 0.2,
        width: 0.3,
        height: 0.05,
      },
    ]);

    expect(getPageCount(await PDFDocument.load(annotated))).toBe(1);
  });

  it("adds text and highlights selected page areas", async () => {
    const source = await createPdf(1);
    const withText = await addTextToPage(source, 1, 0.1, 0.2, "Texto agregado");
    const withHighlight = await highlightPageText(withText, 1, [
      { x: 0.1, y: 0.3, width: 0.25, height: 0.04 },
    ]);

    expect(getPageCount(await PDFDocument.load(withHighlight))).toBe(1);
  });
});

describe("page frame (vista girada y recortada → espacio del PDF)", () => {
  async function pageWith(rotation: number, cropBox?: [number, number, number, number]) {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([600, 800]);
    page.setRotation(degrees(rotation));
    if (cropBox) page.setCropBox(...cropBox);
    return page;
  }

  it("maps the visible top-left corner for every rotation", async () => {
    // Esquina superior izquierda de lo que se ve en pantalla.
    expect(pageFrame(await pageWith(0)).toPdf(0, 0)).toEqual({ x: 0, y: 800 });
    expect(pageFrame(await pageWith(90)).toPdf(0, 0)).toEqual({ x: 0, y: 0 });
    expect(pageFrame(await pageWith(180)).toPdf(0, 0)).toEqual({ x: 600, y: 0 });
    expect(pageFrame(await pageWith(270)).toPdf(0, 0)).toEqual({ x: 600, y: 800 });
    expect(pageFrame(await pageWith(-90)).rotation).toBe(270);
  });

  it("swaps the visible size on pages turned a quarter", async () => {
    const frame = pageFrame(await pageWith(90));
    expect(frame.displayWidth).toBe(800);
    expect(frame.displayHeight).toBe(600);
    // Moverse a la derecha en pantalla sube por el borde izquierdo del PDF.
    expect(frame.toPdf(1, 0)).toEqual({ x: 0, y: 800 });
  });

  it("uses the crop box that the viewer shows", async () => {
    const frame = pageFrame(await pageWith(0, [50, 100, 400, 500]));
    expect(frame.displayWidth).toBe(400);
    expect(frame.toPdf(0, 0)).toEqual({ x: 50, y: 600 });
    expect(frame.toPdf(1, 1)).toEqual({ x: 450, y: 100 });
  });

  it("places a highlight where it is seen on a rotated page", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([600, 800]).setRotation(degrees(90));
    const annotated = await applyAnnotationsToPdf(await pdf.save(), [{
      id: "h", kind: "highlight", pageNumber: 1, x: 0, y: 0, width: 0.25, height: 0.5,
    }]);
    const loaded = await PDFDocument.load(annotated);
    const contents = loaded.getPage(0).node.Contents();
    const streams = contents instanceof PDFArray
      ? contents.asArray().map((item) => loaded.context.lookup(item))
      : [contents];
    const content = streams
      .map((stream) => new TextDecoder().decode(decodePDFRawStream(stream as PDFRawStream).decode()))
      .join("\n");
    // Vista: 800×600; arriba a la izquierda, 200 de ancho y 300 de alto.
    // En el PDF sin girar: origen (0, 0), 300 de ancho (eje v) y 200 de alto (eje u).
    expect(content).toContain("1 0 0 1 0 0 cm");
    expect(content).toContain("300 200 l");
  });
});

describe("text outside WinAnsi", () => {
  const fontPath = path.resolve("node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf");
  const diskLoader = async () => new Uint8Array(await readFile(fontPath));

  beforeEach(() => setUnicodeFontLoader(diskLoader));

  function textAnnotation(text: string): PdfAnnotation {
    return { id: "t", kind: "text", pageNumber: 1, x: 0.1, y: 0.1, width: 0.5, height: 0.04, text };
  }

  async function embeddedFontNames(bytes: Uint8Array): Promise<string[]> {
    const pdf = await PDFDocument.load(bytes);
    return pdf.context.enumerateIndirectObjects()
      .map(([, object]) => object)
      .filter((object): object is PDFDict => object instanceof PDFDict
        && object.get(PDFName.of("Type")) === PDFName.of("Font"))
      .map((font) => String(font.get(PDFName.of("BaseFont"))));
  }

  it("only reports characters that neither font can draw", async () => {
    expect(await findUnsupportedCharacters("Año ñandú €")).toEqual([]);
    expect(await findUnsupportedCharacters("a → b ≥ c Ωmega Привет ő")).toEqual([]);
    expect(await findUnsupportedCharacters("listo 😀")).toEqual(["😀"]);
  });

  it("embeds a subset of the Unicode font for text Helvetica cannot draw", async () => {
    const annotated = await applyAnnotationsToPdf(await createPdf(1), [textAnnotation("Flecha → y Ωmega")]);
    const fonts = await embeddedFontNames(annotated);

    expect(fonts.some((name) => name.includes("LiberationSans"))).toBe(true);
    // Solo los caracteres usados: muy por debajo de los ~400 KB de la fuente.
    expect(annotated.length).toBeLessThan(60_000);
  });

  it("keeps using Helvetica when it covers the text", async () => {
    const annotated = await applyAnnotationsToPdf(await createPdf(1), [textAnnotation("Año ñandú €")]);
    const fonts = await embeddedFontNames(annotated);

    expect(fonts).toEqual(["/Helvetica"]);
  });

  it("still saves when the Unicode font cannot be loaded", async () => {
    setUnicodeFontLoader(async () => { throw new Error("sin red"); });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const annotated = await applyAnnotationsToPdf(await createPdf(1), [textAnnotation("Flecha → y ő")]);

    expect(getPageCount(await PDFDocument.load(annotated))).toBe(1);
    expect(await embeddedFontNames(annotated)).toEqual(["/Helvetica"]);
  });
});
