import { useState, type ComponentProps } from "react";
export function PasswordInput({
  visibilityLabel = "password",
  ...props
}: Omit<ComponentProps<"input">, "type"> & { visibilityLabel?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="row" style={{ gap: 8, alignItems: "center" }}>
      <input
        {...props}
        className={props.className ?? "input"}
        type={visible ? "text" : "password"}
        style={{ minWidth: 0, flex: 1, ...props.style }}
      />
      <button
        type="button"
        className="btn btn-outline btn-sm"
        aria-label={`${visible ? "Hide" : "Show"} ${visibilityLabel}`}
        aria-pressed={visible}
        disabled={props.disabled}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? "Hide" : "Show"}
      </button>
    </div>
  );
}
