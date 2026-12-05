import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import PagesPanel from "./PagesPanel";
import PasswordField from "./PasswordField";
import SidebarResizeHandle from "./SidebarResizeHandle";
import StatusBar from "./StatusBar";
import Toolbar from "./Toolbar";
import UserManual from "./UserManual";
import WelcomeScreen from "./WelcomeScreen";

afterEach(() => {
  cleanup();
});

function renderToolbar(hasDocument = true) {
  return render(
    <Toolbar
      onOpenPdf={vi.fn()}
      onEditPdf={vi.fn()}
      onSign={vi.fn()}
      onToolChange={vi.fn()}
      activeTool={null}
      onMergePdf={vi.fn()}
      mergeInProgress={false}
      onOptimizePdf={vi.fn()}
      onPrint={vi.fn()}
      onExportWord={vi.fn()}
      onExportExcel={vi.fn()}
      onExportPowerPoint={vi.fn()}
      onExportHtml={vi.fn()}
      onExportImage={vi.fn()}
      onCheckUpdates={vi.fn()}
      hasDocument={hasDocument}
    />
  );
}

describe("Toolbar", () => {
  it("disables document actions until a PDF is open", () => {
    renderToolbar(false);

    expect(screen.getByRole("button", { name: "Páginas" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Editar texto" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Firmar" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Comprimir PDF" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Imprimir" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Exportar Archivo PDF" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Abrir PDF" }).hasAttribute("disabled")).toBe(false);
  });

  it("exposes the document tools as a toolbar", () => {
    renderToolbar();

    expect(screen.getByRole("toolbar", { name: "Herramientas del documento" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Unir PDF" }).hasAttribute("disabled")).toBe(false);
    expect(screen.getByRole("button", { name: "Buscar actualizaciones" }).hasAttribute("disabled")).toBe(false);
    const exportButton = screen.getByRole("button", { name: "Exportar Archivo PDF" });
    expect(exportButton.hasAttribute("disabled")).toBe(false);
    fireEvent.click(exportButton);
    expect(screen.getByRole("menu", { name: "Formatos de exportación" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Microsoft Word" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Hoja de cálculo Excel" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Microsoft PowerPoint" }).hasAttribute("disabled")).toBe(false);
  });

  it("opens the Word export from the consolidated format menu", () => {
    const onExportWord = vi.fn();
    render(<Toolbar
      onOpenPdf={vi.fn()}
      onEditPdf={vi.fn()}
      onSign={vi.fn()}
      onToolChange={vi.fn()}
      activeTool={null}
      onMergePdf={vi.fn()}
      mergeInProgress={false}
      onOptimizePdf={vi.fn()}
      onPrint={vi.fn()}
      onExportWord={onExportWord}
      onExportExcel={vi.fn()}
      onExportPowerPoint={vi.fn()}
      onExportHtml={vi.fn()}
      onExportImage={vi.fn()}
      onCheckUpdates={vi.fn()}
      hasDocument
    />);

    fireEvent.click(screen.getByRole("button", { name: "Exportar Archivo PDF" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Microsoft Word" }));

    expect(onExportWord).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu", { name: "Formatos de exportación" })).toBeNull();
  });

  it("opens PowerPoint export from the consolidated format menu", () => {
    const onExportPowerPoint = vi.fn();
    render(<Toolbar
      onOpenPdf={vi.fn()}
      onEditPdf={vi.fn()}
      onSign={vi.fn()}
      onToolChange={vi.fn()}
      activeTool={null}
      onMergePdf={vi.fn()}
      mergeInProgress={false}
      onOptimizePdf={vi.fn()}
      onPrint={vi.fn()}
      onExportWord={vi.fn()}
      onExportExcel={vi.fn()}
      onExportPowerPoint={onExportPowerPoint}
      onExportHtml={vi.fn()}
      onExportImage={vi.fn()}
      onCheckUpdates={vi.fn()}
      hasDocument
    />);

    fireEvent.click(screen.getByRole("button", { name: "Exportar Archivo PDF" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Microsoft PowerPoint" }));

    expect(onExportPowerPoint).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu", { name: "Formatos de exportación" })).toBeNull();
  });

  it("offers PNG and JPG from the image export option", () => {
    const onExportImage = vi.fn();
    render(<Toolbar
      onOpenPdf={vi.fn()}
      onEditPdf={vi.fn()}
      onSign={vi.fn()}
      onToolChange={vi.fn()}
      activeTool={null}
      onMergePdf={vi.fn()}
      mergeInProgress={false}
      onOptimizePdf={vi.fn()}
      onPrint={vi.fn()}
      onExportWord={vi.fn()}
      onExportExcel={vi.fn()}
      onExportPowerPoint={vi.fn()}
      onExportHtml={vi.fn()}
      onExportImage={onExportImage}
      onCheckUpdates={vi.fn()}
      hasDocument
    />);

    fireEvent.click(screen.getByRole("button", { name: "Exportar Archivo PDF" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Imagen" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "PNG" }));

    expect(onExportImage).toHaveBeenCalledWith("png");
    expect(screen.queryByRole("menu", { name: "Formatos de exportación" })).toBeNull();
  });

  it("opens HTML export from the consolidated format menu", () => {
    const onExportHtml = vi.fn();
    render(<Toolbar
      onOpenPdf={vi.fn()}
      onEditPdf={vi.fn()}
      onSign={vi.fn()}
      onToolChange={vi.fn()}
      activeTool={null}
      onMergePdf={vi.fn()}
      mergeInProgress={false}
      onOptimizePdf={vi.fn()}
      onPrint={vi.fn()}
      onExportWord={vi.fn()}
      onExportExcel={vi.fn()}
      onExportPowerPoint={vi.fn()}
      onExportHtml={onExportHtml}
      onExportImage={vi.fn()}
      onCheckUpdates={vi.fn()}
      hasDocument
    />);

    fireEvent.click(screen.getByRole("button", { name: "Exportar Archivo PDF" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Página web HTML" }));

    expect(onExportHtml).toHaveBeenCalledOnce();
  });
});

describe("PagesPanel", () => {
  const baseProps = {
    fileName: undefined,
    activePath: undefined,
    onOpenPdf: vi.fn(),
    recentFiles: ["C:\\documentos\\informe.pdf", "C:\\documentos\\factura.pdf"],
    onSelectFile: vi.fn(),
    searchRequest: 0,
    collapsed: false,
    width: 258,
    onToggleCollapsed: vi.fn(),
    onResize: vi.fn(),
  };

  it("filters recent files by their visible file name", () => {
    render(<PagesPanel {...baseProps} />);

    fireEvent.click(screen.getByRole("button", { name: "Buscar documentos" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar documentos recientes" }), {
      target: { value: "factura" },
    });

    expect(screen.getByRole("button", { name: /factura\.pdf/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /informe\.pdf/ })).toBeNull();
  });

  it("opens the selected recent file", () => {
    const onSelectFile = vi.fn();
    render(<PagesPanel {...baseProps} onSelectFile={onSelectFile} />);

    fireEvent.click(screen.getByRole("button", { name: /informe\.pdf/ }));

    expect(onSelectFile).toHaveBeenCalledWith("C:\\documentos\\informe.pdf");
  });
});

describe("PagesPanel activo", () => {
  it("marca solo el archivo abierto aunque otro tenga el mismo nombre", () => {
    render(<PagesPanel
      fileName="informe.pdf"
      activePath="c:/Documentos/informe.pdf"
      onOpenPdf={vi.fn()}
      recentFiles={["C:\\documentos\\informe.pdf", "D:\\copias\\informe.pdf"]}
      onSelectFile={vi.fn()}
      searchRequest={0}
      collapsed={false}
      width={258}
      onToggleCollapsed={vi.fn()}
      onResize={vi.fn()}
    />);

    const rows = screen.getAllByRole("button", { name: /informe\.pdf/ });
    expect(rows.map((row) => row.classList.contains("active"))).toEqual([true, false]);
  });
});

describe("StatusBar", () => {
  it("announces the current document state", () => {
    render(<StatusBar fileName="informe.pdf" status="Cambios sin guardar" />);

    expect(screen.getByRole("status").textContent).toContain("Cambios sin guardar  |  informe.pdf");
  });

  it("marks the indicator only while changes are pending", () => {
    const { container, rerender } = render(<StatusBar fileName="informe.pdf" status="Cambios sin guardar" pending />);
    expect(container.querySelector(".status-dot")?.classList.contains("pending")).toBe(true);

    rerender(<StatusBar fileName="informe.pdf" status="Guardado a las 10:00" />);
    expect(container.querySelector(".status-dot")?.classList.contains("pending")).toBe(false);
  });

  it("announces local offline state without an open document", () => {
    render(<StatusBar fileName={undefined} status="Listo" />);

    expect(screen.getByRole("status").textContent).toContain("Sin conexión  |  Listo");
  });
});

describe("SidebarResizeHandle", () => {
  it("supports keyboard resizing", () => {
    const onResize = vi.fn();
    render(<SidebarResizeHandle label="documentos locales" onResize={onResize} />);

    const handle = screen.getByRole("button", { name: "Cambiar ancho de documentos locales" });
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });

    expect(onResize.mock.calls).toEqual([[-12], [12]]);
  });
});

describe("UserManual", () => {
  it("filters topics across sections by word start", () => {
    render(<UserManual onClose={vi.fn()} />);

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar en el manual" }), { target: { value: "firma" } });

    expect(screen.getByRole("heading", { name: "Firmar" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Proteger con contraseña" })).toBeNull();
    expect(screen.getByText("1 tema coincide con tu búsqueda.")).toBeTruthy();
  });

  it("ignores accents and shows an empty state", () => {
    render(<UserManual onClose={vi.fn()} />);
    const search = screen.getByRole("searchbox", { name: "Buscar en el manual" });

    fireEvent.change(search, { target: { value: "PAGINAS" } });
    expect(screen.getAllByRole("heading", { level: 4 }).length).toBeGreaterThan(0);

    fireEvent.change(search, { target: { value: "zzzz" } });
    expect(screen.getByText(/No encontramos temas/)).toBeTruthy();
  });

  it("shows shortcuts as keys and returns to a section from search", () => {
    render(<UserManual onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole("tab", { name: /Atajos y ayuda/ }));
    const keys = Array.from(document.querySelectorAll(".manual-shortcut kbd"), (key) => key.textContent);
    expect(keys).toContain("Shift");
    expect(keys).toContain("+");

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar en el manual" }), { target: { value: "firma" } });
    fireEvent.click(screen.getByRole("button", { name: "Texto y firmas" }));
    expect(screen.getByRole("tab", { name: /Texto y firmas/ }).getAttribute("aria-selected")).toBe("true");
  });
});

describe("PasswordField", () => {
  it("toggles password visibility without losing its label", () => {
    render(<>
      <label htmlFor="secret">Contraseña</label>
      <PasswordField id="secret" defaultValue="abc12345" />
    </>);

    const input = screen.getByLabelText("Contraseña") as HTMLInputElement;
    expect(input.type).toBe("password");

    fireEvent.click(screen.getByRole("button", { name: "Mostrar contraseña" }));
    expect(input.type).toBe("text");
    expect(input.value).toBe("abc12345");

    fireEvent.click(screen.getByRole("button", { name: "Ocultar contraseña" }));
    expect(input.type).toBe("password");
  });
});

describe("WelcomeScreen", () => {
  const baseProps = {
    mergeInProgress: false,
    onOpenPdf: vi.fn(),
    onOpenRecent: vi.fn(),
    onQuickAction: vi.fn(),
  };

  it("greets by time of day and lists recent files", () => {
    const onOpenRecent = vi.fn();
    render(<WelcomeScreen
      {...baseProps}
      onOpenRecent={onOpenRecent}
      recentFiles={["C:\\Docs\\contrato.pdf"]}
      now={new Date(2026, 0, 1, 9)}
    />);

    expect(screen.getByRole("heading", { name: "Buenos días" })).toBeTruthy();
    expect(screen.getByText("C:\\Docs")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /contrato\.pdf/ }));
    expect(onOpenRecent).toHaveBeenCalledWith("C:\\Docs\\contrato.pdf");
  });

  it("opens files from the drop zone and runs quick actions", () => {
    const onOpenPdf = vi.fn();
    const onQuickAction = vi.fn();
    render(<WelcomeScreen {...baseProps} onOpenPdf={onOpenPdf} onQuickAction={onQuickAction} recentFiles={[]} now={new Date(2026, 0, 1, 21)} />);

    expect(screen.getByRole("heading", { name: "Buenas noches" })).toBeTruthy();
    expect(screen.getByText(/aparecerán aquí/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Arrastra un PDF aquí/ }));
    fireEvent.click(screen.getByRole("button", { name: /Firmar/ }));

    expect(onOpenPdf).toHaveBeenCalledTimes(1);
    expect(onQuickAction).toHaveBeenCalledWith("sign");
  });

  it("disables merging while another merge runs", () => {
    render(<WelcomeScreen {...baseProps} mergeInProgress recentFiles={[]} />);

    expect((screen.getByRole("button", { name: /Unir PDF/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
