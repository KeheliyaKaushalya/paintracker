import { Capacitor, registerPlugin } from "@capacitor/core";
import {
  defaultPrefs,
  isShiftNotification,
  notificationIds,
  reminderOptions,
  type PlannedReminder,
  type ReminderPrefs,
} from "./reminderPlan";

type NativeNotice = {
  id: number;
  title: string;
  body: string;
  channelId: string;
  schedule: { at: Date; allowWhileIdle: boolean };
  isExactNotification: boolean;
  extra: { shiftReminder: true };
};
type NativeNotifications = {
  checkPermissions(): Promise<{ display: string }>;
  requestPermissions(): Promise<{ display: string }>;
  checkExactNotificationSetting(): Promise<{ exact_alarm: string }>;
  changeExactNotificationSetting(): Promise<{ exact_alarm: string }>;
  getPending(): Promise<{ notifications: { id: number }[] }>;
  cancel(options: { notifications: { id: number }[] }): Promise<void>;
  createChannel(channel: {
    id: string;
    name: string;
    description: string;
    importance: number;
    visibility: number;
    vibration: boolean;
    sound?: string;
  }): Promise<void>;
  schedule(options: { notifications: NativeNotice[] }): Promise<unknown>;
  addListener(
    event: "localNotificationActionPerformed",
    cb: (action: { notification: { id: number } }) => void,
  ): Promise<{ remove(): Promise<void> }>;
};
// Native plugin is linked by `npx cap sync android` after installing its v8 package.
export const nativeNotices =
  registerPlugin<NativeNotifications>("LocalNotifications");
export const hasNativeNotices = () =>
  Capacitor.getPlatform() === "android" &&
  Capacitor.isPluginAvailable("LocalNotifications");
export const prefEvent = "paintracker:shift-reminder-preferences";
export const statusEvent = "paintracker:shift-reminder-status";
let status = "";
export const getReminderStatus = () => status;
export function reportReminderStatus(value: string) {
  if (status === value) return;
  status = value;
  window.dispatchEvent(new Event(statusEvent));
}
const prefKey = (id: string) => `paintracker:shift-prefs:${id}`;
export function readPrefs(id: string): ReminderPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(prefKey(id)) ?? "null");
    if (p && typeof p.enabled === "boolean")
      return {
        enabled: p.enabled,
        delivery: p.delivery === "app" ? "app" : "device",
        offsets: Array.isArray(p.offsets)
          ? reminderOptions
              .map((o) => o[0])
              .filter((n) => p.offsets.includes(n))
          : [60, 15],
        sound: p.sound === true,
        vibration: p.vibration === true,
      };
  } catch {
    /* use defaults */
  }
  return { ...defaultPrefs, offsets: [...defaultPrefs.offsets] };
}
export function savePrefs(id: string, prefs: ReminderPrefs) {
  localStorage.setItem(prefKey(id), JSON.stringify(prefs));
  window.dispatchEvent(new Event(prefEvent));
}
let queue = Promise.resolve();
function serialized(task: () => Promise<void>) {
  const next = queue.then(task);
  queue = next.catch(() => {});
  return next;
}
export function cancelShiftNotices() {
  return serialized(async () => {
    if (!hasNativeNotices()) return;
    const pending = await nativeNotices.getPending();
    const notifications = pending.notifications
      .filter((n) => isShiftNotification(n.id))
      .map((n) => ({ id: n.id }));
    if (notifications.length) await nativeNotices.cancel({ notifications });
  });
}
export function syncShiftNotices(
  plan: PlannedReminder[],
  prefs: ReminderPrefs,
  stillCurrent: () => boolean,
) {
  return serialized(async () => {
    if (!stillCurrent()) return;
    if (!hasNativeNotices()) {
      reportReminderStatus(
        "Device reminders require the installed Android build.",
      );
      return;
    }
    const pending = (await nativeNotices.getPending()).notifications.filter(
      (n) => isShiftNotification(n.id),
    );
    if (!stillCurrent()) return;
    const enabled = prefs.enabled && prefs.delivery === "device";
    const granted =
      enabled && (await nativeNotices.checkPermissions()).display === "granted";
    const channel = `shift-roster-v1-${prefs.sound ? "sound" : "silent"}-${
      prefs.vibration ? "vibrate" : "still"
    }`;
    // Bound the device queue, not staff or template counts. Refresh at sync/foreground.
    const next = granted
      ? notificationIds(
          plan.filter((p) => p.at > Date.now() + 1000).slice(0, 256),
          channel,
        )
      : [];
    const desired = new Set(next.map((n) => n.id));
    const remove = pending
      .filter((n) => !desired.has(n.id))
      .map((n) => ({ id: n.id }));
    if (remove.length) await nativeNotices.cancel({ notifications: remove });
    if (!stillCurrent()) return;
    if (!granted) {
      reportReminderStatus(
        enabled
          ? "Notification permission is not granted. Open Reminders to enable it."
          : "Device reminders are off.",
      );
      return;
    }
    const existing = new Set(pending.map((n) => n.id));
    const add = next.filter((n) => !existing.has(n.id));
    if (add.length) {
      await nativeNotices.createChannel({
        id: channel,
        name: `Shift reminders (${prefs.sound ? "sound" : "silent"}, ${
          prefs.vibration ? "vibration" : "no vibration"
        })`,
        description: "Personal roster reminders",
        importance: 3,
        visibility: -1,
        vibration: prefs.vibration,
        ...(prefs.sound ? { sound: "paintracker_shift.wav" } : {}),
      });
      const exact =
        (await nativeNotices.checkExactNotificationSetting()).exact_alarm ===
        "granted";
      if (!stillCurrent()) return;
      const notifications = add
        .filter((n) => n.at > Date.now())
        .map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body,
          channelId: channel,
          schedule: { at: new Date(n.at), allowWhileIdle: true },
          isExactNotification: exact,
          extra: { shiftReminder: true as const },
        }));
      if (notifications.length) await nativeNotices.schedule({ notifications });
    }
    if (stillCurrent())
      reportReminderStatus(
        `${next.length} upcoming reminder${
          next.length === 1 ? "" : "s"
        } scheduled. Android settings may affect timing.`,
      );
  });
}
