import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { useProfiles } from "../patients/hooks";
import { Icon } from "../../shared/components/Icon";
import { RefreshButton } from "../../shared/components/RefreshButton";
import {
  Empty,
  ErrorBox,
  Segmented,
  Spinner,
  Tag,
} from "../../shared/components/ui";
import { hhmm, todayISO } from "../../domain/clinical/dates";
import {
  addDays,
  isAssignedTo,
  monthBounds,
  moveMonth,
  rosterAt,
  rosterMembers,
  runningRoster,
  shiftWindow,
  visibleTemplates,
  weekStart,
} from "../../domain/clinical/shifts";
import type {
  Profile,
  ShiftAssignment,
  ShiftTemplate,
} from "../../domain/clinical/models";
import { useShiftAssignments, useShiftTemplates } from "./hooks";
import { AssignmentEditor } from "./AssignmentEditor";
import { ReminderSettings } from "./ReminderSettings";
import { readPrefs } from "./shiftNotifications";
import { ShiftTemplatesAdmin } from "../admin/ShiftTemplatesAdmin";
import "./shift-management.css";

type View = "Day" | "Week" | "Month";
type Tab = "Roster" | "My shifts" | "Shift templates";
const fmt = (d: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", opts);
const dayLabel = (d: string) =>
  fmt(d, { weekday: "long", day: "numeric", month: "long" });
const rangeLabel = (d: string) => fmt(d, { day: "numeric", month: "short" });
const hours = (t: ShiftTemplate) =>
  `${hhmm(t.start_time)}–${hhmm(t.end_time)}${
    t.end_time <= t.start_time ? " (+1 day)" : ""
  }`;
const initials = (n: string) =>
  n
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || "")
    .join("")
    .toUpperCase() || "?";
const staffName = (
  m: ReturnType<typeof rosterMembers>[number],
  profiles: Profile[],
) =>
  m.profile_id
    ? profiles.find((p) => p.id === m.profile_id)?.full_name ||
      "Historical staff"
    : m.external_name || "Unnamed staff";
const inactiveMember = (
  m: ReturnType<typeof rosterMembers>[number],
  profiles: Profile[],
) =>
  !!m.profile_id &&
  !profiles.some(
    (p) =>
      p.id === m.profile_id &&
      p.active &&
      p.activated_at &&
      p.account_status === "approved",
  );
const shiftIcon = (t: ShiftTemplate) =>
  hhmm(t.start_time) >= "18:00" || hhmm(t.start_time) < "06:00"
    ? "moon"
    : "sun";
