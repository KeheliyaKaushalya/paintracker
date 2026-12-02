import { useEffect, useId, useMemo, useState } from "react";
import type { ComponentProps } from "react";
import { PatientCard } from "./PatientCard";
import { displayLabel } from "../../domain/clinical/labels";
import { isOpen, needsMyAck } from "../../domain/clinical/alerts";
import { todayISO } from "../../domain/clinical/dates";
import { dashboardGroups } from "../dashboard/metrics";
import "./patient-groups.css";

type GroupMode = "ward" | "category" | "none";

type PatientCardProps = ComponentProps<typeof PatientCard>;
type BoardPatient = PatientCardProps["patient"];

type Props = {
  patients: BoardPatient[];
  nameOf: PatientCardProps["nameOf"];
  searching: boolean;
  userId?: string;
  isUrgent: (patient: BoardPatient) => boolean;
};

type IndicatorKind = "urgent" | "severe" | "new-alert" | "open-alert";

const GROUP_OPTIONS = [
  { value: "ward", label: "Ward" },
  { value: "category", label: "Category" },
  { value: "none", label: "None" },
] as const;

function preferenceKey(userId?: string) {
  return `paintracker:patient-grouping:${userId ?? "default"}`;
}

function readPreference(userId?: string): GroupMode {
  try {
    const saved = localStorage.getItem(preferenceKey(userId));

    if (saved === "ward" || saved === "category" || saved === "none") {
      return saved;
    }
  } catch {
    // Use the default when storage is unavailable.
  }

  return "ward";
}

