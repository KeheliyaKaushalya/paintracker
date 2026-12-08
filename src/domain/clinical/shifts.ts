import { hhmm, todayISO, toUnixSeconds } from "./dates";
import type { ShiftAssignment, ShiftTemplate } from "./models";

/** Add (or subtract) days from a YYYY-MM-DD date. */
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return todayISO(new Date(y, m - 1, d + n));
}

/** Start and end of a shift that begins on `date`, in unix seconds. A shift whose end is not after its start runs overnight. */
export function shiftWindow(date: string, start: string, end: string) {
  const s = hhmm(start);
  const e = hhmm(end);
  return {
    start: toUnixSeconds(date, s),
    end: toUnixSeconds(e <= s ? addDays(date, 1) : date, e),
  };
}

/** Shifts running right now. After midnight, a night shift still belongs to yesterday's date. */
export function currentShifts<
  T extends { id: string; start_time: string; end_time: string },
>(templates: T[], now: number = Date.now()): { date: string; template: T }[] {
  const nowSec = Math.floor(now / 1000);
  const out: { date: string; template: T }[] = [];
  const today = todayISO(new Date(now));
  for (const template of templates) {
    for (const date of [addDays(today, -1), today]) {
      const w = shiftWindow(date, template.start_time, template.end_time);
      if (w.start <= nowSec && nowSec < w.end) out.push({ date, template });
    }
  }
  return out;
}

// All shift dates/times retain the existing local hospital-device convention.
export const rosterMembers = (a?: ShiftAssignment) =>
  a?.shift_assignment_members ?? [];
export const isAssignedTo = (a: ShiftAssignment | undefined, userId: string) =>
  rosterMembers(a).some((m) => m.profile_id === userId);
export const rosterAt = (
  rows: ShiftAssignment[],
  date: string,
  templateId: string,
) => rows.find((a) => a.shift_date === date && a.template_id === templateId);
export function visibleTemplates(
  templates: ShiftTemplate[],
  rows: ShiftAssignment[],
  date: string,
) {
  return templates.filter((t) => t.active || !!rosterAt(rows, date, t.id));
}
export function runningRoster(
  templates: ShiftTemplate[],
  rows: ShiftAssignment[],
  now = Date.now(),
) {
  return currentShifts(templates, now).filter(
    ({ date, template }) =>
      template.active || !!rosterAt(rows, date, template.id),
  );
}
export function weekStart(date: string) {
  const day = new Date(`${date}T12:00:00`).getDay();
  return addDays(date, -((day + 6) % 7));
}
export function monthBounds(date: string) {
  const [year, month] = date.split("-").map(Number);
  return {
    from: `${date.slice(0, 7)}-01`,
    to: todayISO(new Date(year, month, 0)),
  };
}
export function moveMonth(date: string, n: number) {
  const [year, month] = date.split("-").map(Number);
  return todayISO(new Date(year, month - 1 + n, 1));
}
export function overlapAssignments(
  rows: ShiftAssignment[],
  templates: ShiftTemplate[],
  date: string,
  template: ShiftTemplate,
  ids: string[],
  names: string[],
) {
  const w = shiftWindow(date, template.start_time, template.end_time);
  const normalized = new Set(names.map((n) => n.trim().toLowerCase()));
  return rows.flatMap((a) => {
    if (a.shift_date === date && a.template_id === template.id) return [];
    const t = templates.find((x) => x.id === a.template_id);
    if (!t) return [];
    const other = shiftWindow(a.shift_date, t.start_time, t.end_time);
    if (w.start >= other.end || other.start >= w.end) return [];
    return rosterMembers(a)
      .filter((m) =>
        m.profile_id
          ? ids.includes(m.profile_id)
          : normalized.has((m.external_name ?? "").trim().toLowerCase()),
      )
      .map((m) => ({ member: m, date: a.shift_date, template: t }));
  });
}
