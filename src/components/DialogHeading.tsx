import type { ReactNode } from "react";

interface DialogHeadingProps {
  /** Id del título, para el aria-labelledby del diálogo. */
  id: string;
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}

/** Encabezado de diálogo con icono, título y descripción opcional. */
function DialogHeading({ id, icon, title, children }: DialogHeadingProps) {
  return (
    <div className="dialog-heading">
      <span className="dialog-heading-icon" aria-hidden="true">{icon}</span>
      <div className="dialog-heading-copy">
        <h2 id={id}>{title}</h2>
        {children && <p>{children}</p>}
      </div>
    </div>
  );
}

export default DialogHeading;
