import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { useEffect } from "react";
import { act, fireEvent, render, screen, waitFor, cleanup, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  save: vi.fn(),
  confirm: vi.fn(),
  invoke: vi.fn(),
  listen: vi.fn(),
  check: vi.fn(),
  getVersion: vi.fn(),
  relaunch: vi.fn(),
  close: vi.fn(),
  onCloseRequested: vi.fn(),
  onDragDropEvent: vi.fn(),
  pageCount: 1,
  diskBytes: new Uint8Array() as Uint8Array,
  readError: null as string | null,
  commandHandler: null as null | ((command: string, args: unknown, options?: { headers?: Record<string, string> }) => unknown),
  // Copia de recuperación en memoria (jsdom no tiene IndexedDB).
  recovery: null as null | import("./recovery").RecoveryRecord,
}));

vi.mock("./recovery", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./recovery")>();
  return {
    ...actual,
    AUTOSAVE_DELAY_MS: 20,
    readRecovery: async () => mocks.recovery,
    writeRecovery: async (record: import("./recovery").RecoveryRecord) => { mocks.recovery = record; },
    clearRecovery: async () => { mocks.recovery = null; },
  };
});

vi.mock("@tauri-apps/api/app", () => ({
  getVersion: mocks.getVersion,
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: mocks.open,
  save: mocks.save,
  confirm: mocks.confirm,
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: mocks.listen,
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    close: mocks.close,
    onCloseRequested: mocks.onCloseRequested,
    onDragDropEvent: mocks.onDragDropEvent,
  }),
}));

vi.mock("@tauri-apps/plugin-process", () => ({
  relaunch: mocks.relaunch,
}));

vi.mock("@tauri-apps/plugin-updater", () => ({
  check: mocks.check,
}));

vi.mock("./PDF/PdfViewer", () => ({
  default: ({
    onPageCountChange,
    onPageClick,
    onHighlightSelection,
    onDeletePages,
    onExtractPages,
    onExportEachPage,
    onSplitRanges,
    onTextSelection,
    annotations,
    file,
  }: {
    onTextSelection?: (page: number, rectangles: Array<{ x: number; y: number; width: number; height: number }>, text: string) => void;
    annotations?: unknown[];
    file?: Uint8Array | null;
    onPageCountChange?: (count: number) => void;
    onPageClick?: (page: number, x: number, y: number) => void;
    onHighlightSelection?: (page: number, rectangles: Array<{ x: number; y: number; width: number; height: number }>) => void;
    onDeletePages?: (pages: number[]) => void;
    onExtractPages?: (pages: number[]) => void;
    onExportEachPage?: () => void;
    onSplitRanges?: () => void;
  }) => {
    useEffect(() => {
      onPageCountChange?.(mocks.pageCount);
    }, [onPageCountChange]);
    return (
      <div data-testid="pdf-viewer">
        <button type="button" onClick={() => onPageClick?.(1, 0.1, 0.1)}>Agregar texto</button>
        <button type="button" onClick={() => onHighlightSelection?.(1, [{ x: 0.1, y: 0.2, width: 0.2, height: 0.05 }])}>Resaltar selección</button>
        <button type="button" onClick={() => onDeletePages?.([2, 3])}>Eliminar páginas de prueba</button>
        <button type="button" onClick={() => onExtractPages?.([3, 1])}>Extraer páginas de prueba</button>
        <button type="button" onClick={() => onExportEachPage?.()}>Un PDF por página de prueba</button>
        <button type="button" onClick={() => onSplitRanges?.()}>Dividir por rangos de prueba</button>
        <button type="button" onClick={() => onTextSelection?.(1, [{ x: 0.1, y: 0.1, width: 0.2, height: 0.03 }], "viejo")}>Seleccionar texto de prueba</button>
        <span data-testid="annotation-count">{annotations?.length ?? 0}</span>
        <span data-testid="file-size">{file?.length ?? 0}</span>
      </div>
    );
  },
}));

import App from "./App";
import { setUnicodeFontLoader } from "./PDF/pdfUtils";

async function createPdfBytes(pageCount = 1): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < pageCount; page += 1) pdf.addPage([300 + page, 400]);
  return pdf.save();
}

