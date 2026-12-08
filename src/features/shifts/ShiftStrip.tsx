import { Link } from "react-router-dom";
import { Tag } from "../../shared/components/ui";
import { todayISO } from "../../domain/clinical/dates";
import {
  addDays,
  runningRoster,
  rosterAt,
  rosterMembers,
} from "../../domain/clinical/shifts";
import { useNameLookup } from "../patients/hooks";
import { useShiftAssignments, useShiftTemplates } from "./hooks";
import { useEffect, useState } from "react";

export function ShiftStrip() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const templates = useShiftTemplates(true);
  const today = todayISO(new Date(now));
  const assignments = useShiftAssignments(addDays(today, -1), today);
  const nameOf = useNameLookup();
  const running = runningRoster(
    templates.data ?? [],
    assignments.data ?? [],
    now,
  );
  if (
    running.length === 0 ||
    !assignments.isSuccess ||
    assignments.isError ||
    templates.isError
  )
    return null;
  return (
    <Link
      to="/shifts"
      className="row wrap"
      style={{ marginBottom: 8, textDecoration: "none" }}
      aria-label="On duty now, open shifts"
    >
      {running.map(({ date, template }) => {
        const members = rosterMembers(
          rosterAt(assignments.data ?? [], date, template.id),
        );
        const names = members.map((m) =>
          m.profile_id ? nameOf(m.profile_id) : m.external_name ?? "Unnamed",
        );
        return (
          <Tag
            key={`${date}-${template.id}`}
            tone={names.length ? "primary" : "warn"}
          >
            {template.name} ·{" "}
            {names.length
              ? `${names.slice(0, 2).join(", ")}${
                  names.length > 2 ? ` +${names.length - 2}` : ""
                }`
              : "Unassigned"}
          </Tag>
        );
      })}
    </Link>
  );
}
