import {
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRef,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import fontkit, { type Font } from "@pdf-lib/fontkit";
import { pdfjs } from "react-pdf";

export type PdfCompressionLevel = "extreme" | "recommended" | "low";

const compressionSettings: Record<PdfCompressionLevel, { dpi: number; quality: number }> = {
  extreme: { dpi: 72, quality: 0.35 },
  recommended: { dpi: 120, quality: 0.65 },
  low: { dpi: 180, quality: 0.85 },
};

export type PageAction =
  | "rotate-left"
  | "rotate-right"
  | "move-up"
  | "move-down"
  | "delete";

export type RotationDirection = "left" | "right";
export type PageImageFormat = "png" | "jpg";

export interface PageRange {
  start: number;
  end: number;
}

export interface ExportedPageImage {
  pageNumber: number;
  bytes: Uint8Array;
}

export async function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(bytes);
}

/**
 * Obtiene la cantidad de páginas de un PDF.
 */
export function getPageCount(pdf: PDFDocument): number {
  return pdf.getPageCount();
}

/**
 * Elimina una página del PDF.
 */
export function removePage(
  pdf: PDFDocument,
  pageIndex: number
): void {
  if (
    pageIndex >= 0 &&
    pageIndex < pdf.getPageCount()
  ) {
    pdf.removePage(pageIndex);
  }
}

/**
 * Rota una página del PDF.
 *
 * @param pageIndex Índice de la página empezando en 0.
 * @param rotation Grados de rotación.
 */
export function rotatePage(
  pdf: PDFDocument,
  pageIndex: number,
  rotation: number
): void {
  if (
    pageIndex >= 0 &&
    pageIndex < pdf.getPageCount()
  ) {
    const page = pdf.getPage(pageIndex);
    const currentRotation = page.getRotation().angle;

    page.setRotation(
      degrees(currentRotation + rotation)
    );
  }
}

/**
 * Reordena las páginas de un PDF.
 *
 * Ejemplo:
 * [0, 2, 1]
 *
 * significa:
 * Página 1 → Página 1
 * Página 2 → Página 3
 * Página 3 → Página 2
 *
 * Se reordena dentro del mismo documento (no se copian las páginas a uno
 * nuevo) para conservar lo que pertenece al documento: metadatos, campos de
 * formulario, marcadores y enlaces internos.
 */
export async function reorderPages(
  pdf: PDFDocument,
  newOrder: number[]
): Promise<PDFDocument> {
  const pages = pdf.getPages();
  if (
    newOrder.length !== pages.length
    || new Set(newOrder).size !== pages.length
    || newOrder.some((index) => !Number.isInteger(index) || index < 0 || index >= pages.length)
  ) {
    throw new Error("El nuevo orden de páginas no es válido.");
  }

  const rootRef = pdf.catalog.get(PDFName.of("Pages"));
  if (!(rootRef instanceof PDFRef)) throw new Error("El PDF no tiene un árbol de páginas válido.");
  const root = pdf.catalog.Pages();

  // Las páginas pasan a colgar directamente de la raíz. Los atributos que
  // heredaban de nodos intermedios se copian a cada página para no perderlos.
  const inheritable = ["Resources", "MediaBox", "CropBox", "Rotate"].map((key) => PDFName.of(key));
  const kids = newOrder.map((index) => {
    const page = pages[index];
    for (const key of inheritable) {
      if (!page.node.has(key)) {
        const value = page.node.getInheritableAttribute(key);
        if (value) page.node.set(key, value);
      }
    }
    page.node.setParent(rootRef);
    return page.ref;
  });

  root.set(PDFName.of("Kids"), pdf.context.obj(kids));
  root.set(PDFName.of("Count"), PDFNumber.of(kids.length));
  return pdf;
}

export async function movePageTo(
  bytes: Uint8Array,
  fromPageNumber: number,
  toPageNumber: number
): Promise<Uint8Array> {
  const pdf = await loadPdf(bytes);
  const pageCount = pdf.getPageCount();
  if (
    !Number.isInteger(fromPageNumber)
    || !Number.isInteger(toPageNumber)
    || fromPageNumber < 1
    || fromPageNumber > pageCount
    || toPageNumber < 1
    || toPageNumber > pageCount
  ) {
    throw new Error("La página de origen o destino no es válida.");
  }
  return movePagesTo(bytes, [fromPageNumber], toPageNumber);
}

