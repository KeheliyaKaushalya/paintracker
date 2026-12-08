import { RIB_REASONS, RIB_INJURIES } from "../../domain/clinical/constants";
import type { PatientFormValues } from "../../domain/patients/schemas";
import { Field } from "../../shared/components/ui";
import { Choice, Section } from "./PatientFormControls";
import "./rib-fracture.css";
import { displayLabel } from "../../domain/clinical/labels";

type Props = {
  f: PatientFormValues;
  set: <K extends keyof PatientFormValues>(
    k: K,
    v: PatientFormValues[K],
  ) => void;
  err: (k: string) => string | undefined;
};

export function RibFractureFields({ f, set, err }: Props) {
  function ribs(key: "rib_right" | "rib_left", label: string) {
    return (
      <div className="stack-s" role="group" aria-label={label}>
        <span className="label">{label}</span>
        <div className="rib-grid">
          {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              className={`chip ${f[key].includes(n) ? "active" : ""}`}
              aria-pressed={f[key].includes(n)}
              onClick={() =>
                set(
                  key,
                  f[key].includes(n)
                    ? f[key].filter((x) => x !== n)
                    : [...f[key], n].sort((a, b) => a - b),
                )
              }
            >
              {n}
            </button>
          ))}
        </div>
        {err(key) && (
          <span className="field-error" role="alert">
            {err(key)}
          </span>
        )}
      </div>
    );
  }

  return (
    <Section title="Rib Fracture Details" open>
      <span className="hint">Reason, fractured ribs, associated injuries</span>

      <Choice
        label="Reason"
        value={f.rib_reason}
        options={RIB_REASONS}
        onChange={(v) => {
          set("rib_reason", v);
          if (v !== "Other") set("rib_reason_other", "");
        }}
      />

      {err("rib_reason") && (
        <span className="field-error" role="alert">
          {err("rib_reason")}
        </span>
      )}

      {f.rib_reason === "Other" && (
        <Field
          id="rib_reason_other"
          label="Other reason"
          error={err("rib_reason_other")}
        >
          <input
            className="input"
            value={f.rib_reason_other}
            maxLength={500}
            placeholder="Other reason (type)"
            onChange={(e) => set("rib_reason_other", e.target.value)}
          />
        </Field>
      )}

      {ribs("rib_right", "Fractured Ribs — Right (R)")}
      {ribs("rib_left", "Fractured Ribs — Left (L)")}

      <div
        className="stack-s"
        role="group"
        aria-label="Other associated thoracic injuries"
      >
        <span className="label">Other associated thoracic injuries</span>

        <div className="chips">
          {RIB_INJURIES.map((v) => (
            <button
              key={displayLabel(v)}
              type="button"
              className={`chip ${f.rib_injuries.includes(v) ? "active" : ""}`}
              aria-pressed={f.rib_injuries.includes(v)}
              onClick={() =>
                set(
                  "rib_injuries",
                  f.rib_injuries.includes(v)
                    ? f.rib_injuries.filter((x) => x !== v)
                    : [...f.rib_injuries, v],
                )
              }
            >
              {displayLabel(v)}
            </button>
          ))}
        </div>

        {err("rib_injuries") && (
          <span className="field-error" role="alert">
            {err("rib_injuries")}
          </span>
        )}
      </div>

      <Field
        id="rib_injury_other"
        label="Other injury"
        error={err("rib_injury_other")}
      >
        <input
          className="input"
          value={f.rib_injury_other}
          maxLength={500}
          placeholder="Other injury (type)"
          onChange={(e) => set("rib_injury_other", e.target.value)}
        />
      </Field>
    </Section>
  );
}