function ClinicalIndicator({
  kind,
  count,
  label,
  pluralLabel,
  description,
}: {
  kind: IndicatorKind;
  count: number | null;
  label: string;
  pluralLabel?: string;
  description: string;
}) {
  const text = count === 1 ? label : pluralLabel ?? label;

  return (
    <span
      className={[
        "patient-group-indicator",
        `patient-group-${kind}`,
        count === 0 || count === null ? "is-zero" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      title={description}
      aria-label={
        count === null
          ? `${description}: unavailable`
          : `${count} ${description}`
      }
    >
      {count ?? "—"} {text}
    </span>
  );
}

export function PatientGroups({
  patients,
  nameOf,
  searching,
  userId,
  isUrgent,
}: Props) {
  const instanceId = useId();

  const [mode, setMode] = useState<GroupMode>(() => readPreference(userId));

  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const [searchCollapsed, setSearchCollapsed] = useState<Set<string>>(
    () => new Set(),
  );

  useEffect(() => {
    if (!searching) {
      setSearchCollapsed(new Set());
    }
  }, [searching]);

  const date = todayISO();

  const groups = useMemo(() => {
    const grouped = new Map<string, BoardPatient[]>();

    if (mode === "none") return [];

    for (const patient of patients) {
      const name =
        mode === "ward"
          ? patient.ward || "Unassigned Ward"
          : patient.category || "Other";

      const existing = grouped.get(name);

      if (existing) {
        existing.push(patient);
      } else {
        grouped.set(name, [patient]);
      }
    }

    return Array.from(grouped.entries())
      .map(([name, members]) => {
        const clinical = dashboardGroups(members, date);

        return {
          name,
          patients: members,

          // Latest round contains the Urgent review tag.
          urgentCount: members.filter(isUrgent).length,

          // Same severe pain calculation as the dashboard.
          severeCount: clinical.severe.length,

          // Patients with alerts requiring my acknowledgement.
          newAlertCount: userId
            ? members.filter((patient) =>
                patient.patient_alerts.some((alert) =>
                  needsMyAck(alert, userId),
                ),
              ).length
            : null,

          // Patients with at least one unresolved alert.
          openAlertCount: members.filter((patient) =>
            patient.patient_alerts.some(isOpen),
          ).length,
        };
      })
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: "base",
        }),
      );
  }, [patients, mode, isUrgent, userId, date]);

  function changeMode(next: GroupMode) {
    setMode(next);
    setExpanded(new Set());
    setSearchCollapsed(new Set());

    try {
      localStorage.setItem(preferenceKey(userId), next);
    } catch {
      // Grouping works without persistent storage.
    }
  }

  function toggleGroup(name: string) {
    if (searching) {
      setSearchCollapsed((current) => {
        const next = new Set(current);

        if (next.has(name)) {
          next.delete(name);
        } else {
          next.add(name);
        }

        return next;
      });

      return;
    }

    setExpanded((current) => {
      const next = new Set(current);

      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }

      return next;
    });
  }

  function expandAll() {
    if (searching) {
      setSearchCollapsed(new Set());
      return;
    }

    setExpanded(new Set(groups.map((group) => group.name)));
  }

  function collapseAll() {
    if (searching) {
      setSearchCollapsed(new Set(groups.map((group) => group.name)));

      return;
    }

    setExpanded(new Set());
  }

  return (
    <div className="patient-groups">
      <div className="patient-group-toolbar">
        <div className="patient-group-toolbar-heading">
          <span className="label">Group By</span>

          <span className="muted">
            {patients.length} {patients.length === 1 ? "Patient" : "Patients"}
          </span>
        </div>

        <div
          className="patient-group-options"
          role="group"
          aria-label="Group patients by"
        >
          {GROUP_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`patient-group-option ${
                mode === option.value ? "active" : ""
              }`}
              aria-pressed={mode === option.value}
              onClick={() => changeMode(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {mode === "none" ? (
        <div className="patient-group-list">
          {patients.map((patient) => (
            <PatientCard key={patient.id} patient={patient} nameOf={nameOf} />
          ))}
        </div>
      ) : (
        <>
          {groups.length > 0 && (
            <div className="patient-group-actions">
              <span className="muted">
                {groups.length}{" "}
                {mode === "ward"
                  ? groups.length === 1
                    ? "Ward"
                    : "Wards"
                  : groups.length === 1
                  ? "Category"
                  : "Categories"}
              </span>

              <div className="patient-group-action-buttons">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={expandAll}
                >
                  Expand All
                </button>

                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={collapseAll}
                >
                  Collapse All
                </button>
              </div>
            </div>
          )}

          {groups.map((group, index) => {
            const open = searching
              ? !searchCollapsed.has(group.name)
              : expanded.has(group.name);

            const title =
              mode === "category" ? displayLabel(group.name) : group.name;

            const panelId = `${instanceId}-${mode}-${index}`;

            return (
              <section
                key={`${mode}-${group.name}`}
                className={`patient-group card ${open ? "is-open" : ""}`}
              >
                <button
                  type="button"
                  className="patient-group-header"
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() => toggleGroup(group.name)}
                >
                  {/* Ward or category icon */}
                  <span className="patient-group-icon">
                    {mode === "ward" ? (
                      <svg
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <rect x="4" y="3" width="16" height="18" rx="2" />

                        <path d="M12 6v6M9 9h6M9 21v-5h6v5" />
                      </svg>
                    ) : (
                      <svg
                        width="22"
                        height="22"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <rect x="5" y="4" width="14" height="17" rx="2" />

                        <path d="M9 4V2h6v2M9 10h6M9 14h6M9 18h4" />
                      </svg>
                    )}
                  </span>

                  {/* Ward or category information */}
                  <span className="patient-group-info">
                    <strong className="patient-group-title">{title}</strong>

                    <span className="patient-group-count muted">
                      {group.patients.length}{" "}
                      {group.patients.length === 1 ? "Patient" : "Patients"}
                    </span>
                  </span>

                  {/* Four indicators in a 2 × 2 grid */}
                  <span className="patient-group-indicators">
                    <ClinicalIndicator
                      kind="urgent"
                      count={group.urgentCount}
                      label="Urgent"
                      description="patients requiring urgent review"
                    />

                    <ClinicalIndicator
                      kind="severe"
                      count={group.severeCount}
                      label="Severe Pain"
                      description="patients with severe pain"
                    />

                    <ClinicalIndicator
                      kind="new-alert"
                      count={group.newAlertCount}
                      label="New Alert"
                      pluralLabel="New Alerts"
                      description="patients with unacknowledged alerts"
                    />

                    <ClinicalIndicator
                      kind="open-alert"
                      count={group.openAlertCount}
                      label="Open Alert"
                      pluralLabel="Open Alerts"
                      description="patients with unresolved alerts"
                    />
                  </span>

                  {/* Expansion chevron */}
                  <svg
                    className={`patient-group-chevron ${open ? "is-open" : ""}`}
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>

                <div id={panelId} hidden={!open}>
                  {open && (
                    <div className="patient-group-body">
                      {group.patients.map((patient) => (
                        <PatientCard
                          key={patient.id}
                          patient={patient}
                          nameOf={nameOf}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