function validatePageNumbers(pageNumbers: number[], pageCount: number): number[] {
  const uniquePageNumbers = [...new Set(pageNumbers)];
  if (
    uniquePageNumbers.length === 0
    || uniquePageNumbers.some((pageNumber) =>
      !Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pageCount
    )
  ) {
    throw new Error("La selección contiene páginas no válidas.");
  }
  return uniquePageNumbers.sort((left, right) => left - right);
}

export async function movePagesTo(
  bytes: Uint8Array,
  pageNumbers: number[],
  targetPageNumber: number
): Promise<Uint8Array> {
  const pdf = await loadPdf(bytes);
  const pageCount = pdf.getPageCount();
  if (
    !Number.isInteger(targetPageNumber)
    || targetPageNumber < 1
    || targetPageNumber > pageCount
  ) {
    throw new Error("La posición de destino no es válida.");
  }
  const selectedPageNumbers = validatePageNumbers(pageNumbers, pageCount);
  if (selectedPageNumbers.includes(targetPageNumber)) return bytes;

  const pageIndices = pdf.getPages().map((_, index) => index);
  const selectedIndices = new Set(selectedPageNumbers.map((pageNumber) => pageNumber - 1));
  const selectedInOrder = pageIndices.filter((index) => selectedIndices.has(index));
  const remaining = pageIndices.filter((index) => !selectedIndices.has(index));
  remaining.splice(Math.min(targetPageNumber - 1, remaining.length), 0, ...selectedInOrder);

  return savePdf(await reorderPages(pdf, remaining));
}

/**
 * Exporta el PDF modificado como bytes.
 */
export async function savePdf(
  pdf: PDFDocument,
  options?: Parameters<PDFDocument["save"]>[0]
): Promise<Uint8Array> {
  return pdf.save(options);
}

export async function applyPageAction(
  bytes: Uint8Array,
  action: PageAction,
  pageNumber: number
): Promise<Uint8Array> {
  const pdf = await loadPdf(bytes);
  const pageIndex = pageNumber - 1;

  if (action === "delete") {
    if (pdf.getPageCount() <= 1) {
      throw new Error("El PDF debe conservar al menos una página.");
    }

    removePage(pdf, pageIndex);
    return savePdf(pdf);
  }

  if (action === "rotate-left" || action === "rotate-right") {
    rotatePage(pdf, pageIndex, action === "rotate-left" ? -90 : 90);
    return savePdf(pdf);
  }

  const targetIndex = pageIndex + (action === "move-up" ? -1 : 1);
  if (targetIndex < 0 || targetIndex >= pdf.getPageCount()) {
    return bytes;
  }

  const order = Array.from({ length: pdf.getPageCount() }, (_, index) => index);
  [order[pageIndex], order[targetIndex]] = [order[targetIndex], order[pageIndex]];

  const reordered = await reorderPages(pdf, order);
  return savePdf(reordered);
}

export async function rotatePages(
  bytes: Uint8Array,
  pageNumbers: number[],
  direction: RotationDirection
): Promise<Uint8Array> {
  const pdf = await loadPdf(bytes);
  const uniquePageNumbers = validatePageNumbers(pageNumbers, pdf.getPageCount());
  const rotation = direction === "left" ? -90 : 90;
  for (const pageNumber of uniquePageNumbers) {
    rotatePage(pdf, pageNumber - 1, rotation);
  }
  return savePdf(pdf);
}

export async function deletePages(
  bytes: Uint8Array,
  pageNumbers: number[]
): Promise<Uint8Array> {
  const pdf = await loadPdf(bytes);
  const selectedPageNumbers = validatePageNumbers(pageNumbers, pdf.getPageCount());
  if (selectedPageNumbers.length >= pdf.getPageCount()) {
    throw new Error("El PDF debe conservar al menos una página.");
  }
  for (const pageNumber of selectedPageNumbers.sort((left, right) => right - left)) {
    pdf.removePage(pageNumber - 1);
  }
  return savePdf(pdf);
}

