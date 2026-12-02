import type { InputHTMLAttributes } from "react";
import "./date-input.css";

type DateInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value"
> & {
  value: string;
};

export function DateInput({
  value,
  className = "input",
  ...props
}: DateInputProps) {
  return (
    <span className="iso-date-field">
      <span
        className={`iso-date-display ${className}`}
        aria-hidden="true"
      >
        <span className={!value ? "iso-date-placeholder" : undefined}>
          {value || "YYYY-MM-DD"}
        </span>

        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M16 3v4M8 3v4M3 10h18" />
        </svg>
      </span>

      <input
        {...props}
        type="date"
        className="iso-date-native"
        value={value}
      />
    </span>
  );
}