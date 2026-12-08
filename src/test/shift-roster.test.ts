import { describe, it, expect } from "vitest";
import type { ShiftAssignment, ShiftTemplate } from "../domain/clinical/models";
import {
  isAssignedTo,
  monthBounds,
  moveMonth,
  overlapAssignments,
  runningRoster,
  shiftWindow,
  visibleTemplates,
  weekStart,
} from "../domain/clinical/shifts";
import {
  defaultPrefs,
  notificationIds,
  reminderPlan,
  isShiftNotification,
} from "../features/shifts/reminderPlan";
const template = (
  id: string,
  start: string,
  end: string,
  active = true,
): ShiftTemplate => ({
  id,
  name: id,
  start_time: start,
  end_time: end,
  active,
  created_at: "2026-01-01T00:00:00Z",
});
const day = template("day", "08:00", "20:00");
const night = template("night", "20:00", "08:00", false);
const late = template("late", "07:00", "10:00");
const row = (
  d: string,
  t: string,
  staff: string[],
  names: string[] = [],
): ShiftAssignment => ({
  id: `${d}-${t}`,
  shift_date: d,
  template_id: t,
  assignee_id: staff[0] ?? null,
  assignee_name: null,
  note: null,
  assigned_by: "admin",
  updated_at: "2026-01-01T00:00:00Z",
  shift_assignment_members: [
    ...staff.map((profile_id) => ({
      id: profile_id,
      assignment_id: `${d}-${t}`,
      profile_id,
      external_name: null,
    })),
    ...names.map((external_name) => ({
      id: external_name,
      assignment_id: `${d}-${t}`,
      profile_id: null,
      external_name,
    })),
  ],
});
const yesterday = row("2026-12-03", "night", ["a", "b"], ["Visiting"]);
const today = row("2026-12-04", "day", ["a", "c"]);
describe("Shift Management V2", () => {
  it("finds every registered member, not only the compatibility field", () => {
    expect(isAssignedTo(yesterday, "b")).toBe(true);
    expect(isAssignedTo(yesterday, "Visiting")).toBe(false);
  });
  it("preserves archived templates with existing assignments", () => {
    expect(visibleTemplates([day, night], [yesterday], "2026-12-03")).toEqual([
      day,
      night,
    ]);
    expect(visibleTemplates([day, night], [yesterday], "2026-12-04")).toEqual([
      day,
    ]);
  });
  it("shows yesterday’s archived overnight assignment before 08:00", () => {
    expect(
      runningRoster(
        [day, night],
        [yesterday],
        new Date(2026, 11, 4, 7).getTime(),
      ),
    ).toEqual([{ date: "2026-12-03", template: night }]);
  });
  it("detects adjacent-day overlaps without flagging touching shifts", () => {
    expect(
      overlapAssignments(
        [yesterday, today],
        [day, night, late],
        "2026-12-04",
        late,
        ["b"],
        [" visiting "],
      ),
    ).toHaveLength(2);
    expect(
      overlapAssignments(
        [yesterday],
        [day, night],
        "2026-12-04",
        day,
        ["a"],
        [],
      ),
    ).toHaveLength(0);
  });
  it("handles Monday weeks, leap years and cross-year navigation", () => {
    expect(weekStart("2026-12-04")).toBe("2026-11-30");
    expect(monthBounds("2028-02-05").to).toBe("2028-02-29");
    expect(moveMonth("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("schedules all configured reminder offsets for the correct person only", () => {
    const plan = reminderPlan([yesterday, today], [day, night], "b", {
      ...defaultPrefs,
      enabled: true,
      offsets: [60, 15, -1, 60],
    });
    const w = shiftWindow("2026-12-03", "20:00", "08:00");
    expect(plan.map((p) => p.at)).toEqual([
      (w.start - 3600) * 1000,
      (w.start - 900) * 1000,
      w.end * 1000,
    ]);
    expect(
      reminderPlan([today], [day], "b", { ...defaultPrefs, enabled: true }),
    ).toEqual([]);
  });
  it("uses stable, reserved and distinct notification ids and honors disable", () => {
    const p = reminderPlan([yesterday], [night], "b", {
      ...defaultPrefs,
      enabled: true,
    });
    const ids = notificationIds(p, "channel");
    expect(ids).toEqual(notificationIds(p, "channel"));
    expect(new Set(ids.map((n) => n.id)).size).toBe(ids.length);
    expect(ids.every((n) => isShiftNotification(n.id))).toBe(true);
    expect(reminderPlan([yesterday], [night], "b", defaultPrefs)).toEqual([]);
  });
});