export async function extractPages(
  bytes: Uint8Array,
  pageNumbers: number[]
): Promise<Uint8Array> {
  const source = await loadPdf(bytes);
  const selectedPageNumbers = validatePageNumbers(pageNumbers, source.getPageCount());
  const extracted = await PDFDocument.create();
  const pages = await extracted.copyPages(
    source,
    selectedPageNumbers.map((pageNumber) => pageNumber - 1)
  );
  pages.forEach((page) => extracted.addPage(page));
  return savePdf(extracted, { useObjectStreams: true });
}

export function parsePageRanges(value: string, pageCount: number): PageRange[] {
  const parts = value.split(",");
  if (!value.trim() || parts.some((part) => !part.trim())) {
    throw new Error("Escribe uno o más rangos, por ejemplo: 1-3, 5.");
  }

  const seenPages = new Set<number>();
  return parts.map((part) => {
    const match = part.trim().match(/^(\d+)\s*(?:-\s*(\d+))?$/);
    if (!match) throw new Error(`El rango "${part.trim()}" no es válido.`);
    const start = Number(match[1]);
    const end = Number(match[2] || match[1]);
    if (start > end) throw new Error(`El rango "${part.trim()}" debe ir de menor a mayor.`);
    if (start < 1 || end > pageCount) {
      throw new Error(`Las páginas deben estar entre 1 y ${pageCount}.`);
    }
    for (let pageNumber = start; pageNumber <= end; pageNumber += 1) {
      if (seenPages.has(pageNumber)) {
        throw new Error(`La página ${pageNumber} aparece en más de un rango.`);
      }
      seenPages.add(pageNumber);
    }
    return { start, end };
  });
}

export async function splitPdfByRanges(
  bytes: Uint8Array,
  ranges: PageRange[]
): Promise<Uint8Array[]> {
  const source = await loadPdf(bytes);
  const pageCount = source.getPageCount();
  return Promise.all(ranges.map(async ({ start, end }) => {
    const pageNumbers = validatePageNumbers(
      Array.from({ length: end - start + 1 }, (_, index) => start + index),
      pageCount
    );
    const part = await PDFDocument.create();
    const pages = await part.copyPages(source, pageNumbers.map((pageNumber) => pageNumber - 1));
    pages.forEach((page) => part.addPage(page));
    return savePdf(part, { useObjectStreams: true });
  }));
}

export async function splitPdfIntoPages(bytes: Uint8Array): Promise<Uint8Array[]> {
  const source = await loadPdf(bytes);
  return splitPdfByRanges(
    bytes,
    Array.from({ length: source.getPageCount() }, (_, index) => ({
      start: index + 1,
      end: index + 1,
    }))
  );
}

export async function exportPagesAsImages(
  bytes: Uint8Array,
  pageNumbers: number[],
  format: PageImageFormat,
  onProgress?: (current: number, total: number) => void
): Promise<ExportedPageImage[]> {
  const loadingTask = pdfjs.getDocument({ data: Uint8Array.from(bytes) });
  try {
    const source = await loadingTask.promise;
    const selectedPageNumbers = validatePageNumbers(pageNumbers, source.numPages);
    const mimeType = format === "png" ? "image/png" : "image/jpeg";
    const images: ExportedPageImage[] = [];

    for (const [index, pageNumber] of selectedPageNumbers.entries()) {
      const page = await source.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(2, Math.sqrt(16_000_000 / (baseViewport.width * baseViewport.height)));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d", { alpha: format === "png" });
      if (!context) throw new Error(`No se pudo preparar la página ${pageNumber} como imagen.`);

      try {
        if (format === "jpg") {
          context.fillStyle = "#fff";
          context.fillRect(0, 0, canvas.width, canvas.height);
        }
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (result) => result
              ? resolve(result)
              : reject(new Error(`No se pudo exportar la página ${pageNumber} como imagen.`)),
            mimeType,
            format === "jpg" ? 0.92 : undefined
          );
        });
        images.push({ pageNumber, bytes: new Uint8Array(await blob.arrayBuffer()) });
      } finally {
        page.cleanup();
        canvas.width = 0;
        canvas.height = 0;
      }
      onProgress?.(index + 1, selectedPageNumbers.length);
    }

    return images;
  } finally {
    await loadingTask.destroy();
  }
}

