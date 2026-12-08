import { describe, expect, it } from "vitest";
import {
  buildPatient,
  emptyPatientForm,
  newMedRow,
} from "../domain/patients/schemas";
import {
  buildRoundInsert,
  type RoundFormValues,
} from "../domain/rounds/schemas";

const ctx = {
  id: crypto.randomUUID(),
  patient_id: crypto.randomUUID(),
  created_by: crypto.randomUUID(),
  amended_of: null,
};
const painForm = (over: Partial<RoundFormValues> = {}): RoundFormValues => ({
  kind: "pain",
  round_date: "2026-10-20",
  round_time: "08:30",
  session: "Morning",
  pain_rest: 3,
  pain_move: 5,
  pain_cough: null,
  pain_physio: null,
  use_cough: false,
  use_physio: false,
  rr: "",
  spo2: "",
  hr: "",
  bp: "",
  gcs: "",
  mobilization: "",
  tags: [],
  note: "",
  ...over,
});

describe("pain round form", () => {
  it("accepts a normal round and converts text to numbers", () => {
    const r = buildRoundInsert(
      painForm({
        spo2: "97",
        hr: "80",
        bp: "120/80",
        gcs: "15",
        mobilization: "Mobilized",
        tags: ["Top-up given"],
      }),
      ctx,
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toMatchObject({
        kind: "pain",
        spo2: 97,
        hr: 80,
        bp_sys: 120,
        bp_dia: 80,
        gcs: 15,
        mobilization: "Mobilized",
        note: null,
      });
    }
  });
  it("rejects the SpO2 typo 980 and says where", () => {
    const r = buildRoundInsert(painForm({ spo2: "980" }), ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.spo2).toMatch(/SpO2/);
  });
  it("rejects text where a number belongs", () => {
    const r = buildRoundInsert(painForm({ hr: "abc" }), ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.hr).toBeDefined();
  });
  it("needs both pain scores", () => {
    const r = buildRoundInsert(painForm({ pain_move: null }), ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.pain_move).toMatch(/movement/i);
  });
  it("rejects badly typed blood pressure", () => {
    const r = buildRoundInsert(painForm({ bp: "12080" }), ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.bp).toMatch(/120\/80/);
  });
  it("does not block extreme-but-real values", () => {
    expect(
      buildRoundInsert(
        painForm({ spo2: "62", hr: "35", bp: "70/40", gcs: "5" }),
        ctx,
      ).ok,
    ).toBe(true);
  });
  it("GCS below 3 is impossible", () => {
    expect(buildRoundInsert(painForm({ gcs: "2" }), ctx).ok).toBe(false);
  });
  it("saves cough and physio scores only when they are switched on", () => {
    const r = buildRoundInsert(
      painForm({
        use_cough: true,
        pain_cough: 6,
        use_physio: false,
        pain_physio: 9,
      }),
      ctx,
    );
    expect(r.ok).toBe(true);
    if (r.ok)
      expect(r.value).toMatchObject({ pain_cough: 6, pain_physio: null });
  });
  it("asks for a score when cough is switched on but not scored", () => {
    const r = buildRoundInsert(
      painForm({ use_cough: true, pain_cough: null }),
      ctx,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.pain_cough).toMatch(/cough/i);
  });
});

describe("ward round form", () => {
  it("needs a note and ignores pain/vitals", () => {
    expect(buildRoundInsert(painForm({ kind: "ward", note: "" }), ctx).ok).toBe(
      false,
    );
    const r = buildRoundInsert(
      painForm({ kind: "ward", note: "Comfortable", spo2: "97", pain_rest: 5 }),
      ctx,
    );
    expect(r.ok).toBe(true);
    if (r.ok)
      expect(r.value).toMatchObject({
        kind: "ward",
        pain_rest: null,
        spo2: null,
        note: "Comfortable",
      });
  });
  it("never stores cough or physio on a ward round", () => {
    const r = buildRoundInsert(
      painForm({ kind: "ward", note: "ok", use_cough: true, pain_cough: 5 }),
      ctx,
    );
    expect(r.ok).toBe(true);
    if (r.ok)
      expect(r.value).toMatchObject({ pain_cough: null, pain_physio: null });
  });
});

