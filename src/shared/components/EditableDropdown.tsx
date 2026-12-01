import { useEffect, useRef, useState } from "react";
import "./EditableDropdown.css";

export function EditableDropdown({
  id,
  options,
  value,
  onChange,
  invalid,
  describedBy,
  placeholder,
}: {
  id: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
  placeholder?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = filter
    ? options.filter((o) =>
        o.toLowerCase().includes(value.trim().toLowerCase()),
      )
    : options;
  const listId = `${id}-options`;
  function close() {
    setOpen(false);
    setActive(-1);
    setFilter(false);
  }
  function choose(option: string) {
    onChange(option);
    input.current?.focus();
    close();
  }
  useEffect(() => {
    if (!open) return;
    function outside(e: MouseEvent) {
      if (!root.current?.contains(e.target as Node)) {
        setOpen(false);
        setActive(-1);
        setFilter(false);
      }
    }
    document.addEventListener("click", outside);
    return () => document.removeEventListener("click", outside);
  }, [open]);
  useEffect(() => {
    if (!open || active < 0) return;
    const option = document.getElementById(`${listId}-${active}`);
    const menu = root.current?.querySelector<HTMLElement>(
      ".editable-dropdown-menu",
    );
    if (!option || !menu) return;
    const item = option.getBoundingClientRect();
    const bounds = menu.getBoundingClientRect();
    if (item.top < bounds.top) menu.scrollTop -= bounds.top - item.top;
    else if (item.bottom > bounds.bottom)
      menu.scrollTop += item.bottom - bounds.bottom;
  }, [open, active, listId]);
  return (
    <div
      className="editable-dropdown"
      ref={root}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <div className="editable-dropdown-control">
        <input
          ref={input}
          id={id}
          className="input"
          placeholder={placeholder}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && matches.length > 0}
          aria-controls={open && matches.length > 0 ? listId : undefined}
          aria-activedescendant={
            open && active >= 0 && active < matches.length
              ? `${listId}-${active}`
              : undefined
          }
          aria-invalid={invalid}
          aria-describedby={describedBy}
          autoComplete="off"
          value={value}
          onFocus={() => {
            setOpen(true);
            setFilter(false);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setFilter(true);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setOpen(true);
              setActive((i) =>
                matches.length === 0
                  ? -1
                  : e.key === "ArrowDown"
                  ? Math.min(i + 1, matches.length - 1)
                  : i <= 0
                  ? matches.length - 1
                  : i - 1,
              );
            } else if (e.key === "Enter" && open) {
              e.preventDefault();
              if (active >= 0 && matches[active]) choose(matches[active]);
              else close();
            } else if (e.key === "Escape" && open) {
              e.preventDefault();
              e.stopPropagation();
              close();
            } else if (e.key === "Tab") close();
          }}
        />
        <button
          type="button"
          className="editable-dropdown-toggle"
          tabIndex={-1}
          aria-label={open ? "Hide options" : "Show options"}
          aria-expanded={open}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (open) close();
            else {
              input.current?.focus();
              setFilter(false);
              setActive(-1);
              setOpen(true);
            }
          }}
        >
          <span aria-hidden="true">▾</span>
        </button>
      </div>
      {open && matches.length > 0 && (
        <div className="editable-dropdown-menu">
          <div id={listId} role="listbox" aria-label="Suggested values">
            {matches.map((option, i) => (
              <div
                key={option}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={option === value}
                className={`editable-dropdown-option${
                  i === active ? " is-active" : ""
                }`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(option)}
              >
                {option}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
