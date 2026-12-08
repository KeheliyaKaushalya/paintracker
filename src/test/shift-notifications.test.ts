import { beforeEach, describe, expect, it, vi } from "vitest";
const native = vi.hoisted(() => {
  const pending: { id: number }[] = [];
  return {
    pending,
    checkPermissions: vi.fn(async () => ({ display: "granted" })),
    checkExactNotificationSetting: vi.fn(async () => ({
      exact_alarm: "denied",
    })),
    getPending: vi.fn(async () => ({ notifications: [...pending] })),
    cancel: vi.fn(
      async ({ notifications }: { notifications: { id: number }[] }) => {
        const ids = new Set(notifications.map((n) => n.id));
        for (let i = pending.length - 1; i >= 0; i--)
          if (ids.has(pending[i].id)) pending.splice(i, 1);
      },
    ),
    createChannel: vi.fn(async () => {}),
    schedule: vi.fn(
      async ({ notifications }: { notifications: { id: number }[] }) => {
        pending.push(...notifications);
      },
    ),
  };
});
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isPluginAvailable: () => true },
  registerPlugin: () => native,
}));
import {
  cancelShiftNotices,
  syncShiftNotices,
} from "../features/shifts/shiftNotifications";
import {
  defaultPrefs,
  type PlannedReminder,
} from "../features/shifts/reminderPlan";
const prefs = { ...defaultPrefs, enabled: true };
const plan = (): PlannedReminder[] => [
  {
    key: "a",
    at: Date.now() + 3600_000,
    title: "Upcoming shift",
    body: "Open PainTracker to view your roster.",
  },
];
beforeEach(() => {
  native.pending.length = 0;
  vi.clearAllMocks();
});
describe("native reminder reconciliation (mocked plugin)", () => {
  it("adds only missing notifications and keeps unrelated ones", async () => {
    native.pending.push({ id: 42 });
    const p = plan();
    await syncShiftNotices(p, prefs, () => true);
    await syncShiftNotices(p, prefs, () => true);
    expect(native.schedule).toHaveBeenCalledTimes(1);
    expect(native.pending).toHaveLength(2);
    expect(native.pending.some((n) => n.id === 42)).toBe(true);
  });
  it("cancels an assignment removed on synchronization", async () => {
    await syncShiftNotices(plan(), prefs, () => true);
    await syncShiftNotices([], prefs, () => true);
    expect(native.pending).toHaveLength(0);
    expect(native.cancel).toHaveBeenCalledTimes(1);
  });
  it("explicit cancellation removes only shift reminders", async () => {
    native.pending.push({ id: 42 });
    await syncShiftNotices(plan(), prefs, () => true);
    await cancelShiftNotices();
    expect(native.pending).toEqual([{ id: 42 }]);
  });
  it("does not schedule when the owner/session has changed", async () => {
    await syncShiftNotices(plan(), prefs, () => false);
    expect(native.schedule).not.toHaveBeenCalled();
  });
});
