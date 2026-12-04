import { PDFDocument } from "pdf-lib";
import { useEffect } from "react";
import { act, fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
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
  convertFileSrc: vi.fn((path: string) => path),
  pageCount: 1,
}));

vi.mock("@tauri-apps/api/app", () => ({
  getVersion: mocks.getVersion,
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: mocks.open,
  save: mocks.save,
  confirm: mocks.confirm,
}));

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: mocks.convertFileSrc,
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
  }: {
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
      </div>
    );
  },
}));

import App from "./App";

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

// Rutas de los archivos guardados, ya sea por save_binary_file (bytes en crudo,
// ruta en hexadecimal en una cabecera) o por el guardado JSON save_pdf.
function savedPaths(): string[] {
  return mocks.invoke.mock.calls.flatMap((call) => {
    if (call[0] === "save_pdf") return [(call[1] as { path: string }).path];
    if (call[0] !== "save_binary_file") return [];
    const hex = (call[2] as { headers: Record<string, string> }).headers["x-file-path-hex"];
    const bytes = Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
    return [new TextDecoder().decode(bytes)];
  });
}

function configureNativeMocks(bytes: Uint8Array, pageCount = 1) {
  mocks.pageCount = pageCount;
  mocks.open.mockResolvedValue("C:\\documentos\\informe.pdf");
  mocks.save.mockResolvedValue("C:\\documentos\\informe-copia.pdf");
  mocks.confirm.mockResolvedValue(true);
  mocks.invoke.mockResolvedValue([]);
  mocks.listen.mockResolvedValue(() => undefined);
  mocks.check.mockResolvedValue(null);
  mocks.getVersion.mockResolvedValue("0.2.8");
  mocks.close.mockResolvedValue(undefined);
  mocks.onCloseRequested.mockResolvedValue(() => undefined);
  mocks.onDragDropEvent.mockResolvedValue(() => undefined);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: true,
    arrayBuffer: async () => bytes.buffer,
  }));
}

function clickOpenPdf() {
  fireEvent.click(screen.getAllByRole("button", { name: "Abrir PDF" })[0]);
}

beforeEach(async () => {
  localStorage.clear();
  configureNativeMocks(await createPdfBytes());
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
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
    expect(mocks.convertFileSrc).not.toHaveBeenCalledWith("C:\\documentos\\uno.pdf");
  });

  it("opens a restriction-only encrypted PDF without asking for a password", async () => {
    const valid = await createPdfBytes();
    const encrypted = withEncryptDictionary(valid);
    configureNativeMocks(encrypted);
    mocks.invoke.mockImplementation(async (command: string, args: { password?: string }) =>
      command === "unlock_pdf" && args.password === "" ? Array.from(valid) : []);
    render(<App />);

    clickOpenPdf();

    expect(await screen.findByTestId("pdf-viewer")).toBeTruthy();
    expect(screen.queryByText("PDF protegido con contraseña")).toBeNull();
    expect(mocks.invoke).toHaveBeenCalledWith("unlock_pdf", expect.objectContaining({ password: "" }));
  });

  it("repairs a PDF that pdf-lib cannot parse using PDFium", async () => {
    const valid = await createPdfBytes();
    configureNativeMocks(new TextEncoder().encode("esto no es un PDF que pdf-lib pueda leer"));
    mocks.invoke.mockImplementation(async (command: string) =>
      command === "unlock_pdf" ? Array.from(valid) : []);
    render(<App />);

    clickOpenPdf();

    expect(await screen.findByTestId("pdf-viewer")).toBeTruthy();
    expect(screen.queryByText("No se pudo abrir el PDF")).toBeNull();
  });

  it("still asks for the password when the PDF needs one to open", async () => {
    const valid = await createPdfBytes();
    const encrypted = withEncryptDictionary(valid);
    configureNativeMocks(encrypted);
    mocks.invoke.mockImplementation(async (command: string, args: { password?: string }) => {
      if (command !== "unlock_pdf") return [];
      if (args.password === "secreta123") return Array.from(valid);
      throw "La contraseña es incorrecta o el PDF no se puede desbloquear.";
    });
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

    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("save_page_exports", expect.objectContaining({
      directory: "C:\\exports",
      files: expect.arrayContaining([
        expect.objectContaining({ name: "informe-pagina-1.pdf" }),
        expect.objectContaining({ name: "informe-pagina-2.pdf" }),
        expect.objectContaining({ name: "informe-pagina-3.pdf" }),
      ]),
    })));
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

    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("save_page_exports", expect.objectContaining({
      directory: "C:\\exports",
      files: expect.arrayContaining([
        expect.objectContaining({ name: "informe-paginas-1-2.pdf" }),
        expect.objectContaining({ name: "informe-paginas-3.pdf" }),
      ]),
    })));
  });

  it("saves a copy through Guardar como", async () => {
    render(<App />);

    clickOpenPdf();
    await screen.findByTestId("pdf-viewer");
    fireEvent.keyDown(document, { key: "s", ctrlKey: true });
    await waitFor(() => expect(savedPaths()).toContain("C:\\documentos\\informe.pdf"));
    // Los PDF se guardan como bytes en crudo, no como un arreglo JSON de números.
    expect(mocks.invoke.mock.calls.some((call) => call[0] === "save_pdf")).toBe(false);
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
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      arrayBuffer: async () => new ArrayBuffer(0),
    }));
    render(<App />);

    clickOpenPdf();

    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(screen.getByText("No se pudo abrir el PDF")).toBeTruthy();
  });
});
