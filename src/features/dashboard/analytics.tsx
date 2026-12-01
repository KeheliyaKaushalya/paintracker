import type { ReactNode } from "react";
import { painLevel, painWord } from "../../domain/clinical/pain";
import { Link } from "react-router-dom";
import type { PatientFull } from "../../domain/clinical/models";
import { effectiveRounds } from "../../domain/clinical/rounds";
import { todayISO, fmtStamp } from "../../domain/clinical/dates";
import { isActiveMed } from "../../domain/clinical/meds";
import { dashboardGroups, painDistribution, painTrends } from "./metrics";
import type { Cell } from "../../infrastructure/platform/export";

export function recentActivity(patients: PatientFull[]) {
  return patients
    .flatMap((p) => {
      const event = (
        id: string,
        time: string | null,
        actor: string | null,
        label: string,
      ) => ({ id, time: time ?? "", actor, label, patient: p });
      return [
        event(
          `admit-${p.id}`,
          p.created_at,
          p.created_by,
          "Patient registered",
        ),
        ...effectiveRounds(p.rounds).map((r) =>
          event(
            r.id,
            r.created_at,
            r.created_by,
            `${r.kind === "pain" ? "Pain" : "Ward"} round recorded`,
          ),
        ),
        ...p.patient_meds.flatMap((m) => [
          event(
            `start-${m.id}`,
            m.started_at,
            m.started_by,
            `Medication started: ${m.drug}`,
          ),
          event(
            `end-${m.id}`,
            m.ended_at,
            m.ended_by,
            `Medication ended: ${m.drug}`,
          ),
        ]),
        ...p.patient_alerts.flatMap((a) => [
          event(a.id, a.created_at, a.created_by, "Clinical alert recorded"),
          event(
            `resolved-${a.id}`,
            a.resolved_at,
            a.resolved_by,
            "Clinical alert resolved",
          ),
        ]),
      ];
    })
    .filter((e) => e.time)
    .sort((a, b) => b.time.localeCompare(a.time))
    .slice(0, 15);
}
export function lastSevenDays() {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return todayISO(d);
  });
}
export function reportRows(
  patients: PatientFull[],
  date: string,
  ward: string,
): Cell[][] {
  const g = dashboardGroups(patients, date);
  const dist = painDistribution(patients);
  return [
    ["Clinical dashboard", date],
    ["Ward", ward || "All wards"],
    ["Scope", "Available active patients; aggregate counts"],
    ["Metric", "Count"],
    ...Object.entries(g).map(([k, v]) => [k, v.length]),
    ...Object.entries(dist).map(([k, v]) => [`Pain ${k}`, v]),
    ["Ward", "Active", "Requires review", "Assessed today"],
    ...[...new Set(patients.map((p) => p.ward))].sort().map((w) => {
      const x = dashboardGroups(
        patients.filter((p) => p.ward === w),
        date,
      );
      return [w, x.all.length, x.attention.length, x.assessed.length];
    }),
    ["Category", "Active"],
    ...[...new Set(patients.map((p) => p.category))]
      .sort()
      .map((c) => [c, patients.filter((p) => p.category === c).length]),
    ["Date", "Mean rest", "Rest n", "Mean movement", "Movement n"],
    ...painTrends(patients, lastSevenDays()).map((t) => [
      t.date,
      t.rest.mean?.toFixed(1),
      t.rest.n,
      t.move.mean?.toFixed(1),
      t.move.n,
    ]),
  ];
}
export function Analytics({
  patients,
  date,
  nameOf,
  onWard,
  onCategory,
}: {
  patients: PatientFull[];
  date: string;
  nameOf: (id: string) => string;
  onWard: (w: string) => void;
  onCategory: (c: string) => void;
}) {
  const dist = painDistribution(patients);
  const trends = painTrends(patients, lastSevenDays());
  const meds = new Map<string, number>();
  for (const p of patients)
    for (const drug of new Set(
      p.patient_meds.filter(isActiveMed).map((m) => m.drug),
    ))
      meds.set(drug, (meds.get(drug) ?? 0) + 1);
  return (
    <>
      <section className="card stack-s dashboard-analytics">
        <h2>Latest pain severity</h2>
        {(
          [
            ["Severe (7–10)", dist.high, "high"],
            ["Moderate (4–6)", dist.mid, "mid"],
            ["Mild (0–3)", dist.low, "low"],
            ["Missing scores", dist.missing, "missing"],
          ] as const
        ).map(([label, n, level]) => (
          <div key={label}>
            <div>
              {label}: {n}
            </div>
            <progress
              className={`dashboard-bar dashboard-bar--${level}`}
              max={patients.length || 1}
              value={n}
              aria-label={`${label}: ${n} patients`}
            />
          </div>
        ))}
        <p className="muted">
          Highest recorded rest or movement score in latest effective pain
          round.
        </p>
      </section>
      <section className="card stack-s dashboard-analytics">
        <h2>Pain trends · 7 days</h2>
        <p className="muted">Average pain scores out of 10 · Active patients</p>
        {trends.map((t) => (
          <div key={t.date} className="dashboard-trend">
            <strong>{t.date === date ? `${t.date} · Today` : t.date}</strong>
            {(
              [
                ["Rest", t.rest],
                ["Movement", t.move],
              ] as const
            ).map(([label, v]) => {
              const score = v.mean === null ? null : Number(v.mean.toFixed(1));
              return (
                <div key={label}>
                  <span>
                    {label}: {score === null ? "—" : score.toFixed(1)}
                  </span>
                  {score !== null && (
                    <progress
                      className={`dashboard-bar dashboard-bar--${painLevel(
                        score,
                      )}`}
                      max={10}
                      value={score}
                      aria-label={`${label} mean ${score.toFixed(
                        1,
                      )}, ${painWord(score)}`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </section>
      <AnalyticsSection title="Daily assessment coverage">
        <p>
          {dashboardGroups(patients, date).assessed.length} of {patients.length}{" "}
          active patients assessed today
        </p>
        <progress
          max={patients.length || 1}
          value={dashboardGroups(patients, date).assessed.length}
        />
        <p className="muted">Coverage only; no prescribed schedule.</p>
      </AnalyticsSection>
      <AnalyticsSection title="Ward overview">
        {[...new Set(patients.map((p) => p.ward))].sort().map((w) => {
          const g = dashboardGroups(
            patients.filter((p) => p.ward === w),
            date,
          );
          return (
            <button
              key={w}
              className="btn btn-outline dashboard-breakdown"
              onClick={() => onWard(w)}
            >
              {w}: {g.all.length} active · {g.attention.length} review ·{" "}
              {g.assessed.length} assessed
            </button>
          );
        })}
      </AnalyticsSection>
      <AnalyticsSection title="Category overview">
        {[...new Set(patients.map((p) => p.category))].sort().map((c) => (
          <button
            key={c}
            className="btn btn-outline dashboard-breakdown"
            onClick={() => onCategory(c)}
          >
            {c}: {patients.filter((p) => p.category === c).length}
          </button>
        ))}
      </AnalyticsSection>
      <AnalyticsSection title="Medication monitoring">
        <p className="muted">Active patients per recorded drug</p>
        {[...meds]
          .sort((a, b) => b[1] - a[1])
          .map(([drug, n]) => (
            <div key={drug}>
              {drug}: {n}
            </div>
          ))}
        {!meds.size && <p>No active medications recorded.</p>}
      </AnalyticsSection>
      <AnalyticsSection title="Recent clinical activity">
        {recentActivity(patients).map((e) => (
          <div key={e.id}>
            <Link to={`/patients/${e.patient.id}`}>{e.patient.full_name}</Link>{" "}
            · {e.label}
            <div className="muted">
              {fmtStamp(e.time)} · {e.actor ? nameOf(e.actor) : "Unknown"}
            </div>
          </div>
        ))}
        <p className="muted">
          Latest 15 available events for active patients. Full history and dose
          changes are in the patient timeline.
        </p>
      </AnalyticsSection>
    </>
  );
}
export function AnalyticsSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="card dashboard-analytics dashboard-collapsible">
      <summary>{title}</summary>
      <div className="stack-s dashboard-section-body">{children}</div>
    </details>
  );
}
