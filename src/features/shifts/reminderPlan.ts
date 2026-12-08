import type {
  ShiftAssignment,
  ShiftTemplate,
} from "../../domain/clinical/models";
import { isAssignedTo, shiftWindow } from "../../domain/clinical/shifts";
export const reminderOptions = [
  [1440, "24 hours before"],
  [720, "12 hours before"],
  [120, "2 hours before"],
  [60, "1 hour before"],
  [30, "30 minutes before"],
  [15, "15 minutes before"],
  [0, "When the shift starts"],
  [-1, "When the shift ends"],
] as const;
export type ReminderPrefs = {
  enabled: boolean;
  delivery: "device" | "app";
  offsets: number[];
  sound: boolean;
  vibration: boolean;
};
export const defaultPrefs: ReminderPrefs = {
  enabled: false,
  delivery: "device",
  offsets: [60, 15],
  sound: true,
  vibration: true,
};
export type PlannedReminder = {
  key: string;
  at: number;
  title: string;
  body: string;
};
export function reminderPlan(
  rows: ShiftAssignment[],
  templates: ShiftTemplate[],
  user: string,
  prefs: ReminderPrefs,
): PlannedReminder[] {
  if (!prefs.enabled) return [];
  return rows
    .filter((a) => isAssignedTo(a, user))
    .flatMap((a) => {
      const t = templates.find((t) => t.id === a.template_id);
      if (!t) return [];
      const w = shiftWindow(a.shift_date, t.start_time, t.end_time);
      return [...new Set(prefs.offsets)]
        .filter((n) => reminderOptions.some((o) => o[0] === n))
        .map((offset) => {
          const at = (offset === -1 ? w.end : w.start - offset * 60) * 1000;
          return {
            key: `${user}:${a.id}:${offset}:${at}`,
            at,
            title:
              offset === -1
                ? "Shift ends"
                : offset === 0
                ? "Shift starts"
                : "Upcoming shift",
            body: "Open PainTracker to view your roster.",
          };
        });
    })
    .sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
}
// A reserved positive signed-int range; collision resolution is deterministic within a plan.
export const isShiftNotification = (id: number) =>
  id >= 1_500_000_000 && id < 2_000_000_000;
export function notificationIds(plan: PlannedReminder[], channel: string) {
  const used = new Set<number>();
  return plan.map((p) => {
    let h = 2166136261;
    for (const c of p.key + channel)
      h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    let id = 1_500_000_000 + ((h >>> 0) % 500_000_000);
    while (used.has(id)) id = id === 1_999_999_999 ? 1_500_000_000 : id + 1;
    used.add(id);
    return { ...p, id };
  });
}