export async function mergePdfs(
  documents: { bytes: Uint8Array; name: string }[],
  onProgress?: (current: number, total: number) => void
): Promise<Uint8Array> {
  const merged = await PDFDocument.create();

  for (const [index, document] of documents.entries()) {
    try {
      const source = await loadPdf(document.bytes);
      const pages = await merged.copyPages(source, source.getPageIndices());
      pages.forEach((page) => merged.addPage(page));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`No se pudo procesar "${document.name}": ${message}`);
    }
    onProgress?.(index + 1, documents.length);
  }

  return savePdf(merged, { useObjectStreams: true });
}

export async function compressPdf(
  bytes: Uint8Array,
  level: PdfCompressionLevel,
  onProgress?: (current: number, total: number) => void
): Promise<Uint8Array> {
  const settings = compressionSettings[level];
  const loadingTask = pdfjs.getDocument({ data: Uint8Array.from(bytes) });

  try {
    const source = await loadingTask.promise;
    const compressed = await PDFDocument.create();
    for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber += 1) {
      const sourcePage = await source.getPage(pageNumber);
      const baseViewport = sourcePage.getViewport({ scale: 1 });
      const requestedScale = settings.dpi / 72;
      const pixelLimitScale = Math.sqrt(16_000_000 / (baseViewport.width * baseViewport.height));
      const scale = Math.min(requestedScale, pixelLimitScale);
      const viewport = sourcePage.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("No se pudo preparar la imagen de una página.");

      try {
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await sourcePage.render({ canvas, canvasContext: context, viewport }).promise;
        const imageBlob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (blob) => blob ? resolve(blob) : reject(new Error("No se pudo comprimir la imagen de una página.")),
            "image/jpeg",
            settings.quality
          );
        });
        const image = await compressed.embedJpg(await imageBlob.arrayBuffer());
        const pageWidth = viewport.width / scale;
        const pageHeight = viewport.height / scale;
        compressed.addPage([pageWidth, pageHeight]).drawImage(image, {
          x: 0,
          y: 0,
          width: pageWidth,
          height: pageHeight,
        });
      } finally {
        sourcePage.cleanup();
        canvas.width = 0;
        canvas.height = 0;
      }

      onProgress?.(pageNumber, source.numPages);
    }

    return compressed.save({ useObjectStreams: true, objectsPerTick: 50 });
  } finally {
    await loadingTask.destroy();
  }
}

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface AnnotationPosition {
  id: string;
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PdfAnnotation =
  | (AnnotationPosition & { kind: "text"; text: string; coverRects?: NormalizedRect[] })
  | (AnnotationPosition & { kind: "signature"; dataUrl: string })
  | (AnnotationPosition & { kind: "highlight" });

/**
 * Relación entre la página tal como se ve en pantalla y el espacio de
 * coordenadas del PDF. El visor (pdf.js) muestra el CropBox (recortado al
 * MediaBox) ya girado según /Rotate, y entrega coordenadas normalizadas sobre
 * esa vista: (0, 0) arriba a la izquierda, (1, 1) abajo a la derecha. pdf-lib
 * dibuja en el espacio de usuario sin girar, así que hay que convertir.
 */
export interface PageFrame {
  rotation: 0 | 90 | 180 | 270;
  /** Ancho y alto de la página tal como se ve, en puntos. */
  displayWidth: number;
  displayHeight: number;
  /** Convierte un punto normalizado de la vista al espacio del PDF. */
  toPdf: (u: number, v: number) => { x: number; y: number };
}

export function pageFrame(page: PDFPage): PageFrame {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  let x0 = Math.max(media.x, crop.x);
  let y0 = Math.max(media.y, crop.y);
  let x1 = Math.min(media.x + media.width, crop.x + crop.width);
  let y1 = Math.min(media.y + media.height, crop.y + crop.height);
  if (!(x1 > x0 && y1 > y0)) {
    x0 = media.x;
    y0 = media.y;
    x1 = media.x + media.width;
    y1 = media.y + media.height;
  }
  const width = x1 - x0;
  const height = y1 - y0;
  const angle = page.getRotation().angle;
  const normalized = ((Math.round(angle) % 360) + 360) % 360;
  const rotation = (normalized % 90 === 0 ? normalized : 0) as PageFrame["rotation"];

  const toPdf = (u: number, v: number) => {
    switch (rotation) {
      case 90: return { x: x0 + v * width, y: y0 + u * height };
      case 180: return { x: x1 - u * width, y: y0 + v * height };
      case 270: return { x: x1 - v * width, y: y1 - u * height };
      default: return { x: x0 + u * width, y: y1 - v * height };
    }
  };

  return {
    rotation,
    displayWidth: rotation % 180 === 0 ? width : height,
    displayHeight: rotation % 180 === 0 ? height : width,
    toPdf,
  };
}

/** Rectángulo normalizado de la vista convertido a un rectángulo del PDF. */
function toPdfRect(frame: PageFrame, rectangle: NormalizedRect, paddingPoints = 0) {
  const first = frame.toPdf(rectangle.x, rectangle.y);
  const second = frame.toPdf(rectangle.x + rectangle.width, rectangle.y + rectangle.height);
  const x = Math.min(first.x, second.x) - paddingPoints;
  const y = Math.min(first.y, second.y) - paddingPoints;
  return {
    x,
    y,
    width: Math.abs(second.x - first.x) + paddingPoints * 2,
    height: Math.abs(second.y - first.y) + paddingPoints * 2,
  };
}

/** Tamaño de letra (en puntos) de una anotación de texto; el visor usa el mismo. */
export function annotationFontSize(heightRatio: number, displayHeight: number): number {
  return Math.max(8, Math.min(24, heightRatio * displayHeight * 0.82));
}

// --- Fuentes del texto agregado -------------------------------------------
//
// Helvetica (estándar del PDF, codificación WinAnsi) cubre el español y casi
// todo el latín occidental, y no añade peso al archivo. Para lo demás (flechas,
// ≥, griego, cirílico, letras de Europa del Este…) se incrusta LiberationSans,
// que ya viene con pdf.js y Vite copia a /standard_fonts/. Solo se incrustan
// los caracteres usados (subset), así que el PDF crece unos pocos KB.

const UNICODE_FONT_URL = "/standard_fonts/LiberationSans-Regular.ttf";

let unicodeFontLoader: () => Promise<Uint8Array> = async () => {
  const response = await fetch(UNICODE_FONT_URL);
  if (!response.ok) throw new Error(`No se pudo cargar la fuente Unicode (${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
};
let unicodeFontBytes: Promise<Uint8Array> | null = null;
let unicodeFontCoverage: Promise<Font> | null = null;

/** Permite a los tests leer la fuente del disco en lugar de pedirla por HTTP. */
export function setUnicodeFontLoader(loader: () => Promise<Uint8Array>): void {
  unicodeFontLoader = loader;
  unicodeFontBytes = null;
  unicodeFontCoverage = null;
}

function loadUnicodeFontBytes(): Promise<Uint8Array> {
  unicodeFontBytes ??= unicodeFontLoader().catch((error: unknown) => {
    unicodeFontBytes = null;
    throw error;
  });
  return unicodeFontBytes;
}

function loadUnicodeFontCoverage(): Promise<Font> {
  unicodeFontCoverage ??= loadUnicodeFontBytes()
    .then((bytes) => fontkit.create(Uint8Array.from(bytes)))
    .catch((error: unknown) => {
      unicodeFontCoverage = null;
      throw error;
    });
  return unicodeFontCoverage;
}

function helveticaCanDraw(font: PDFFont, character: string): boolean {
  try {
    font.encodeText(character);
    return true;
  } catch {
    return false;
  }
}

function unicodeFontCanDraw(coverage: Font, character: string): boolean {
  return coverage.hasGlyphForCodePoint(character.codePointAt(0)!);
}

const isLineBreak = (character: string) => character === "\n" || character === "\r";

function charactersNotDrawable(text: string, canDraw: (character: string) => boolean): string[] {
  return [...new Set(Array.from(text).filter((character) => !isLineBreak(character) && !canDraw(character)))];
}

/** Sustituye lo que la fuente no tiene: letra base sin diacríticos o "?". */
function drawableText(text: string, canDraw: (character: string) => boolean): string {
  return Array.from(text, (character) => {
    if (isLineBreak(character) || canDraw(character)) return character;
    const base = character.normalize("NFKD").replace(/\p{M}/gu, "");
    return base && Array.from(base).every(canDraw) ? base : "?";
  }).join("");
}

/**
 * Caracteres que no se pueden dibujar ni con Helvetica ni con la fuente
 * Unicode (p. ej. emojis). Si la fuente Unicode no carga, se informan todos
 * los que Helvetica no cubre.
 */
export async function findUnsupportedCharacters(text: string): Promise<string[]> {
  const helvetica = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
  const missing = charactersNotDrawable(text, (character) => helveticaCanDraw(helvetica, character));
  if (!missing.length) return [];
  const coverage = await loadUnicodeFontCoverage().catch(() => null);
  return coverage ? missing.filter((character) => !unicodeFontCanDraw(coverage, character)) : missing;
}

/** Elige, por documento, la fuente para cada texto y la incrusta una sola vez. */
function textFonts(pdf: PDFDocument) {
  let helvetica: Promise<PDFFont> | null = null;
  let unicode: Promise<PDFFont> | null = null;

  return async (text: string): Promise<{ font: PDFFont; text: string }> => {
    helvetica ??= pdf.embedFont(StandardFonts.Helvetica);
    const base = await helvetica;
    const helveticaDraws = (character: string) => helveticaCanDraw(base, character);
    if (charactersNotDrawable(text, helveticaDraws).length === 0) return { font: base, text };

    const coverage = await loadUnicodeFontCoverage().catch((error: unknown) => {
      console.warn("SolutionsPDF: no se pudo cargar la fuente Unicode", error);
      return null;
    });
    if (!coverage) return { font: base, text: drawableText(text, helveticaDraws) };

    if (!unicode) {
      pdf.registerFontkit(fontkit);
      unicode = loadUnicodeFontBytes().then((bytes) =>
        pdf.embedFont(Uint8Array.from(bytes), { subset: true })
      );
    }
    return {
      font: await unicode,
      text: drawableText(text, (character) => unicodeFontCanDraw(coverage, character)),
    };
  };
}

type TextFontPicker = ReturnType<typeof textFonts>;

async function drawTextBox(
  page: PDFPage,
  frame: PageFrame,
  pickFont: TextFontPicker,
  rawText: string,
  box: NormalizedRect,
  maxWidthPoints: number
) {
  const { font, text } = await pickFont(rawText);
  const fontSize = annotationFontSize(box.height, frame.displayHeight);
  const origin = frame.toPdf(box.x, box.y + (fontSize * 0.82) / frame.displayHeight);
  page.drawText(text, {
    x: origin.x,
    y: origin.y,
    size: fontSize,
    font,
    color: rgb(0.12, 0.15, 0.15),
    maxWidth: maxWidthPoints,
    rotate: degrees(frame.rotation),
  });
}

function drawCover(page: PDFPage, frame: PageFrame, rectangle: NormalizedRect) {
  page.drawRectangle({ ...toPdfRect(frame, rectangle, 1), color: rgb(1, 1, 1) });
}

function drawHighlight(page: PDFPage, frame: PageFrame, rectangle: NormalizedRect) {
  page.drawRectangle({
    ...toPdfRect(frame, rectangle),
    color: rgb(1, 0.88, 0.18),
    opacity: 0.38,
  });
}

function drawImageBox(page: PDFPage, frame: PageFrame, image: PDFImage, box: NormalizedRect) {
  // El origen de drawImage es la esquina inferior izquierda de la imagen tal
  // como debe verse, y el giro se aplica alrededor de ese punto.
  const origin = frame.toPdf(box.x, box.y + box.height);
  page.drawImage(image, {
    x: origin.x,
    y: origin.y,
    width: box.width * frame.displayWidth,
    height: box.height * frame.displayHeight,
    rotate: degrees(frame.rotation),
  });
}

export async function applyAnnotationsToPdf(
  bytes: Uint8Array,
  annotations: PdfAnnotation[]
): Promise<Uint8Array> {
  if (!annotations.length) return bytes;
  const pdf = await loadPdf(bytes);
  const pickFont = textFonts(pdf);

  for (const annotation of annotations) {
    if (annotation.pageNumber < 1 || annotation.pageNumber > pdf.getPageCount()) continue;
    const page = pdf.getPage(annotation.pageNumber - 1);
    const frame = pageFrame(page);

    if (annotation.kind === "highlight") {
      drawHighlight(page, frame, annotation);
    } else if (annotation.kind === "signature") {
      drawImageBox(page, frame, await pdf.embedPng(annotation.dataUrl), annotation);
    } else {
      for (const rectangle of annotation.coverRects || []) drawCover(page, frame, rectangle);
      await drawTextBox(page, frame, pickFont, annotation.text, annotation, Math.max(40, annotation.width * frame.displayWidth));
    }
  }

  return savePdf(pdf);
}

export async function addTextToPage(
  bytes: Uint8Array,
  pageNumber: number,
  xRatio: number,
  yRatio: number,
  text: string
): Promise<Uint8Array> {
  const pdf = await loadPdf(bytes);
  const page = pdf.getPage(pageNumber - 1);
  const frame = pageFrame(page);
  const { font, text: drawable } = await textFonts(pdf)(text);
  const origin = frame.toPdf(xRatio, yRatio);
  page.drawText(drawable, {
    x: origin.x,
    y: origin.y,
    size: 14,
    font,
    color: rgb(0.12, 0.15, 0.15),
    maxWidth: Math.max(40, frame.displayWidth * (1 - xRatio) - 18),
    rotate: degrees(frame.rotation),
  });
  return savePdf(pdf);
}

export async function replaceSelectedText(
  bytes: Uint8Array,
  pageNumber: number,
  rectangles: NormalizedRect[],
  text: string
): Promise<Uint8Array> {
  const pdf = await loadPdf(bytes);
  const page = pdf.getPage(pageNumber - 1);
  const frame = pageFrame(page);
  for (const rectangle of rectangles) drawCover(page, frame, rectangle);
  const first = rectangles[0];
  if (first) {
    await drawTextBox(page, frame, textFonts(pdf), text, first, Math.max(40, frame.displayWidth * (1 - first.x) - 18));
  }
  return savePdf(pdf);
}

export async function addSignatureToPage(
  bytes: Uint8Array,
  pageNumber: number,
  xRatio: number,
  yRatio: number,
  signatureDataUrl: string
): Promise<Uint8Array> {
  const pdf = await loadPdf(bytes);
  const page = pdf.getPage(pageNumber - 1);
  const frame = pageFrame(page);
  const signature = await pdf.embedPng(signatureDataUrl);
  const dimensions = signature.scale(Math.min(180 / signature.width, 64 / signature.height, 1));
  drawImageBox(page, frame, signature, {
    x: xRatio,
    y: yRatio,
    width: dimensions.width / frame.displayWidth,
    height: dimensions.height / frame.displayHeight,
  });
  return savePdf(pdf);
}

export async function highlightPageText(
  bytes: Uint8Array,
  pageNumber: number,
  rectangles: NormalizedRect[]
): Promise<Uint8Array> {
  const pdf = await loadPdf(bytes);
  const page = pdf.getPage(pageNumber - 1);
  const frame = pageFrame(page);
  for (const rectangle of rectangles) drawHighlight(page, frame, rectangle);
  return savePdf(pdf);
}

/**
 * Comprueba si un archivo tiene extensión PDF.
 */
export function isPdfFile(filePath: string): boolean {
  return filePath
    .toLowerCase()
    .endsWith(".pdf");
}