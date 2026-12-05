import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Files,
  FolderOpen,
  Globe,
  Image,
  Minimize2,
  MoreHorizontal,
  Pencil,
  Highlighter,
  PenLine,
  Presentation,
  Printer,
  RefreshCw,
  Type,
} from "lucide-react";
import type { PageImageFormat } from "../PDF/pdfUtils";

export type PdfTool = "text" | "signature" | "highlight" | null;

interface ToolbarProps {
  onOpenPdf: () => void;
  onEditPdf: () => void;
  onSign: () => void;
  onToolChange: (tool: PdfTool) => void;
  activeTool: PdfTool;
  onMergePdf: () => void;
  mergeInProgress: boolean;
  onOptimizePdf: () => void;
  onPrint: () => void;
  onExportWord: () => void;
  onExportExcel: () => void;
  onExportPowerPoint: () => void;
  onExportHtml: () => void;
  onExportImage: (format: PageImageFormat) => void;
  onCheckUpdates: () => void;
  hasDocument: boolean;
}

function Toolbar({
  onOpenPdf,
  onEditPdf,
  onSign,
  onToolChange,
  activeTool,
  onMergePdf,
  mergeInProgress,
  onOptimizePdf,
  onPrint,
  onExportWord,
  onExportExcel,
  onExportPowerPoint,
  onExportHtml,
  onExportImage,
  onCheckUpdates,
  hasDocument,
}: ToolbarProps) {
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [imageMenuOpen, setImageMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportMenuOpen) return undefined;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !exportMenuRef.current?.contains(event.target)) {
        setExportMenuOpen(false);
        setImageMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExportMenuOpen(false);
        setImageMenuOpen(false);
      }
    };
    window.document.addEventListener("mousedown", closeOnOutsideClick);
    window.document.addEventListener("keydown", closeOnEscape);
    return () => {
      window.document.removeEventListener("mousedown", closeOnOutsideClick);
      window.document.removeEventListener("keydown", closeOnEscape);
    };
  }, [exportMenuOpen]);

  const selectExport = (callback: () => void) => {
    setExportMenuOpen(false);
    setImageMenuOpen(false);
    callback();
  };

  return (
    <div className="toolbar" role="toolbar" aria-label="Herramientas del documento">
      <button
        type="button"
        className="tool-button primary"
        onClick={onOpenPdf}
      >
        <FolderOpen size={21} strokeWidth={1.75} />
        <span>Abrir PDF</span>
      </button>

      <span className="toolbar-divider" aria-hidden="true" />

      <button
        type="button"
        className="tool-button"
        onClick={onEditPdf}
        disabled={!hasDocument}
        title={hasDocument ? "Editar las páginas del PDF" : "Abre un PDF primero"}
      >
        <Pencil size={21} strokeWidth={1.75} />
        <span>Páginas</span>
      </button>

      <button
        type="button"
        className={`tool-button ${activeTool === "text" ? "active" : ""}`}
        onClick={() => onToolChange(activeTool === "text" ? null : "text")}
        disabled={!hasDocument}
        title="Selecciona texto para editarlo o haz clic para agregar texto"
      >
        <Type size={21} strokeWidth={1.75} />
        <span>Editar texto</span>
      </button>

      <button
        type="button"
        className={`tool-button ${activeTool === "signature" ? "active" : ""}`}
        onClick={onSign}
        disabled={!hasDocument}
        title="Crear o usar una firma guardada"
      >
        <PenLine size={21} strokeWidth={1.75} />
        <span>Firmar</span>
      </button>

      <button
        type="button"
        className={`tool-button ${activeTool === "highlight" ? "active" : ""}`}
        onClick={() => onToolChange(activeTool === "highlight" ? null : "highlight")}
        disabled={!hasDocument}
        title="Selecciona texto para resaltarlo"
      >
        <Highlighter size={21} strokeWidth={1.75} />
        <span>Resaltar</span>
      </button>

      <span className="toolbar-divider" aria-hidden="true" />

      <button
        type="button"
        className="tool-button"
        onClick={onMergePdf}
        disabled={mergeInProgress}
        title="Unir este PDF con otros documentos"
      >
        <Files size={21} strokeWidth={1.75} />
        <span>Unir PDF</span>
      </button>

      <button
        type="button"
        className="tool-button"
        onClick={onOptimizePdf}
        disabled={!hasDocument}
        title={hasDocument ? "Guardar una copia comprimida" : "Abre un PDF primero"}
      >
        <Minimize2 size={21} strokeWidth={1.75} />
        <span>Comprimir PDF</span>
      </button>

      <button
        type="button"
        className="tool-button"
        onClick={onPrint}
        disabled={!hasDocument}
        title={hasDocument ? "Imprimir el PDF" : "Abre un PDF primero"}
      >
        <Printer size={21} strokeWidth={1.75} />
        <span>Imprimir</span>
      </button>

      <span className="toolbar-divider" aria-hidden="true" />

      <div className="export-menu-anchor" ref={exportMenuRef}>
        <button
          type="button"
          className={`tool-button export-trigger ${exportMenuOpen ? "active" : ""}`}
          onClick={() => {
            setExportMenuOpen((open) => !open);
            setImageMenuOpen(false);
          }}
          disabled={!hasDocument}
          title={hasDocument ? "Exportar este PDF a otro formato" : "Abre un PDF primero"}
          aria-haspopup="menu"
          aria-expanded={exportMenuOpen}
        >
          <FileText size={21} strokeWidth={1.75} />
          <span>Exportar Archivo PDF</span>
          <ChevronDown className="export-trigger-chevron" size={13} aria-hidden="true" />
        </button>
        {exportMenuOpen && (
          <div className="export-format-menu" role="menu" aria-label="Formatos de exportación">
            <button type="button" role="menuitem" onClick={() => selectExport(onExportWord)}>
              <FileText size={18} aria-hidden="true" />
              <span>Microsoft Word</span>
            </button>
            <button type="button" role="menuitem" onClick={() => selectExport(onExportExcel)}>
              <FileSpreadsheet size={18} aria-hidden="true" />
              <span>Hoja de cálculo Excel</span>
            </button>
            <button type="button" role="menuitem" onClick={() => selectExport(onExportPowerPoint)}>
              <Presentation size={18} aria-hidden="true" />
              <span>Microsoft PowerPoint</span>
            </button>
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={imageMenuOpen}
              onClick={() => setImageMenuOpen((open) => !open)}
            >
              <Image size={18} aria-hidden="true" />
              <span>Imagen</span>
              <ChevronDown className="export-submenu-chevron" size={14} aria-hidden="true" />
            </button>
            {imageMenuOpen && (
              <div className="export-image-options" role="menu" aria-label="Formato de imagen">
                <button type="button" role="menuitem" onClick={() => selectExport(() => onExportImage("png"))}>PNG</button>
                <button type="button" role="menuitem" onClick={() => selectExport(() => onExportImage("jpg"))}>JPG</button>
              </div>
            )}
            <button type="button" role="menuitem" onClick={() => selectExport(onExportHtml)}>
              <Globe size={18} aria-hidden="true" />
              <span>Página web HTML</span>
            </button>
            <button type="button" role="menuitem" disabled title="Próximamente">
              <MoreHorizontal size={18} aria-hidden="true" />
              <span>Más formatos <small>Próximamente</small></span>
            </button>
          </div>
        )}
      </div>

      <div className="toolbar-spacer" />

      <button
        type="button"
        className="update-button"
        onClick={onCheckUpdates}
        title="Información de actualizaciones"
        aria-label="Buscar actualizaciones"
      >
        <RefreshCw size={15} strokeWidth={2} aria-hidden="true" />
        <span>Buscar actualizaciones</span>
      </button>
    </div>
  );
}

export default Toolbar;