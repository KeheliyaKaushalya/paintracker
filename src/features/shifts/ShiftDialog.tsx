import { useId, type ReactNode } from "react";
import { useDialogKeyboard } from "../../shared/components/ui";
export function ShiftDialog({
  title,
  children,
  onClose,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const ref = useDialogKeyboard(busy, onClose);
  const id = useId();
  return (
    <div
      className="dialog-backdrop"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="dialog shift-dialog stack"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shift-between">
          <h2 id={id}>{title}</h2>
          <button
            className="btn btn-outline btn-sm"
            aria-label="Close dialog"
            disabled={busy}
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