// Mismo PDF con /Encrypt en el trailer, editado byte a byte (latin1) para no
// corromper los flujos binarios: pdf-lib lo rechaza como cifrado.
function withEncryptDictionary(bytes: Uint8Array): Uint8Array {
  const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  const encrypted = text.replace("/Root", "/Encrypt << /Filter /Standard >> /Root");
  return Uint8Array.from(encrypted, (character) => character.charCodeAt(0));
}

function decodeHex(hex: string): string {
  return new TextDecoder().decode(Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16)));
}

function header(call: unknown[], name: string): string | undefined {
  const hex = (call[2] as { headers?: Record<string, string> } | undefined)?.headers?.[name];
  return hex === undefined ? undefined : decodeHex(hex);
}

// Rutas de los archivos guardados por save_binary_file (bytes en crudo, ruta
// en hexadecimal en una cabecera).
function savedPaths(): string[] {
  return mocks.invoke.mock.calls
    .filter((call) => call[0] === "save_binary_file")
    .map((call) => header(call, "x-file-path-hex")!);
}

function savedBytes(path: string): Uint8Array | undefined {
  const call = mocks.invoke.mock.calls
    .filter((item) => item[0] === "save_binary_file" && header(item, "x-file-path-hex") === path)
    .pop();
  return call?.[1] as Uint8Array | undefined;
}

// Nombres de los archivos que save_page_exports recibe empaquetados.
function exportedFileNames(call: unknown[]): string[] {
  const body = call[1] as Uint8Array;
  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const names: string[] = [];
  let offset = 0;
  while (offset < body.length) {
    const nameLength = view.getUint32(offset, true);
    offset += 4;
    names.push(new TextDecoder().decode(body.subarray(offset, offset + nameLength)));
    offset += nameLength;
    offset += 8 + Number(view.getBigUint64(offset, true));
  }
  return names;
}

function pageExportCall() {
  return mocks.invoke.mock.calls.find((call) => call[0] === "save_page_exports");
}

async function contentOf(bytes: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(bytes);
  const contents = pdf.getPage(0).node.Contents();
  const streams = contents instanceof PDFArray
    ? contents.asArray().map((item) => pdf.context.lookup(item))
    : [contents];
  return streams
    .map((stream) => new TextDecoder().decode(decodePDFRawStream(stream as PDFRawStream).decode()))
    .join("\n");
}

function configureNativeMocks(bytes: Uint8Array, pageCount = 1) {
  mocks.pageCount = pageCount;
  mocks.open.mockResolvedValue("C:\\documentos\\informe.pdf");
  mocks.save.mockResolvedValue("C:\\documentos\\informe-copia.pdf");
  mocks.confirm.mockResolvedValue(true);
  mocks.diskBytes = bytes;
  mocks.readError = null;
  mocks.commandHandler = null;
  mocks.invoke.mockImplementation(async (command: string, args: unknown, options?: { headers?: Record<string, string> }) => {
    if (command === "read_pdf_file") {
      if (mocks.readError) throw mocks.readError;
      return mocks.diskBytes.slice().buffer;
    }
    const handled = await mocks.commandHandler?.(command, args, options);
    return handled ?? [];
  });
  mocks.listen.mockResolvedValue(() => undefined);
  mocks.check.mockResolvedValue(null);
  mocks.getVersion.mockResolvedValue("0.2.8");
  mocks.close.mockResolvedValue(undefined);
  mocks.onCloseRequested.mockResolvedValue(() => undefined);
  mocks.onDragDropEvent.mockResolvedValue(() => undefined);
}

function passwordOf(options?: { headers?: Record<string, string> }): string | undefined {
  const hex = options?.headers?.["x-password-hex"];
  return hex === undefined ? undefined : decodeHex(hex);
}

function clickOpenPdf() {
  fireEvent.click(screen.getAllByRole("button", { name: "Abrir PDF" })[0]);
}

beforeEach(async () => {
  localStorage.clear();
  mocks.recovery = null;
  // En la app la fuente Unicode se pide a /standard_fonts/; aquí se lee del disco.
  setUnicodeFontLoader(async () => new Uint8Array(await readFile(
    path.resolve("node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf")
  )));
  configureNativeMocks(await createPdfBytes());
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("App home screen", () => {
  it("opens a PDF and goes straight to the chosen quick action", async () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /Comprimir.*Reduce el tamaño/ }));

    expect(await screen.findByRole("dialog", { name: "Comprimir PDF" })).toBeTruthy();
    expect(screen.getByTestId("pdf-viewer")).toBeTruthy();
  });

  it("does nothing when the file picker is cancelled", async () => {
    mocks.open.mockResolvedValueOnce(null);
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /Proteger.*Agrega contraseña/ }));

    await waitFor(() => expect(mocks.open).toHaveBeenCalled());
    expect(screen.queryByRole("dialog", { name: "Proteger PDF con contraseña" })).toBeNull();
    expect(screen.queryByTestId("pdf-viewer")).toBeNull();
  });
});

