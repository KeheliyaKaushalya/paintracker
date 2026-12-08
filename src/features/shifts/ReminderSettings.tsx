import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { useToast } from "../../shared/components/Toast";
import { ShiftDialog } from "./ShiftDialog";
import { reminderOptions } from "./reminderPlan";
import {
  getReminderStatus,
  hasNativeNotices,
  nativeNotices,
  readPrefs,
  savePrefs,
  statusEvent,
} from "./shiftNotifications";
export function ReminderSettings({
  userId,
  onClose,
}: {
  userId: string;
  onClose: () => void;
}) {
  const [prefs, setPrefs] = useState(() => readPrefs(userId));
  const [status, setStatus] = useState(getReminderStatus);
  const [permission, setPermission] = useState("unknown");
  const [exact, setExact] = useState("unknown");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const native = hasNativeNotices();
  useEffect(() => {
    const update = () => setStatus(getReminderStatus());
    window.addEventListener(statusEvent, update);
    let live = true;
    const refresh = () => {
      if (native) {
        void nativeNotices
          .checkPermissions()
          .then((p) => {
            if (live) setPermission(p.display);
          })
          .catch(() => {});
        void nativeNotices
          .checkExactNotificationSetting()
          .then((p) => {
            if (live) setExact(p.exact_alarm);
          })
          .catch(() => {});
      }
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      live = false;
      window.removeEventListener(statusEvent, update);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [native]);
  async function save() {
    if (prefs.enabled && !prefs.offsets.length) {
      toast("Choose at least one reminder time.", "error");
      return;
    }
    setBusy(true);
    try {
      if (prefs.enabled && prefs.delivery === "device") {
        if (!native) {
          toast(
            "Device reminders require the updated Android APK. Choose in-app reminders here.",
            "error",
          );
          return;
        }
        const p = await nativeNotices.requestPermissions();
        setPermission(p.display);
        if (p.display !== "granted") {
          toast(
            "Allow notifications in Android settings or choose in-app reminders.",
            "error",
          );
          return;
        }
      }
      savePrefs(userId, prefs);
      toast("Reminder preferences saved");
      onClose();
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not save reminder preferences",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <ShiftDialog title="Shift reminders" onClose={onClose} busy={busy}>
      <p className="muted">
        Choose when to be reminded about your own shifts on this device.
      </p>
      <label className="shift-check shift-switch-row">
        <span>
          <strong>Enable personal reminders</strong>
          <small>Only for your assigned shifts</small>
        </span>
        <input
          type="checkbox"
          checked={prefs.enabled}
          onChange={(e) =>
            setPrefs((p) => ({ ...p, enabled: e.target.checked }))
          }
        />
      </label>
      <fieldset
        disabled={!prefs.enabled || busy}
        className="shift-fieldset stack"
      >
        <label className="field">
          Delivery method
          <select
            className="input"
            value={prefs.delivery}
            onChange={(e) =>
              setPrefs((p) => ({
                ...p,
                delivery: e.target.value === "device" ? "device" : "app",
              }))
            }
          >
            <option value="device">Device notifications (Android)</option>
            <option value="app">In-app notifications only</option>
          </select>
        </label>
        {prefs.delivery === "device" && (
          <div className="shift-callout">
            <IconInfo />
            {native
              ? `Notification permission: ${permission}. Exact alarms: ${exact}. Timing may be delayed by Android.`
              : Capacitor.isNativePlatform()
              ? "Install the Local Notifications plugin and rebuild the APK."
              : "Open the installed Android application to enable device reminders."}
          </div>
        )}
        {native && prefs.delivery === "device" && exact !== "granted" && (
          <button
            className="btn btn-outline btn-sm"
            onClick={() =>
              void nativeNotices
                .changeExactNotificationSetting()
                .catch(() =>
                  toast("Open Android Alarms & reminders settings.", "error"),
                )
            }
          >
            Open exact alarm settings (optional)
          </button>
        )}
        <strong>Remind me</strong>
        {reminderOptions.map(([value, label]) => (
          <label key={value} className="shift-check">
            <input
              type="checkbox"
              checked={prefs.offsets.includes(value)}
              onChange={(e) =>
                setPrefs((p) => ({
                  ...p,
                  offsets: e.target.checked
                    ? [...p.offsets, value]
                    : p.offsets.filter((n) => n !== value),
                }))
              }
            />
            {label}
          </label>
        ))}
        <strong>Notification preferences</strong>
        <label className="shift-check">
          <input
            type="checkbox"
            disabled={prefs.delivery === "app"}
            checked={prefs.sound}
            onChange={(e) =>
              setPrefs((p) => ({ ...p, sound: e.target.checked }))
            }
          />
          Notification sound
        </label>
        <label className="shift-check">
          <input
            type="checkbox"
            disabled={prefs.delivery === "app"}
            checked={prefs.vibration}
            onChange={(e) =>
              setPrefs((p) => ({ ...p, vibration: e.target.checked }))
            }
          />
          Vibration
        </label>
      </fieldset>
      <p className="hint">
        Device reminders are scheduled for the next 14 days (up to 256
        notifications). Roster changes made while the app is closed will be
        reflected after synchronization. No patient or staff details appear in
        notifications.
      </p>
      {status && (
        <p className="hint" role="status">
          {status}
        </p>
      )}
      <div className="shift-actions">
        <button className="btn btn-outline" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save preferences"}
        </button>
      </div>
    </ShiftDialog>
  );
}
function IconInfo() {
  return (
    <span aria-hidden="true" className="shift-info-icon">
      i
    </span>
  );
}
