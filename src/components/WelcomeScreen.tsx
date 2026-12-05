import type { ComponentType } from "react";
import {
  ChevronRight,
  Clock,
  FileText,
  FileUp,
  Files,
  LayoutGrid,
  Minimize2,
  PenLine,
  ShieldCheck,
  WifiOff,
  type LucideProps,
} from "lucide-react";

/** Tareas que se pueden empezar desde el inicio sin tener un PDF abierto. */
export type QuickAction = "merge" | "word" | "sign" | "compress" | "protect" | "pages";

interface QuickActionItem {
  id: QuickAction;
  icon: ComponentType<LucideProps>;
  label: string;
  hint: string;
}

const quickActions: QuickActionItem[] = [
  { id: "merge", icon: Files, label: "Unir PDF", hint: "Combina varios archivos" },
  { id: "word", icon: FileText, label: "Convertir a Word", hint: "Texto editable" },
  { id: "sign", icon: PenLine, label: "Firmar", hint: "Dibuja o usa tu firma" },
  { id: "compress", icon: Minimize2, label: "Comprimir", hint: "Reduce el tamaño" },
  { id: "protect", icon: ShieldCheck, label: "Proteger", hint: "Agrega contraseña" },
  { id: "pages", icon: LayoutGrid, label: "Organizar páginas", hint: "Rota, mueve o elimina" },
];

interface WelcomeScreenProps {
  recentFiles: string[];
  mergeInProgress: boolean;
  onOpenPdf: () => void;
  onOpenRecent: (path: string) => void;
  onQuickAction: (action: QuickAction) => void;
  /** Hora usada para el saludo; se puede fijar en pruebas. */
  now?: Date;
}

function greeting(date: Date): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Buenos días";
  if (hour >= 12 && hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

function splitPath(path: string): { name: string; folder: string } {
  const parts = path.split(/[\\/]/);
  const name = parts.pop() || path;
  return { name, folder: parts.join("\\") };
}

function WelcomeScreen({ recentFiles, mergeInProgress, onOpenPdf, onOpenRecent, onQuickAction, now = new Date() }: WelcomeScreenProps) {
  const recent = recentFiles.slice(0, 6);

  return (
    <div className="home">
      <div className="home-main">
        <p className="home-eyebrow">SOLUTIONS PDF · ESPACIO LOCAL</p>
        <h1 className="home-title">{greeting(now)}</h1>
        <p className="home-copy">¿Con qué documento trabajamos hoy?</p>

        <button type="button" className="home-dropzone" onClick={onOpenPdf}>
          <span className="home-dropzone-icon" aria-hidden="true"><FileUp size={26} strokeWidth={1.7} /></span>
          <span className="home-dropzone-copy">
            <strong>Arrastra un PDF aquí</strong>
            <span>o haz clic para buscarlo en tu equipo</span>
          </span>
          <span className="home-dropzone-button" aria-hidden="true">Abrir PDF</span>
        </button>
        <p className="home-hint">
          Atajo <kbd>Ctrl</kbd>+<kbd>O</kbd>
        </p>

        <h2 className="home-section-title">Accesos rápidos</h2>
        <ul className="home-actions">
          {quickActions.map(({ id, icon: Icon, label, hint }) => (
            <li key={id}>
              <button
                type="button"
                className="home-action"
                disabled={id === "merge" && mergeInProgress}
                onClick={() => onQuickAction(id)}
              >
                <span className="home-action-icon" aria-hidden="true"><Icon size={18} /></span>
                <span className="home-action-copy">
                  <strong>{label}</strong>
                  <span>{hint}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <p className="home-footnote">
          <WifiOff size={14} aria-hidden="true" />
          Sin conexión. Tus archivos no salen de este dispositivo.
        </p>
      </div>

      <aside className="home-recent" aria-labelledby="home-recent-title">
        <h2 className="home-section-title" id="home-recent-title">
          <Clock size={14} aria-hidden="true" />
          Recientes
        </h2>
        {recent.length > 0 ? (
          <ul className="home-recent-list">
            {recent.map((path) => {
              const { name, folder } = splitPath(path);
              return (
                <li key={path}>
                  <button type="button" className="home-recent-item" title={path} onClick={() => onOpenRecent(path)}>
                    <span className="home-recent-icon" aria-hidden="true">PDF</span>
                    <span className="home-recent-copy">
                      <strong>{name}</strong>
                      <span>{folder}</span>
                    </span>
                    <ChevronRight size={15} className="home-recent-chevron" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="home-recent-empty">
            Los documentos que abras aparecerán aquí para volver a ellos con un clic.
          </p>
        )}
      </aside>
    </div>
  );
}

export default WelcomeScreen;