describe("App autosave and recovery", () => {
  it("keeps a recovery copy while there are unsaved changes and removes it after saving", async () => {
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");

    fireEvent.click(screen.getByRole("button", { name: "Resaltar selección" }));

    await waitFor(() => expect(mocks.recovery?.annotations).toHaveLength(1));
    expect(mocks.recovery?.path).toBe("C:\\documentos\\informe.pdf");
    expect(await screen.findByText(/copia de recuperación a las/)).toBeTruthy();
    expect(savedPaths()).toEqual([]);

    fireEvent.keyDown(document, { key: "s", ctrlKey: true });

    await waitFor(() => expect(mocks.recovery).toBeNull());
    expect(await screen.findByText(/Guardado a las/)).toBeTruthy();
  });

  it("offers the copy after an unexpected close and restores the pending changes", async () => {
    const bytes = await createPdfBytes();
    mocks.recovery = {
      path: "C:\\documentos\\informe.pdf",
      bytes: Uint8Array.from(bytes).buffer,
      annotations: [{ id: "h1", kind: "highlight", pageNumber: 1, x: 0.1, y: 0.2, width: 0.2, height: 0.05 }],
      savedAt: Date.now(),
    };
    render(<App />);

    const offer = await screen.findByRole("alertdialog", { name: "¿Recuperar los cambios sin guardar?" });
    expect(offer.textContent).toContain("“informe.pdf”");
    expect(offer.textContent).toContain("hoy a las");
    fireEvent.click(within(offer).getByRole("button", { name: "Recuperar" }));

    await screen.findByTestId("pdf-viewer");
    expect(screen.getByTestId("annotation-count").textContent).toBe("1");
    expect(screen.getByText(/Cambios sin guardar/)).toBeTruthy();
    expect(mocks.recovery).not.toBeNull();
  });

  it("deletes the copy when the user declines to recover it", async () => {
    mocks.recovery = {
      path: null,
      bytes: Uint8Array.from(await createPdfBytes()).buffer,
      annotations: [],
      savedAt: Date.now(),
    };
    render(<App />);

    const offer = await screen.findByRole("alertdialog", { name: "¿Recuperar los cambios sin guardar?" });
    expect(offer.textContent).toContain("un documento");
    fireEvent.click(within(offer).getByRole("button", { name: "Descartar" }));

    await waitFor(() => expect(mocks.recovery).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByTestId("pdf-viewer")).toBeNull();
  });

  it("does not keep copies when the preference is turned off", async () => {
    localStorage.setItem("solutionpdf.preferences", JSON.stringify({ autosaveRecovery: false }));
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");

    fireEvent.click(screen.getByRole("button", { name: "Resaltar selección" }));
    await screen.findByText(/Cambios sin guardar/);
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(mocks.recovery).toBeNull();
  });
});

describe("App preferences", () => {
  it("changes zoom and thumbnails from the preferences dialog", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Preferencias" }));

    const dialog = screen.getByRole("dialog", { name: "Preferencias" });
    fireEvent.click(within(dialog).getByRole("radio", { name: "125%" }));
    expect((within(dialog).getByRole("radio", { name: "125%" }) as HTMLInputElement).checked).toBe(true);

    const toggle = within(dialog).getByRole("switch", { name: /Mostrar miniaturas/ }) as HTMLInputElement;
    const initial = toggle.checked;
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(!initial);

    const stored = JSON.parse(localStorage.getItem("solutionpdf.preferences") ?? "{}");
    expect(stored.zoom).toBe(125);
    expect(stored.showThumbnails).toBe(!initial);
  });
});

