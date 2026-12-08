import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { todayISO } from "../../domain/clinical/dates";
import { addDays } from "../../domain/clinical/shifts";
import { useToast } from "../../shared/components/Toast";
import { useShiftAssignments, useShiftTemplates } from "./hooks";
import { isShiftNotification, reminderPlan } from "./reminderPlan";
import {
  cancelShiftNotices,
  hasNativeNotices,
  nativeNotices,
  prefEvent,
  readPrefs,
  reportReminderStatus,
  syncShiftNotices,
} from "./shiftNotifications";

export function useShiftNotices(userId: string | undefined) {
  const [now, setNow] = useState(Date.now);
  const [revision, setRevision] = useState(0);
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const today = todayISO(new Date(now));
  const templates = useShiftTemplates(true);
  const assignments = useShiftAssignments(
    addDays(today, -1),
    addDays(today, 14),
  );
  // AuthProvider clears alarms on explicit logout and detected revocation/suspension.
  // Ordinary inactivity does not cancel generic device reminders.
  useEffect(() => {
    if (!userId) return;
    const visible = () => {
      if (document.visibilityState === "visible") {
        setNow(Date.now());
        void qc.invalidateQueries({ queryKey: ["shifts"] });
      }
    };
    const prefs = () => setRevision((n) => n + 1);
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    window.addEventListener(prefEvent, prefs);
    document.addEventListener("visibilitychange", visible);
    let disposed = false;
    let handle: { remove(): Promise<void> } | undefined;
    if (hasNativeNotices())
      void nativeNotices
        .addListener("localNotificationActionPerformed", (e) => {
          if (!disposed && isShiftNotification(e.notification.id))
            navigateRef.current("/shifts");
        })
        .then((h) => {
          if (disposed) void h.remove();
          else handle = h;
        })
        .catch(() => {});
    // On account change, remove any reminders belonging to a previous user before rescheduling.
    try {
      const key = "paintracker:reminder-owner";
      if (localStorage.getItem(key) !== userId) {
        void cancelShiftNotices().catch(() =>
          reportReminderStatus("Could not clear previous device reminders."),
        );
        localStorage.setItem(key, userId);
      }
    } catch {
      void cancelShiftNotices().catch(() => {});
    }
    return () => {
      disposed = true;
      void handle?.remove();
      window.clearInterval(interval);
      window.removeEventListener(prefEvent, prefs);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [userId, qc]);
  useEffect(() => {
    if (!userId) return;
    const prefs = readPrefs(userId);
    let current = true;
    if (!prefs.enabled || prefs.delivery === "app") {
      reportReminderStatus(
        prefs.enabled ? "In-app reminders enabled." : "Reminders are off.",
      );
      void cancelShiftNotices().catch(() =>
        reportReminderStatus("Could not clear device reminders."),
      );
    }
    if (
      !templates.isSuccess ||
      !assignments.isSuccess ||
      templates.isError ||
      assignments.isError
    ) {
      return () => {
        current = false;
      };
    }
    const plan = reminderPlan(assignments.data, templates.data, userId, prefs);
    if (prefs.enabled && prefs.delivery === "device")
      void syncShiftNotices(plan, prefs, () => current).catch((e) => {
        if (current)
          reportReminderStatus(
            `Could not schedule device reminders: ${
              e instanceof Error ? e.message : "check Android settings"
            }`,
          );
      });
    if (
      prefs.enabled &&
      prefs.delivery === "app" &&
      document.visibilityState === "visible"
    ) {
      for (const p of plan.filter((p) => p.at <= now && p.at > now - 60_000)) {
        try {
          const key = `paintracker:shown:${p.key}`;
          if (localStorage.getItem(key)) continue;
          localStorage.setItem(key, "1");
        } catch {
          continue;
        }
        toast(`${p.title}. ${p.body}`);
      }
    }
    return () => {
      current = false;
    };
  }, [
    userId,
    templates.data,
    assignments.data,
    templates.isSuccess,
    assignments.isSuccess,
    templates.isError,
    assignments.isError,
    now,
    revision,
    toast,
  ]);
}
