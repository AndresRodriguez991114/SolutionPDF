interface StatusBarProps {
  fileName: string | undefined;
  status: string;
  /** Hay cambios sin guardar: el indicador cambia de color. */
  pending?: boolean;
}

function StatusBar({ fileName, status, pending = false }: StatusBarProps) {
  return (
    <footer className="statusbar" role="status" aria-live="polite">
      <span className="status-left">
        <span className={`status-dot ${pending ? "pending" : ""}`} aria-hidden="true" />
        Almacenamiento local
      </span>

      <span>
        {fileName ? `${status}  |  ${fileName}` : `Sin conexión  |  ${status}`}
      </span>
    </footer>
  );
}

export default StatusBar;