describe("App document flows", () => {
  it("opens a PDF and closes it without native file dependencies", async () => {
    render(<App />);

    clickOpenPdf();
    expect(await screen.findByTestId("pdf-viewer")).toBeTruthy();
    expect(screen.getByText("informe.pdf")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Archivo" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Cerrar documento" }));

    await waitFor(() => {
      expect(screen.queryByTestId("pdf-viewer")).toBeNull();
    });
  });

  it("opens a PDF dropped into the application window", async () => {
    render(<App />);
    await waitFor(() => expect(mocks.onDragDropEvent).toHaveBeenCalled());

    const handler = mocks.onDragDropEvent.mock.calls[0][0] as (event: {
      payload: { type: string; paths: string[] };
    }) => void;
    act(() => handler({ payload: { type: "enter", paths: ["C:\\documentos\\informe.pdf"] } }));
    expect(screen.getByText("Suelta un PDF para abrirlo")).toBeTruthy();
    act(() => handler({ payload: { type: "drop", paths: ["C:\\documentos\\informe.pdf"] } }));

    expect(await screen.findByTestId("pdf-viewer")).toBeTruthy();
    expect(screen.getByText("informe.pdf")).toBeTruthy();
  });

  it("rejects non-PDF and multiple dropped files", async () => {
    render(<App />);
    await waitFor(() => expect(mocks.onDragDropEvent).toHaveBeenCalled());

    const handler = mocks.onDragDropEvent.mock.calls[0][0] as (event: {
      payload: { type: string; paths: string[] };
    }) => void;
    act(() => handler({ payload: { type: "drop", paths: ["C:\\documentos\\imagen.png"] } }));
    expect(await screen.findByText("Formato no compatible")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Aceptar" }));
    act(() => handler({ payload: { type: "drop", paths: ["C:\\documentos\\uno.pdf", "C:\\documentos\\dos.pdf"] } }));
    expect(await screen.findByText("Suelta un solo archivo PDF a la vez.")).toBeTruthy();
    expect(mocks.invoke).not.toHaveBeenCalledWith("read_pdf_file", { path: "C:\\documentos\\uno.pdf" });
  });

  it("opens a restriction-only encrypted PDF without asking for a password", async () => {
    const valid = await createPdfBytes();
    const encrypted = withEncryptDictionary(valid);
    configureNativeMocks(encrypted);
    mocks.commandHandler = (command, _args, options) =>
      command === "unlock_pdf" && passwordOf(options) === "" ? valid.slice().buffer : undefined;
    render(<App />);

    clickOpenPdf();

    expect(await screen.findByTestId("pdf-viewer")).toBeTruthy();
    expect(screen.queryByText("PDF protegido con contraseña")).toBeNull();
    const unlockCall = mocks.invoke.mock.calls.find((call) => call[0] === "unlock_pdf");
    expect(header(unlockCall!, "x-password-hex")).toBe("");
    // Se envían los bytes en crudo, no un arreglo JSON de números.
    expect(unlockCall![1]).toBeInstanceOf(Uint8Array);
  });

  it("repairs a PDF that pdf-lib cannot parse using PDFium", async () => {
    const valid = await createPdfBytes();
    configureNativeMocks(new TextEncoder().encode("esto no es un PDF que pdf-lib pueda leer"));
    mocks.commandHandler = (command) => command === "unlock_pdf" ? valid.slice().buffer : undefined;
    render(<App />);

    clickOpenPdf();

    expect(await screen.findByTestId("pdf-viewer")).toBeTruthy();
    expect(screen.queryByText("No se pudo abrir el PDF")).toBeNull();
  });

  it("still asks for the password when the PDF needs one to open", async () => {
    const valid = await createPdfBytes();
    const encrypted = withEncryptDictionary(valid);
    configureNativeMocks(encrypted);
    mocks.commandHandler = (command, _args, options) => {
      if (command !== "unlock_pdf") return undefined;
      if (passwordOf(options) === "secreta123") return valid.slice().buffer;
      throw "La contraseña es incorrecta o el PDF no se puede desbloquear.";
    };
    render(<App />);

    clickOpenPdf();

    expect(await screen.findByText("PDF protegido con contraseña")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Contraseña del PDF"), { target: { value: "secreta123" } });
    fireEvent.submit(screen.getByLabelText("Contraseña del PDF").closest("form")!);
    expect(await screen.findByTestId("pdf-viewer")).toBeTruthy();
  });

  it("deletes selected pages after one confirmation and keeps a page", async () => {
    configureNativeMocks(await createPdfBytes(3), 3);
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");

    fireEvent.click(screen.getByRole("button", { name: "Eliminar páginas de prueba" }));

    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledWith(
      "¿Eliminar las 2 páginas seleccionadas? Esta acción se puede deshacer."
    ));
    expect(await screen.findByTestId("pdf-viewer")).toBeTruthy();
    expect(screen.getByText(/Cambios sin guardar/)).toBeTruthy();
  });

  it("extracts selected pages into a separate PDF without replacing the open one", async () => {
    configureNativeMocks(await createPdfBytes(3), 3);
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");

    fireEvent.click(screen.getByRole("button", { name: "Extraer páginas de prueba" }));

    await waitFor(() => expect(savedPaths()).toContain("C:\\documentos\\informe-copia.pdf"));
    expect(screen.getByText("informe.pdf")).toBeTruthy();
  });

  it("exports a separate PDF for every page into a chosen directory", async () => {
    configureNativeMocks(await createPdfBytes(3), 3);
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    mocks.open.mockResolvedValue("C:\\exports");

    fireEvent.click(screen.getByRole("button", { name: "Un PDF por página de prueba" }));

    await waitFor(() => expect(pageExportCall()).toBeTruthy());
    expect(header(pageExportCall()!, "x-directory-hex")).toBe("C:\\exports");
    expect(exportedFileNames(pageExportCall()!)).toEqual([
      "informe-pagina-1.pdf",
      "informe-pagina-2.pdf",
      "informe-pagina-3.pdf",
    ]);
  });

  it("splits the open document using entered page ranges", async () => {
    configureNativeMocks(await createPdfBytes(3), 3);
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");

    fireEvent.click(screen.getByRole("button", { name: "Dividir por rangos de prueba" }));
    fireEvent.change(screen.getByLabelText("Rangos de páginas"), { target: { value: "1-2, 3" } });
    mocks.open.mockResolvedValue("C:\\exports");
    fireEvent.click(screen.getByRole("button", { name: "Dividir y guardar" }));

    await waitFor(() => expect(pageExportCall()).toBeTruthy());
    expect(header(pageExportCall()!, "x-directory-hex")).toBe("C:\\exports");
    expect(exportedFileNames(pageExportCall()!)).toEqual(["informe-paginas-1-2.pdf", "informe-paginas-3.pdf"]);
  });

  it("saves a copy through Guardar como", async () => {
    render(<App />);

    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    fireEvent.keyDown(document, { key: "s", ctrlKey: true });
    await waitFor(() => expect(savedPaths()).toContain("C:\\documentos\\informe.pdf"));
    // Los PDF se guardan como bytes en crudo, no como un arreglo JSON de números.
    expect(savedBytes("C:\\documentos\\informe.pdf")).toBeInstanceOf(Uint8Array);
    fireEvent.click(screen.getByRole("button", { name: "Archivo" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Guardar como/ }));

    await waitFor(() => {
      expect(mocks.save).toHaveBeenCalled();
      expect(savedPaths()).toContain("C:\\documentos\\informe-copia.pdf");
    });
  });

  it("shows validation feedback for an empty signature", async () => {
    render(<App />);

    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    fireEvent.click(screen.getByRole("button", { name: "Firmar" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar y usar" }));

    expect(await screen.findByText("Firma vacía")).toBeTruthy();
  });

  it("rejects a protection password shorter than eight characters", async () => {
    render(<App />);

    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    fireEvent.click(screen.getByRole("button", { name: "Archivo" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Proteger PDF..." }));

    const password = screen.getByLabelText("Nueva contraseña");
    const confirmation = screen.getByLabelText("Confirmar contraseña");
    fireEvent.change(password, { target: { value: "corta" } });
    fireEvent.change(confirmation, { target: { value: "corta" } });
    fireEvent.click(screen.getByRole("button", { name: "Proteger y guardar" }));

    expect(await screen.findByText("La contraseña debe tener al menos 8 caracteres.")).toBeTruthy();
  });

  it("undoes an annotation and asks before discarding changes", async () => {
    render(<App />);

    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    fireEvent.click(screen.getByRole("button", { name: "Editar texto" }));
    fireEvent.click(screen.getByTestId("pdf-viewer").querySelector("button")!);
    fireEvent.change(screen.getByPlaceholderText("Escribe el texto"), {
      target: { value: "Anotación" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect(await screen.findByText(/Cambios sin guardar/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Editar texto" }));
    fireEvent.click(screen.getByRole("button", { name: "Resaltar selección" }));
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Deshacer/ }));
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(screen.getByRole("menuitem", { name: /Rehacer/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: /Rehacer/ }));
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(screen.getByRole("menuitem", { name: /Deshacer/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Archivo" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Cerrar documento" }));
    await waitFor(() => expect(screen.queryByTestId("pdf-viewer")).toBeNull());
  });

  it("opens compression options for an open document", async () => {
    render(<App />);

    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    fireEvent.click(screen.getByRole("button", { name: "Comprimir PDF" }));

    expect(screen.getByRole("dialog", { name: "Comprimir PDF" })).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Nivel de compresión" })).toBeTruthy();
    expect(screen.getByText(/Las páginas se guardarán como imágenes/)).toBeTruthy();
  });

  it("opens Excel export options for an open document", async () => {
    render(<App />);

    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    fireEvent.click(screen.getByRole("button", { name: "Exportar Archivo PDF" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Hoja de cálculo Excel" }));

    expect(screen.getByRole("dialog", { name: "Exportar a Excel" })).toBeTruthy();
    expect(screen.getByLabelText("Páginas (vacío = todas)")).toBeTruthy();
    expect(screen.getByLabelText(/OCR para páginas escaneadas en español/)).toBeTruthy();
    expect(screen.getByText(/una hoja por página/)).toBeTruthy();
  });

  it("opens both PowerPoint export modes for an open document", async () => {
    render(<App />);

    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    fireEvent.click(screen.getByRole("button", { name: "Exportar Archivo PDF" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Microsoft PowerPoint" }));

    expect(screen.getByRole("dialog", { name: "Exportar a PowerPoint" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /IMAGEN IDÉNTICA/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /TEXTO EDITABLE/ })).toBeTruthy();
    expect(screen.getByLabelText("Páginas (vacío = todas)")).toBeTruthy();
  });

  it("shows an explicit error when opening a PDF fails", async () => {
    mocks.readError = "No se pudo leer el PDF: acceso denegado";
    render(<App />);

    clickOpenPdf();

    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(screen.getByText("No se pudo abrir el PDF")).toBeTruthy();
  });

  it("saves every annotation with Ctrl+S, not only the first one", async () => {
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");

    fireEvent.click(screen.getByRole("button", { name: "Resaltar selección" }));
    fireEvent.click(screen.getByRole("button", { name: "Resaltar selección" }));
    await waitFor(() => expect(screen.getByTestId("annotation-count").textContent).toBe("2"));
    fireEvent.keyDown(document, { key: "s", ctrlKey: true });

    await waitFor(() => expect(savedBytes("C:\\documentos\\informe.pdf")).toBeTruthy());
    const content = await contentOf(savedBytes("C:\\documentos\\informe.pdf")!);
    // Cada resaltado aplica su estado gráfico (transparencia) con "gs".
    expect(content.match(/ gs\b/g)).toHaveLength(2);
  });

  it("asks before replacing unsaved changes with a PDF opened from the system", async () => {
    let openRequested: (() => void) | undefined;
    mocks.listen.mockImplementation(async (_event: string, handler: () => void) => {
      openRequested = handler;
      return () => undefined;
    });
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    fireEvent.click(screen.getByRole("button", { name: "Resaltar selección" }));
    await screen.findByText(/Cambios sin guardar|Texto resaltado/);

    mocks.commandHandler = (command) => command === "take_pending_pdf_paths" ? ["C:\\documentos\\otro.pdf"] : undefined;
    mocks.confirm.mockResolvedValueOnce(false);
    await act(async () => openRequested?.());

    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledWith(
      "Hay cambios sin guardar. ¿Quieres descartarlos y abrir otro documento?"
    ));
    expect(mocks.invoke).not.toHaveBeenCalledWith("read_pdf_file", { path: "C:\\documentos\\otro.pdf" });
    expect(screen.getByText("informe.pdf")).toBeTruthy();
  });

  it("undoes changes in the order they were made", async () => {
    const original = await createPdfBytes(1);
    const edited = await createPdfBytes(2);
    configureNativeMocks(original);
    mocks.commandHandler = (command) => command === "replace_pdf_text" ? edited.slice().buffer : undefined;
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");

    // 1) anotación, 2) edición del texto original con PDFium.
    fireEvent.click(screen.getByRole("button", { name: "Resaltar selección" }));
    fireEvent.click(screen.getByRole("button", { name: "Seleccionar texto de prueba" }));
    fireEvent.change(screen.getByPlaceholderText("Escribe el texto"), { target: { value: "nuevo" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    await waitFor(() => expect(screen.getByTestId("file-size").textContent).toBe(String(edited.length)));

    // Deshacer revierte primero la edición del texto y conserva la anotación.
    fireEvent.keyDown(document, { key: "z", ctrlKey: true });
    await waitFor(() => expect(screen.getByTestId("file-size").textContent).toBe(String(original.length)));
    expect(screen.getByTestId("annotation-count").textContent).toBe("1");

    fireEvent.keyDown(document, { key: "z", ctrlKey: true });
    await waitFor(() => expect(screen.getByTestId("annotation-count").textContent).toBe("0"));

    // Rehacer vuelve a aplicar ambos cambios en el mismo orden.
    fireEvent.keyDown(document, { key: "y", ctrlKey: true });
    await waitFor(() => expect(screen.getByTestId("annotation-count").textContent).toBe("1"));
    expect(screen.getByTestId("file-size").textContent).toBe(String(original.length));
    fireEvent.keyDown(document, { key: "y", ctrlKey: true });
    await waitFor(() => expect(screen.getByTestId("file-size").textContent).toBe(String(edited.length)));
  });

  it("restores editable annotations when undoing a page operation", async () => {
    configureNativeMocks(await createPdfBytes(3), 3);
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");

    fireEvent.click(screen.getByRole("button", { name: "Resaltar selección" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar páginas de prueba" }));
    await waitFor(() => expect(screen.getByTestId("annotation-count").textContent).toBe("0"));

    fireEvent.keyDown(document, { key: "z", ctrlKey: true });
    await waitFor(() => expect(screen.getByTestId("annotation-count").textContent).toBe("1"));
  });

  it("asks before merging over unsaved changes", async () => {
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    fireEvent.click(screen.getByRole("button", { name: "Resaltar selección" }));
    mocks.confirm.mockResolvedValueOnce(false);
    mocks.open.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Archivo" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Unir PDF..." }));

    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledWith(expect.stringContaining("cambios sin guardar")));
    expect(mocks.open).not.toHaveBeenCalled();
  });

  it("queues notices so none is lost", async () => {
    render(<App />);
    await waitFor(() => expect(mocks.onDragDropEvent).toHaveBeenCalled());
    const handler = mocks.onDragDropEvent.mock.calls[0][0] as (event: {
      payload: { type: string; paths: string[] };
    }) => void;

    act(() => handler({ payload: { type: "drop", paths: ["C:\\documentos\\imagen.png"] } }));
    act(() => handler({ payload: { type: "drop", paths: ["C:\\uno.pdf", "C:\\dos.pdf"] } }));

    expect(await screen.findByText("Formato no compatible")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aceptar" }));
    expect(await screen.findByText("Suelta un solo archivo PDF a la vez.")).toBeTruthy();
  });

  it("rejects text that the annotation font cannot draw", async () => {
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    fireEvent.click(screen.getByRole("button", { name: "Editar texto" }));
    fireEvent.click(screen.getByRole("button", { name: "Agregar texto" }));
    fireEvent.change(screen.getByPlaceholderText("Escribe el texto"), { target: { value: "Listo 😀" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));

    expect(await screen.findByText("Caracteres no disponibles")).toBeTruthy();
    expect(screen.getByText(/no incluyen: 😀/)).toBeTruthy();
    expect(screen.getByTestId("annotation-count").textContent).toBe("0");
  });

  it("adds text with symbols and scripts outside WinAnsi and saves it", async () => {
    render(<App />);
    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    fireEvent.click(screen.getByRole("button", { name: "Editar texto" }));
    fireEvent.click(screen.getByRole("button", { name: "Agregar texto" }));
    fireEvent.change(screen.getByPlaceholderText("Escribe el texto"), { target: { value: "Total → ≥ 10 Ωmega" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));

    await waitFor(() => expect(screen.getByTestId("annotation-count").textContent).toBe("1"));
    expect(screen.queryByText("Caracteres no disponibles")).toBeNull();

    fireEvent.keyDown(document, { key: "s", ctrlKey: true });
    await waitFor(() => expect(savedBytes("C:\\documentos\\informe.pdf")).toBeTruthy());
    expect(screen.queryByText("No se pudo guardar el PDF")).toBeNull();
  });
});