function ShiftCard({
  date,
  template,
  assignment,
  profiles,
  userId,
  onEdit,
}: {
  date: string;
  template: ShiftTemplate;
  assignment?: ShiftAssignment;
  profiles: Profile[];
  userId: string;
  onEdit: () => void;
}) {
  const members = rosterMembers(assignment);
  return (
    <article className="card shift-card">
      <div className="shift-between">
        <div className="shift-identity">
          <span className="shift-symbol">
            <Icon name={shiftIcon(template)} />
          </span>
          <div>
            <h3>{template.name}</h3>
            <p className="hint">
              {hours(template)}
              {!template.active ? " · Archived template" : ""}
            </p>
          </div>
        </div>
        <Tag tone={members.length ? "good" : "warn"}>
          {members.length ? `${members.length} assigned` : "Unassigned"}
        </Tag>
      </div>
      {members.some((m) => inactiveMember(m, profiles)) &&
        date >= todayISO() && (
          <div className="shift-warning">
            Includes unavailable registered staff. Review this assignment.
          </div>
        )}
      {members.length ? (
        <div className="shift-member-list">
          {members.map((m) => {
            const p = profiles.find((p) => p.id === m.profile_id);
            const name = staffName(m, profiles);
            return (
              <div className="shift-person-row" key={m.id}>
                <span className="shift-avatar">{initials(name)}</span>
                <div className="shift-person">
                  <strong>{name}</strong>
                  <small>
                    {m.profile_id
                      ? `${p?.role ?? "Historical profile"}${
                          m.profile_id === userId ? " · You" : ""
                        }${p && !p.active ? " · Inactive" : ""}`
                      : "External staff"}
                  </small>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="shift-empty">No staff assigned to this shift.</p>
      )}
      {assignment?.note && (
        <p className="shift-note">
          <strong>Note:</strong> {assignment.note}
        </p>
      )}
      <div className="shift-actions">
        <button
          className="btn btn-outline btn-sm"
          aria-label={`${
            members.length ? "Edit Assignment" : "Assign Staff"
          } for ${template.name} on ${date}`}
          onClick={onEdit}
        >
          <Icon name={members.length ? "edit" : "plus"} />
          {members.length ? "Edit Assignment" : "Assign Staff"}
        </button>
      </div>
    </article>
  );
}
export function ShiftsPage() {
  const { profile } = useAuth();
  const userId = profile?.id ?? "";
  const admin = profile?.role === "admin";
  const [now, setNow] = useState(Date.now);
  const today = todayISO(new Date(now));
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const [tab, setTab] = useState<Tab>("Roster");
  const [view, setView] = useState<View>("Week");
  const [date, setDate] = useState(today);
  const [mineOnly, setMineOnly] = useState(false);
  const [personal, setPersonal] = useState<"Upcoming" | "History">("Upcoming");
  const [personalMonth, setPersonalMonth] = useState(today);
  const [editor, setEditor] = useState<{
    date: string;
    template: string;
  } | null>(null);
  const [reminders, setReminders] = useState(false);
  const q = useShiftTemplates(true);
  const p = useProfiles();
  const templates = q.data ?? [];
  const profiles = p.data ?? [];
  const active = templates.filter((t) => t.active);
  const start = weekStart(date);
  const month = monthBounds(date);
  const bounds =
    view === "Month"
      ? month
      : view === "Week"
      ? { from: start, to: addDays(start, 6) }
      : { from: date, to: date };
  const roster = useShiftAssignments(bounds.from, bounds.to);
  const current = useShiftAssignments(addDays(today, -1), today);
  const upcoming = useShiftAssignments(addDays(today, -1), addDays(today, 14));
  const personalBounds = monthBounds(personalMonth);
  const personalRoster = useShiftAssignments(
    addDays(personalBounds.from, -1),
    personalBounds.to,
  );
  const rows = roster.data ?? [];
  const todays = current.data ?? [];
  const running = runningRoster(templates, todays, now);
  const todayTemplates = visibleTemplates(templates, todays, today);
  const covered = todayTemplates.filter(
    (t) => rosterMembers(rosterAt(todays, today, t.id)).length > 0,
  ).length;
  const selected = visibleTemplates(templates, rows, date).filter(
    (t) => !mineOnly || isAssignedTo(rosterAt(rows, date, t.id), userId),
  );
  const shiftDays =
    view === "Month"
      ? Array.from({ length: Number(month.to.slice(-2)) }, (_, i) =>
          addDays(month.from, i),
        )
      : Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const navigateDate = (n: number) =>
    setDate((d) =>
      view === "Month"
        ? moveMonth(d, n)
        : addDays(d, n * (view === "Week" ? 7 : 1)),
    );
  const personalEntries = (personalRoster.data ?? [])
    .filter(
      (a) =>
        isAssignedTo(a, userId) &&
        (a.shift_date >= personalBounds.from ||
          (personal === "Upcoming" &&
            personalBounds.from === monthBounds(today).from)),
    )
    .flatMap((a) => {
      const t = templates.find((t) => t.id === a.template_id);
      if (!t) return [];
      const w = shiftWindow(a.shift_date, t.start_time, t.end_time);
      return personal === "Upcoming"
        ? w.end * 1000 > now
          ? [{ a, t, w }]
          : []
        : w.end * 1000 <= now
        ? [{ a, t, w }]
        : [];
    })
    .sort((a, b) =>
      personal === "Upcoming" ? a.w.start - b.w.start : b.w.start - a.w.start,
    );
  const nextShifts = (upcoming.data ?? [])
    .filter((a) => isAssignedTo(a, userId))
    .flatMap((a) => {
      const t = templates.find((t) => t.id === a.template_id);
      if (!t) return [];
      const w = shiftWindow(a.shift_date, t.start_time, t.end_time);
      return w.end * 1000 > now ? [{ a, t, w }] : [];
    })
    .sort((a, b) => a.w.start - b.w.start)
    .slice(0, 3);
  const prefs = readPrefs(userId);
  function changePersonal(v: "Upcoming" | "History") {
    setPersonal(v);
    setPersonalMonth(today);
  }
  function chooseEditor(t?: ShiftTemplate) {
    const target = t ?? active[0];
    if (target) setEditor({ date, template: target.id });
  }
  return (
    <div className="shift-management stack">
      <div className="page-head shift-page-head">
        <div>
          <h1>Shifts</h1>
          <p className="muted">Manage duty schedules and staff coverage</p>
        </div>
        <div className="shift-header-actions">
          <RefreshButton keys={[["shifts"], ["profiles"]]} />
          <button
            className="btn btn-outline btn-sm"
            onClick={() => setReminders(true)}
          >
            <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
            </svg>
            Reminders
          </button>
          <button
            className="btn btn-primary btn-sm"
            disabled={!active.length || q.isError || p.isError || p.isPending}
            onClick={() => chooseEditor()}
          >
            <Icon name="plus" />
            Assign Staff
          </button>
        </div>
      </div>

      {tab === "Roster" &&
        !q.isPending &&
        !p.isPending &&
        !q.isError &&
        !p.isError && (
          <div className="shift-summary-grid">
            <section className="card shift-summary">
              <div className="shift-between">
                <p className="shift-eyebrow">ON DUTY NOW</p>
                <Tag tone={current.isError ? "warn" : "primary"}>
                  {current.isError ? "Unavailable" : "Current shifts"}
                </Tag>
              </div>
              {current.isPending ? (
                <Spinner />
              ) : current.isError ? (
                <ErrorBox
                  error={current.error}
                  onRetry={() => void current.refetch()}
                />
              ) : !running.length ? (
                <p className="hint">No scheduled shift is in progress.</p>
              ) : (
                running.map(({ date: d, template: t }) => {
                  const members = rosterMembers(rosterAt(todays, d, t.id));
                  const w = shiftWindow(d, t.start_time, t.end_time);
                  const progress = Math.min(
                    100,
                    Math.max(
                      0,
                      ((now / 1000 - w.start) / (w.end - w.start)) * 100,
                    ),
                  );
                  return (
                    <div className="shift-running" key={`${d}-${t.id}`}>
                      <div className="shift-identity">
                        <span className="shift-symbol">
                          <Icon name={shiftIcon(t)} />
                        </span>
                        <div>
                          <h2>{t.name}</h2>
                          <p className="hint">{hours(t)}</p>
                        </div>
                      </div>
                      <strong>
                        {members.length
                          ? `${members.length} staff assigned`
                          : "Unassigned"}
                      </strong>
                      <p className="hint">
                        {members
                          .map(
                            (m) =>
                              `${staffName(m, profiles)}${
                                inactiveMember(m, profiles) ? " (inactive)" : ""
                              }`,
                          )
                          .join(", ") || "No staff assigned"}
                      </p>
                      <div
                        className="shift-progress"
                        role="progressbar"
                        aria-label={`${t.name} elapsed`}
                        aria-valuenow={Math.round(progress)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <span style={{ width: `${progress}%` }} />
                      </div>
                      <div className="shift-between hint">
                        <span>Started {hhmm(t.start_time)}</span>
                        <span>Ends {hhmm(t.end_time)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </section>
            <section className="card shift-summary">
              <h3>Today's Coverage</h3>
              {current.isError ? (
                <p className="hint">Coverage Unavailable.</p>
              ) : current.isPending ? (
                <Spinner />
              ) : (
                <div className="shift-metrics">
                  <div>
                    <strong>{todayTemplates.length}</strong>
                    <small>Shifts</small>
                  </div>
                  <div>
                    <strong className="shift-good">{covered}</strong>
                    <small>Assigned</small>
                  </div>
                  <div>
                    <strong className="shift-warn">
                      {todayTemplates.length - covered}
                    </strong>
                    <small>Unassigned</small>
                  </div>
                </div>
              )}
              {current.isSuccess && !current.isError && (
                <div
                  className={
                    todayTemplates.length > covered
                      ? "shift-warning"
                      : "shift-callout"
                  }
                >
                  {todayTemplates.length > covered
                    ? `${todayTemplates.length - covered} shift${
                        todayTemplates.length - covered === 1 ? "" : "s"
                      } still need${
                        todayTemplates.length - covered === 1 ? "s" : ""
                      } staff today. `
                    : ""}
                  Assignment counts do not imply adequate clinical coverage.
                </div>
              )}
            </section>
          </div>
        )}
      <Segmented<Tab>
        label="Shift sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: "Roster", label: "Roster" },
          { value: "My shifts", label: "My Shifts" },
          ...(admin
            ? [{ value: "Shift templates" as const, label: "Shift Templates" }]
            : []),
        ]}
      />
      {q.isPending || p.isPending ? (
        <Spinner />
      ) : q.isError || p.isError ? (
        <ErrorBox
          error={q.error ?? p.error}
          onRetry={() => {
            void q.refetch();
            void p.refetch();
          }}
        />
      ) : tab === "Roster" ? (
        <div className="shift-roster-columns">
          <div className="stack shift-roster-main">
            <section className="card shift-calendar stack">
              <div className="shift-between shift-calendar-top">
                <Segmented<View>
                  label="Calendar view"
                  value={view}
                  onChange={setView}
                  options={["Day", "Week", "Month"].map((v) => ({
                    value: v as View,
                    label: v,
                  }))}
                />
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => setDate(today)}
                >
                  Today
                </button>
              </div>
              <div className="shift-period-nav">
                <button
                  className="btn btn-outline btn-sm shift-arrow"
                  aria-label="Previous period"
                  onClick={() => navigateDate(-1)}
                >
                  ‹
                </button>
                <strong className="shift-period">
                  {view === "Month"
                    ? fmt(date, { month: "long", year: "numeric" })
                    : view === "Week"
                    ? `${rangeLabel(start)} – ${rangeLabel(
                        addDays(start, 6),
                      )} ${addDays(start, 6).slice(0, 4)}`
                    : fmt(date, {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                </strong>
                <button
                  className="btn btn-outline btn-sm shift-arrow"
                  aria-label="Next period"
                  onClick={() => navigateDate(1)}
                >
                  ›
                </button>
              </div>
              {view !== "Day" && (
                <div
                  className={`shift-calendar-grid ${
                    view === "Month" ? "month" : ""
                  }`}
                >
                  {view === "Month" &&
                    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
                      (d) => (
                        <small key={d} className="shift-weekday">
                          {d}
                        </small>
                      ),
                    )}
                  {view === "Month" &&
                    Array.from(
                      {
                        length:
                          (new Date(`${month.from}T12:00:00`).getDay() + 6) % 7,
                      },
                      (_, i) => <span key={`blank-${i}`} />,
                    )}
                  {shiftDays.map((d) => {
                    const ts = visibleTemplates(templates, rows, d);
                    const assigned = ts.filter(
                      (t) => rosterMembers(rosterAt(rows, d, t.id)).length > 0,
                    ).length;
                    const hasMine = rows.some(
                      (a) => a.shift_date === d && isAssignedTo(a, userId),
                    );
                    return (
                      <button
                        key={d}
                        className={`shift-date ${
                          date === d ? "selected" : ""
                        } ${d === today ? "today" : ""}`}
                        aria-label={
                          roster.isSuccess && !roster.isError
                            ? `${dayLabel(d)}, ${assigned} of ${
                                ts.length
                              } shifts assigned`
                            : dayLabel(d)
                        }
                        aria-pressed={date === d}
                        onClick={() => setDate(d)}
                      >
                        {view === "Week" && (
                          <small>{fmt(d, { weekday: "short" })}</small>
                        )}
                        <strong>{Number(d.slice(-2))}</strong>
                        <span className="shift-dots">
                          {!roster.isPending && !roster.isError && (
                            <>
                              {assigned > 0 && <i className="good" />}
                              {assigned < ts.length && <i className="warn" />}
                              {hasMine && <i className="mine" />}
                            </>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="shift-legend">
                <span>
                  <i className="good" />
                  Assigned
                </span>
                <span>
                  <i className="warn" />
                  Unassigned
                </span>
                <span>
                  <i className="mine" />
                  My Shift
                </span>
              </div>
            </section>
            <div className="shift-between shift-day-head">
              <div>
                <h2>
                  {date === today ? "Today, " : ""}
                  {dayLabel(date)}
                </h2>
                <p className="hint">
                  {roster.isSuccess && !roster.isError
                    ? `${selected.length} shift${
                        selected.length === 1 ? "" : "s"
                      } · ${selected.reduce(
                        (n, t) =>
                          n + rosterMembers(rosterAt(rows, date, t.id)).length,
                        0,
                      )} staff assignments`
                    : "Roster unavailable or loading"}
                </p>
              </div>
              <label className="shift-check">
                <input
                  type="checkbox"
                  checked={mineOnly}
                  onChange={(e) => setMineOnly(e.target.checked)}
                />
                My Shifts Only
              </label>
            </div>
            {roster.isPending ? (
              <Spinner />
            ) : roster.isError ? (
              <ErrorBox
                error={roster.error}
                onRetry={() => void roster.refetch()}
              />
            ) : selected.length ? (
              selected.map((t) => (
                <ShiftCard
                  key={t.id}
                  date={date}
                  template={t}
                  assignment={rosterAt(rows, date, t.id)}
                  profiles={profiles}
                  userId={userId}
                  onEdit={() => chooseEditor(t)}
                />
              ))
            ) : (
              <Empty
                title={
                  mineOnly
                    ? "No personal shifts on this date"
                    : "No shifts set up"
                }
              >
                {mineOnly
                  ? "Turn off My shifts only to see the entire roster."
                  : "An administrator can create shift templates."}
              </Empty>
            )}
          </div>
          <aside className="stack shift-sidebar">
            <section className="card shift-summary">
              <div className="shift-between">
                <h3>My Next Shifts</h3>
                <Icon name="calendar" />
              </div>
              {upcoming.isPending ? (
                <Spinner />
              ) : upcoming.isError ? (
                <p className="hint">Upcoming Shifts Unavailable.</p>
              ) : nextShifts.length ? (
                nextShifts.map(({ a, t }) => (
                  <div className="shift-next" key={a.id}>
                    <strong>{t.name}</strong>
                    <small>
                      {fmt(a.shift_date, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })}{" "}
                      · {hours(t)}
                    </small>
                  </div>
                ))
              ) : (
                <p className="hint">
                  No upcoming assignments in the next 14 days.
                </p>
              )}
              <button
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setTab("My shifts");
                  setPersonal("Upcoming");
                  setPersonalMonth(today);
                }}
              >
                View My Schedule
              </button>
            </section>
            <section className="card shift-summary">
              <div className="shift-between">
                <h3>Shift Reminders</h3>
                <Tag tone={prefs.enabled ? "good" : undefined}>
                  {prefs.enabled ? "On" : "Off"}
                </Tag>
              </div>
              <p className="hint">
                {prefs.enabled
                  ? `${prefs.offsets.length} reminder timings selected.`
                  : "Set up personal reminders for your shifts."}
              </p>
              {prefs.enabled && (
                <p className="hint">
                  {prefs.delivery === "device"
                    ? "Device notifications · Android"
                    : "In-app notifications only"}
                </p>
              )}
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setReminders(true)}
              >
                Reminder Settings
              </button>
            </section>
            <section className="card shift-summary">
              <h3>Roster Guide</h3>
              <div className="shift-legend">
                <span>
                  <i className="good" />
                  Staff Assigned
                </span>
              </div>
              <div className="shift-legend">
                <span>
                  <i className="warn" />
                  No Staff Assigned
                </span>
              </div>
              <p className="hint">
                No fixed staff limit. External names are for roster display
                only.
              </p>
            </section>
          </aside>
        </div>
      ) : tab === "My shifts" ? (
        <>
          <section className="card shift-summary">
            <h2>My Shifts</h2>
            <p className="hint">
              {profile?.full_name || "Your account"} · {profile?.role}
            </p>
            <Segmented<"Upcoming" | "History">
              label="Personal roster"
              value={personal}
              onChange={changePersonal}
              options={[
                { value: "Upcoming", label: "Upcoming" },
                { value: "History", label: "History" },
              ]}
            />
            <div className="shift-period-nav">
              <button
                className="btn btn-outline btn-sm shift-arrow"
                aria-label="Previous month"
                onClick={() => setPersonalMonth((d) => moveMonth(d, -1))}
              >
                ‹
              </button>
              <strong className="shift-period">
                {fmt(personalMonth, { month: "long", year: "numeric" })}
              </strong>
              <button
                className="btn btn-outline btn-sm shift-arrow"
                aria-label="Next month"
                onClick={() => setPersonalMonth((d) => moveMonth(d, 1))}
              >
                ›
              </button>
            </div>
          </section>
          {personalRoster.isPending ? (
            <Spinner />
          ) : personalRoster.isError ? (
            <ErrorBox
              error={personalRoster.error}
              onRetry={() => void personalRoster.refetch()}
            />
          ) : !personalEntries.length ? (
            <Empty title={`No ${personal.toLowerCase()} shifts in this month`}>
              Use the month controls to browse your assignments.
            </Empty>
          ) : (
            personalEntries.map(({ a, t, w }) => (
              <section className="card shift-card" key={a.id}>
                <div className="shift-between">
                  <div className="shift-identity">
                    <span className="shift-symbol">
                      <Icon name={shiftIcon(t)} />
                    </span>
                    <div>
                      <h3>{t.name}</h3>
                      <p className="hint">
                        {dayLabel(a.shift_date)} · {hours(t)}
                      </p>
                    </div>
                  </div>
                  <Tag tone={w.end * 1000 <= now ? undefined : "good"}>
                    {w.end * 1000 <= now
                      ? "Past shift"
                      : w.start * 1000 <= now
                      ? "In progress"
                      : "Upcoming"}
                  </Tag>
                </div>
                {a.note && <p className="shift-note">{a.note}</p>}
                <div className="shift-actions">
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setDate(a.shift_date);
                      setView("Day");
                      setTab("Roster");
                      setMineOnly(false);
                    }}
                  >
                    View Roster
                  </button>
                </div>
              </section>
            ))
          )}
        </>
      ) : admin ? (
        <ShiftTemplatesAdmin />
      ) : null}
      {editor && (
        <AssignmentEditor
          initialDate={editor.date}
          initialTemplate={editor.template}
          templates={templates}
          profiles={profiles}
          userId={userId}
          onClose={() => setEditor(null)}
          onSaved={(d) => {
            setDate(d);
            setTab("Roster");
            setEditor(null);
          }}
        />
      )}
      {reminders && (
        <ReminderSettings userId={userId} onClose={() => setReminders(false)} />
      )}
    </div>
  );
}
