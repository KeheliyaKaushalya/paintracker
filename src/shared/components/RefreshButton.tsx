import { useRef, useState } from "react";
import { useQueryClient, onlineManager } from "@tanstack/react-query";
import { useToast } from "./Toast";
import "./refresh-button.css";

export function RefreshButton({
  keys,
}: {
  keys: readonly (readonly string[])[];
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    if (lock.current) return;

    if (!onlineManager.isOnline()) {
      toast("Offline. Refresh when connected.", "error");
      return;
    }

    lock.current = true;
    setBusy(true);

    const startedAt = performance.now();

    try {
      await Promise.all(
        keys.map((queryKey) =>
          qc.refetchQueries(
            { queryKey, type: "active" },
            { throwOnError: true, cancelRefetch: false },
          ),
        ),
      );

      if (!onlineManager.isOnline()) {
        throw new Error("Connection lost during refresh");
      }

      toast("Data refreshed");
    } catch {
      toast("Could not refresh all data. Try again.", "error");
    } finally {
      const elapsed = performance.now() - startedAt;
      const remaining = Math.max(0, 600 - elapsed);

      if (remaining > 0) {
        await new Promise<void>((resolve) =>
          setTimeout(resolve, remaining),
        );
      }

      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className="btn btn-outline refresh-panel"
      aria-label="Refresh panel"
      title="Refresh panel"
      aria-busy={busy}
      disabled={busy}
      onClick={() => void refresh()}
    >
      <svg
        className={busy ? "refresh-spinning" : undefined}
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 11a8 8 0 1 0-2.3 5.7" />
        <path d="M20 4v7h-7" />
      </svg>
    </button>
  );
}