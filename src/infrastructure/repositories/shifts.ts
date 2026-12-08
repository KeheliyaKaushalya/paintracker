import { toError } from "../../shared/errors/errors";
import type {
  ShiftAssignment,
  ShiftTemplate,
} from "../../domain/clinical/models";
import { supabase } from "../supabase/supabase";

export async function fetchShiftTemplates(
  includeInactive = false,
): Promise<ShiftTemplate[]> {
  const all: ShiftTemplate[] = [];
  const size = 250;
  for (let offset = 0; ; offset += size) {
    const q = supabase.from("shift_templates").select("*");
    const { data, error } = await (includeInactive ? q : q.eq("active", true))
      .order("start_time")
      .order("id")
      .range(offset, offset + size - 1);
    if (error) throw toError(error);
    all.push(...(data ?? []));
    if ((data ?? []).length < size) return all;
  }
}

export async function fetchShiftAssignments(
  from: string,
  to: string,
): Promise<ShiftAssignment[]> {
  const { data, error } = await supabase.rpc("read_shift_roster", {
    p_from: from,
    p_to: to,
  });
  if (error) throw toError(error);
  if (!Array.isArray(data))
    throw new Error("Invalid roster response. Refresh and try again.");
  return data as unknown as ShiftAssignment[];
}

export async function saveShiftRoster(a: {
  date: string;
  templateId: string;
  staff: string[];
  external: string[];
  note: string;
  expected: string | null;
  allowOverlap: boolean;
}): Promise<void> {
  const { error } = await supabase.rpc("save_shift_roster", {
    p_date: a.date,
    p_template: a.templateId,
    p_staff: a.staff,
    p_external: a.external,
    p_note: a.note,
    p_expected_updated_at: a.expected,
    p_allow_overlap: a.allowOverlap,
  });
  if (error) throw toError(error);
}

export async function reviseShiftTemplate(
  id: string,
  t: { name: string; start_time: string; end_time: string },
) {
  const { error } = await supabase.rpc("revise_shift_template", {
    p_id: id,
    p_name: t.name,
    p_start: t.start_time,
    p_end: t.end_time,
  });
  if (error) throw toError(error);
}

export async function createShiftTemplate(t: {
  name: string;
  start_time: string;
  end_time: string;
}): Promise<void> {
  const { error } = await supabase.from("shift_templates").insert(t);
  if (error) throw toError(error);
}

export async function setShiftTemplateActive(
  id: string,
  active: boolean,
): Promise<void> {
  const { error } = await supabase
    .from("shift_templates")
    .update({ active })
    .eq("id", id);
  if (error) throw toError(error);
}
