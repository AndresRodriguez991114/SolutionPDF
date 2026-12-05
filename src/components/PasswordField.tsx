import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

type PasswordFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

/** Campo de contraseña con un botón para mostrar u ocultar lo escrito. */
function PasswordField({ className = "", disabled, ...props }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const label = visible ? "Ocultar contraseña" : "Mostrar contraseña";

  return (
    <div className="password-field">
      <input
        {...props}
        className={`password-input ${className}`.trim()}
        type={visible ? "text" : "password"}
        disabled={disabled}
      />
      <button
        type="button"
        className="password-visibility"
        aria-label={label}
        title={label}
        aria-pressed={visible}
        disabled={disabled}
        onClick={() => setVisible((value) => !value)}
      >
        {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
      </button>
    </div>
  );
}

export default PasswordField;