describe("patient form", () => {
  const ok = () => ({
    ...emptyPatientForm(),
    full_name: " Test Patient ",
    bht: "TEST/1",
    age: "61",
    sex: "M",
    ward: "7A",
  });
  it("accepts a minimal patient and trims", () => {
    const r = buildPatient(ok());
    expect(r.ok).toBe(true);
    if (r.ok)
      expect(r.value.patient).toMatchObject({
        full_name: "Test Patient",
        bht: "TEST/1",
        age: 61,
        sex: "M",
        ward: "7A",
        category: "Surgery",
      });
  });
  it("requires name and BHT", () => {
    const r = buildPatient({ ...emptyPatientForm() });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errors)).toEqual(
        expect.arrayContaining(["full_name", "bht"]),
      );
  });
  it("rejects impossible ages", () => {
    for (const age of ["200", "-1", "abc", "6.5"])
      expect(buildPatient({ ...ok(), age }).ok).toBe(false);
  });
  it("needs an epidural level when an epidural is switched on, and clears details when switched off", () => {
    expect(buildPatient({ ...ok(), has_epidural: true }).ok).toBe(false);
    const off = buildPatient({
      ...ok(),
      has_epidural: false,
      ep_level: "T11-T12",
      ep_test_dose: "x",
    });
    expect(off.ok && off.value.patient.ep_level).toBeNull();
  });
  it("keeps medications in order and drops top-up for single dosing", () => {
    const a = { ...newMedRow(), dose: "1 g" };
    const b = {
      ...newMedRow(),
      drug: "Tramadol",
      dosing: "single" as const,
      topup: "ignored",
    };
    const r = buildPatient({ ...ok(), meds: [a, b] });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.meds.map((m) => [m.drug, m.sort_order, m.topup])).toEqual([
        ["Paracetamol", 0, null],
        ["Tramadol", 1, null],
      ]);
    }
  });
  it("accepts a custom drug", () => {
    expect(
      buildPatient({ ...ok(), meds: [{ ...newMedRow(), drug: "Aspirin" }] }).ok,
    ).toBe(true);
  });
  it("requires a ward and a custom medication name", () => {
    expect(emptyPatientForm().ward).toBe("");
    expect(buildPatient({ ...ok(), ward: "" }).ok).toBe(false);
    expect(
      buildPatient({ ...ok(), meds: [{ ...newMedRow(), drug: "Other" }] }).ok,
    ).toBe(false);
    const r = buildPatient({
      ...ok(),
      meds: [{ ...newMedRow(), drug: "Other", drug_other: " Aspirin " }],
    });
    expect(r.ok && r.value.meds[0].drug).toBe("Aspirin");
  });
  it("accepts the Daily frequency", () => {
    const r = buildPatient({
      ...ok(),
      meds: [{ ...newMedRow(), freq: "Daily" }],
    });
    expect(r.ok).toBe(true);
  });
  it("keeps PDPH details only for the PDPH category", () => {
    const pd = {
      ...ok(),
      category: "PDPH",
      anaesthesia_mode: "Spinal",
      pdph_level: "L3-L4",
      pdph_needle: "25G Whitacre",
      pdph_attempts: "2",
      pdph_symptoms: "postural headache",
    };
    const r = buildPatient(pd);
    expect(r.ok).toBe(true);
    if (r.ok)
      expect(r.value.patient).toMatchObject({
        category: "PDPH",
        anaesthesia_mode: "Spinal",
        pdph_level: "L3-L4",
        pdph_needle: "25G Whitacre",
        pdph_attempts: 2,
      });
    const other = buildPatient({ ...pd, category: "Rib fracture" });
    expect(other.ok && other.value.patient.pdph_level).toBeNull();
    expect(other.ok && other.value.patient.pdph_attempts).toBeNull();
  });
  it("saves sorted bilateral rib details and clears them for other categories", () => {
    const f = {
      ...ok(),
      category: "Rib fracture",
      rib_reason: "Other",
      rib_reason_other: " Injury ",
      rib_right: [7, 4, 4],
      rib_left: [6, 5],
      rib_injuries: ["Flail chest"],
      rib_injury_other: " Other injury ",
    };
    const r = buildPatient(f);
    expect(r.ok && r.value.patient).toMatchObject({
      rib_reason: "Other",
      rib_reason_other: "Injury",
      rib_right: [4, 7],
      rib_left: [5, 6],
      rib_injuries: ["Flail chest"],
      rib_injury_other: "Other injury",
    });
    const other = buildPatient({ ...f, category: "Surgery" });
    expect(other.ok && other.value.patient).toMatchObject({
      rib_reason: null,
      rib_reason_other: null,
      rib_right: null,
      rib_left: null,
      rib_injuries: null,
      rib_injury_other: null,
    });
  });
  it("allows incomplete rib assessments and rejects invalid ribs or injuries", () => {
    const f = { ...ok(), category: "Rib fracture" };
    expect(buildPatient(f).ok).toBe(true);
    expect(buildPatient({ ...f, rib_right: [13] }).ok).toBe(false);
    expect(buildPatient({ ...f, rib_left: [1.5] }).ok).toBe(false);
    expect(buildPatient({ ...f, rib_injuries: ["invalid"] }).ok).toBe(false);
  });
  it("rejects impossible PDPH attempt counts", () => {
    for (const pdph_attempts of ["0", "21", "abc", "1.5"])
      expect(
        buildPatient({ ...ok(), category: "PDPH", pdph_attempts }).ok,
      ).toBe(false);
  });
  it("only keeps the details note for note categories", () => {
    const r = buildPatient({
      ...ok(),
      category: "Rib fracture",
      category_note: "ignored",
    });
    expect(r.ok && r.value.patient.category_note).toBeNull();
    const n = buildPatient({
      ...ok(),
      category: "Medical issue",
      category_note: "kept",
    });
    expect(n.ok && n.value.patient.category_note).toBe("kept");
  });
});
