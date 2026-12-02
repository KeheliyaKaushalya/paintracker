import { useState } from "react";
import { Link } from "react-router-dom";
import { usePatients, useWards } from "../patients/hooks";
import { ErrorBox, Spinner } from "../../shared/components/ui";
import { RefreshButton } from "../../shared/components/RefreshButton";
import { isOpen } from "../../domain/clinical/alerts";
import { latestPainRound } from "../../domain/clinical/rounds";
import { dashboardGroups } from "./metrics";
import { useAuth } from "../auth/AuthProvider";
import { useOutboxItems } from "../../shared/components/background";
import "./dashboard.css";
import { todayISO, fmtStamp } from "../../domain/clinical/dates";

type AlertKind = "notes" | "pain" | "assessment";
export default function ClinicalDashboardPage() {
  const q = usePatients("active");
  const wq = useWards();
  const { session } = useAuth();
  const pending = useOutboxItems(session?.user.id);
  const [ward, setWard] = useState("");
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<AlertKind | "all">("all");
  const patients = q.data ?? [];
  const wards = [
    ...new Set([
      ...patients.map((p) => p.ward),
      ...(wq.data ?? []).filter((w) => w.active).map((w) => w.name),
    ]),
  ].sort((a, b) => a.localeCompare(b));
  const date = todayISO();
  const selected = patients.filter((p) => !ward || p.ward === ward);
  const g = dashboardGroups(selected, date);
  const alerts = [
    ...selected.flatMap((p) =>
      p.patient_alerts.filter(isOpen).map((a) => ({
        key: a.id,
        p,
        kind: "notes" as const,
        title: "Special note",
        detail: a.alert_text,
        time: a.created_at.slice(0, 10),
      })),
    ),
    ...g.severe.map((p) => {
      const r = latestPainRound(p.rounds);
      return {
        key: `pain-${p.id}`,
        p,
        kind: "pain" as const,
        title: "Severe pain",
        detail: `Rest: ${r?.pain_rest ?? "—"} · Movement: ${
          r?.pain_move ?? "—"
        }`,
        time: r?.round_date ?? "",
      };
    }),
    ...g.notAssessed.map((p) => ({
      key: `assessment-${p.id}`,
      p,
      kind: "assessment" as const,
      title: "Not assessed today",
      detail:
        "Last pain assessment: " +
        (latestPainRound(p.rounds)?.round_date ?? "Not recorded"),
      time: "",
    })),
  ];
  const noteCount = alerts.filter((a) => a.kind === "notes").length;

  const severeCount = g.severe.length;
  const notAssessedCount = g.notAssessed.length;

  const hasUrgentAlerts = noteCount > 0 || severeCount > 0;
  const categories = new Map<string, number>();
  for (const p of selected) {
    const c =
      p.category === "Other" ? p.category_note?.trim() || "Other" : p.category;
    categories.set(c, (categories.get(c) ?? 0) + 1);
  }
  const coverage = selected.length
    ? Math.round((g.assessed.length / selected.length) * 100)
    : 0;
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Clinical Dashboard</h1>
          <p className="muted">Pain Management Service Overview</p>
        </div>
        <RefreshButton keys={[["patients", "active"], ["wards"]]} />
      </div>
      {q.isLoading && <Spinner />}
      {q.error && <ErrorBox error={q.error} onRetry={() => void q.refetch()} />}
      {wq.error && (
        <ErrorBox error={wq.error} onRetry={() => void wq.refetch()} />
      )}
      {q.data && !q.error && (
        <>
          <section
            className={`card overview-alerts ${
              hasUrgentAlerts
                ? "alerts-urgent"
                : notAssessedCount > 0
                ? "alerts-reminder"
                : "alerts-clear"
            }`}
          >
            <button
              type="button"
              className="overview-alert-toggle"
              aria-expanded={open}
              aria-controls={open ? "dashboard-alert-list" : undefined}
              onClick={() => setOpen(!open)}
            >
              <span className="overview-alert-header">
                <span className="overview-alert-heading">
                  <svg
                    className="overview-alert-icon"
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M10.3 3.9 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
                    <path d="M12 9v4" />
                    <path d="M12 17h.01" />
                  </svg>

                  <span>Clinical Alerts</span>

                  <strong className="overview-alert-count">
                    {alerts.length}
                  </strong>
                </span>

                <svg
                  className={`overview-alert-chevron ${open ? "is-open" : ""}`}
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </span>

              <span className="overview-alert-summary">
                <span className={noteCount > 0 ? "alert-text-red" : ""}>
                  {noteCount} special Notes
                </span>

                <span className="alert-separator">·</span>

                <span className={severeCount > 0 ? "alert-text-red" : ""}>
                  {severeCount} Severe Pain
                </span>

                <span className="alert-separator">·</span>

                <span
                  className={notAssessedCount > 0 ? "alert-text-amber" : ""}
                >
                  {notAssessedCount} Not Assessed
                </span>
              </span>
            </button>
            {open && (
              <div id="dashboard-alert-list" className="stack-s">
                <div className="row wrap">
                  {(
                    [
                      ["all", "All"],
                      ["notes", "Special notes"],
                      ["pain", "Severe pain"],
                      ["assessment", "Not assessed"],
                    ] as const
                  ).map(([k, l]) => (
                    <button
                      key={k}
                      type="button"
                      className={`btn btn-sm ${
                        filter === k ? "btn-primary" : "btn-outline"
                      }`}
                      aria-pressed={filter === k}
                      onClick={() => setFilter(k)}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                {alerts
                  .filter((a) => filter === "all" || a.kind === filter)
                  .map((a) => (
                    <Link
                      key={a.key}
                      className="overview-alert-row"
                      to={`/patients/${a.p.id}`}
                    >
                      <span
                        className={
                          a.kind === "assessment"
                            ? "overview-amber"
                            : "overview-red"
                        }
                      >
                        {a.title}
                      </span>
                      <strong>
                        {a.p.full_name} · {a.p.ward}
                      </strong>
                      <span>{a.detail}</span>
                      <small className="muted">{a.time}</small>
                    </Link>
                  ))}
                {!alerts.some((a) => filter === "all" || a.kind === filter) && (
                  <p className="muted">No alerts in this selection.</p>
                )}
                <p className="muted">
                  Not assessed today is a reminder, not an overdue round.
                </p>
              </div>
            )}
          </section>
          <div className="row wrap">
            <h2 className="section-title" style={{ margin: 0 }}>
              Service overview
            </h2>
            <select
              aria-label="Dashboard ward"
              className="input overview-ward"
              value={ward}
              onChange={(e) => setWard(e.target.value)}
            >
              <option value="">All Wards</option>
              {wards.map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </div>
          <div className="dashboard-metrics">
            {[
              ["Active Patients", selected.length, "Currently Admitted"],
              ["Severe Pain", g.severe.length, "Latest Score ≥ 7"],
              ["Active Epidurals", g.epidural.length, "Recorded Epidural Flag"],
              [
                "Assessed Today",
                `${g.assessed.length}/${selected.length}`,
                "Daily Pain Assessments",
              ],
            ].map(([l, n, d]) => (
              <div key={l} className="card overview-metric">
                <span>{l}</span>
                <strong
                  className={
                    String(l).toLowerCase() === "severe pain"
                      ? "metric-severe"
                      : String(l).toLowerCase() === "assessed today"
                      ? "metric-assessed"
                      : undefined
                  }
                >
                  {n}
                </strong>{" "}
                <small className="muted">{d}</small>
              </div>
            ))}
          </div>
          <section className="card stack-s">
            <div className="row">
              <strong>Daily Assessment Coverage</strong>
              <strong style={{ marginLeft: "auto" }}>
                {selected.length ? `${coverage}%` : "—"}
              </strong>
            </div>
            <progress
              className="overview-progress"
              max={100}
              value={coverage}
              aria-label="Daily Assessment Coverage"
            />
            <p className="muted">
              {g.assessed.length} Assessed · {g.notAssessed.length} Not Assessed
              Today
            </p>
          </section>
          <section className="card stack-s">
            <strong>Ward Overview</strong>
            <div className="overview-table-wrap">
              <table className="overview-table">
                <thead>
                  <tr>
                    {["Ward", "Patients", "Severe", "Epidural", "Assessed"].map(
                      (h) => (
                        <th key={h} scope="col">
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {wards
                    .filter((w) => !ward || w === ward)
                    .map((w) => {
                      const x = dashboardGroups(
                        patients.filter((p) => p.ward === w),
                        date,
                      );
                      return (
                        <tr key={w}>
                          <td>
                            <button
                              type="button"
                              className="overview-ward-link"
                              onClick={() => setWard(ward === w ? "" : w)}
                            >
                              {w}
                            </button>
                          </td>
                          <td>{x.all.length}</td>
                          <td
                            className={
                              x.severe.length > 0 ? "ward-severe" : undefined
                            }
                          >
                            {x.severe.length}
                          </td>
                          <td>{x.epidural.length}</td>
                          <td>
                            {x.assessed.length}/{x.all.length}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card stack-s">
            <strong>Patient Category Distribution</strong>
            {[...categories]
              .sort(
                ([a, countA], [b, countB]) =>
                  countB - countA || a.localeCompare(b),
              )
              .map(([c, n]) => (
                <div key={c} className="overview-category">
                  <span>
                    {c.toLowerCase() === "rib fracture"
                      ? "Rib Fracture"
                      : c.toLowerCase() === "difficult airway"
                      ? "Difficult Airway"
                      : c}
                  </span>
                  <progress
                    className={`overview-progress category-progress ${
                      c === "Surgery" || c === "Postoperative"
                        ? "category-postoperative"
                        : c === "Rib fracture"
                        ? "category-rib"
                        : c === "PDPH"
                        ? "category-pdph"
                        : "category-other"
                    }`}
                    aria-label={c}
                    max={selected.length || 1}
                    value={n}
                  />
                  <strong>{n}</strong>
                </div>
              ))}
            {!categories.size && (
              <p className="muted">No patients in this selection.</p>
            )}
          </section>
          <p className="muted">
            Data last updated:{" "}
            {fmtStamp(new Date(q.dataUpdatedAt).toISOString())} ·{" "}
            {pending.length} local entries awaiting synchronization (excluded
            from counts).
          </p>
        </>
      )}
    </div>
  );
}
