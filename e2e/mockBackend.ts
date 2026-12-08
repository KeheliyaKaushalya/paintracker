import { randomUUID } from "node:crypto";
import type { Page, Route } from "@playwright/test";

/* A fake Supabase for the tests. It understands only the requests this app makes.
 It is not a security test. Real rules live in supabase/tests/rls_test.sql.*/

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface MockState {
  role: "nurse" | "admin";
  active: boolean;
  password: string;
  offline: boolean;
  recoveryPassword: string;
  recoveryUsed: boolean;
  sessionAllowed: boolean;
  patients: Row[];
  meds: Row[];
  alerts: Row[];
  rounds: Row[];
  profiles: Row[];
  requests: { method: string; path: string; body?: unknown }[];
}

export const ME = "11111111-1111-4111-8111-111111111111";
export const NURSE2 = "22222222-2222-4222-8222-222222222222";
export const P1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
export const P2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(d.getDate()).padStart(2, "0")}`;
};
const daysAgo = (n: number) => {
  const d = new Date(Date.now() - n * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(d.getDate()).padStart(2, "0")}`;
};

const patientDefaults: Row = {
  age: null,
  sex: null,
  category_note: null,
  surgery: null,
  indication: null,
  surgery_date: null,
  surgery_time: null,
  anaesthesia_mode: null,
  has_epidural: false,
  ep_level: null,
  ep_inserted_date: null,
  ep_inserted_time: null,
  ep_test_dose: null,
  has_nerve_catheter: false,
  nv_type: null,
  nv_inserted_date: null,
  nv_inserted_time: null,
  has_pca: false,
  pca_drug: null,
  pca_bolus: null,
  pca_lockout: null,
  pca_max_hr: null,
  status: "active",
  discharged_date: null,
  category: "Surgery",
  created_by: ME,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  deleted_at: null,
  deleted_by: null,
  delete_reason: null,
  rib_reason: null,
  rib_reason_other: null,
  rib_right: null,
  rib_left: null,
  rib_injuries: null,
  rib_injury_other: null,
  pdph_level: null,
  pdph_needle: null,
  pdph_attempts: null,
  pdph_symptoms: null,
  pdph_complaint: null,
  pdph_condition: null,
  pdph_management: null,
};
const roundDefaults: Row = {
  round_time: null,
  session: null,
  pain_rest: null,
  pain_move: null,
  pain_cough: null,
  pain_physio: null,
  rr: null,
  spo2: null,
  hr: null,
  bp_sys: null,
  bp_dia: null,
  gcs: null,
  mobilization: null,
  tags: [],
  note: null,
  amended_of: null,
  created_by: ME,
};

export function freshState(): MockState {
  return {
    role: "nurse",
    active: true,
    password: "correct-horse",
    offline: false,
    recoveryPassword: "pending-old-password",
    recoveryUsed: false,
    sessionAllowed: true,
    profiles: [
      {
        id: ME,
        full_name: "Dr. Test User",
        role: "nurse",
        active: true,
        account_status: "approved",
        activated_at: new Date().toISOString(),
        email: "nurse@example.com",
        last_sign_in_at: null,
        missing_profile: false,
        created_at: new Date().toISOString(),
      },
      {
        id: NURSE2,
        full_name: "Nurse Pending",
        role: "nurse",
        active: false,
        account_status: "pending",
        activated_at: new Date().toISOString(),
        email: "pending@example.com",
        last_sign_in_at: null,
        missing_profile: false,
        created_at: new Date().toISOString(),
      },
    ],
    patients: [
      {
        ...patientDefaults,
        id: P1,
        bht: "DEMO/0001",
        full_name: "Demo Patient One",
        age: 61,
        sex: "M",
        ward: "7A",
        surgery: "Hernia repair",
        surgery_date: daysAgo(3),
        anaesthesia_mode: "GA",
        has_epidural: true,
        ep_level: "T11-T12",
      },
      {
        ...patientDefaults,
        id: P2,
        bht: "DEMO/0002",
        full_name: "Demo Patient Two",
        age: 47,
        sex: "F",
        ward: "23B",
        surgery: "Shoulder arthroscopy",
        surgery_date: daysAgo(1),
      },
    ],
    meds: [
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
        patient_id: P1,
        sort_order: 0,
        drug: "Paracetamol",
        route: "IV",
        dose: "1 g",
        freq: "Every 6h",
        freq_custom: null,
        dosing: "single",
        topup: null,
        status: "active",
        started_at: null,
        started_by: null,
        ended_at: null,
        ended_by: null,
        end_reason: null,
      },
    ],
    alerts: [
      {
        id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
        patient_id: P1,
        alert_text: "Keep catheter until reviewed",
        created_by: ME,
        created_at: new Date().toISOString(),
        resolved_at: null,
        resolved_by: null,
        patient_alert_acks: [],
      },
    ],
    rounds: [
      {
        ...roundDefaults,
        id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
        patient_id: P1,
        kind: "pain",
        round_date: daysAgo(2),
        round_time: "08:00:00",
        session: "Morning",
        pain_rest: 2,
        pain_move: 5,
        created_at: "2026-01-01T01:00:00Z",
      },
      {
        ...roundDefaults,
        id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
        patient_id: P1,
        kind: "pain",
        round_date: daysAgo(1),
        round_time: "08:00:00",
        session: "Morning",
        pain_rest: 3,
        pain_move: 4,
        tags: ["Urgent review"],
        note: "Top-up considered",
        created_at: "2026-01-02T01:00:00Z",
      },
    ],
    requests: [],
  };
}

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
export const jwt = (id = ME, method = "password") =>
  `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub: id,
    session_id: randomUUID(),
    amr: [{ method, timestamp: Math.floor(Date.now() / 1000) }],
    role: "authenticated",
    exp: 4_102_444_800,
  })}.mock`;
const user = (email: string, id = ME) => ({
  id,
  aud: "authenticated",
  role: "authenticated",
  email,
  app_metadata: {},
  user_metadata: {},
  created_at: new Date().toISOString(),
});

export async function installMockBackend(page: Page, state: MockState) {
  // tables the app reads or writes that the tests do not need to fill with data
  const extra: Record<string, Row[]> = {
    patient_med_changes: [],
    patient_alert_acks: [],
    wards: [],
    shift_templates: [
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
        name: "Day",
        start_time: "08:00:00",
        end_time: "20:00:00",
        active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
        name: "Night",
        start_time: "20:00:00",
        end_time: "08:00:00",
        active: true,
        created_at: new Date().toISOString(),
      },
    ],
    shift_assignments: [],
    export_log: [],
  };
  await page.routeWebSocket(/\/realtime\//, () => {
    /* realtime is not simulated */
  });

  await page.route(/mock\.supabase\.test/, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      "access-control-allow-headers":
        req.headers()["access-control-request-headers"] ?? "*",
      "access-control-expose-headers": "*",
    };
    const json = (status: number, body: unknown) =>
      route.fulfill({
        status,
        headers: { ...cors, "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify(body),
      });
    const empty = (status: number) =>
      route.fulfill({ status, headers: cors, body: "" });

    if (req.method() === "OPTIONS") return empty(204);
    if (state.offline) return route.abort("internetdisconnected");

    let body: any = undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
    try {
      body = req.postDataJSON();
    } catch {
      /* no body */
    }
    state.requests.push({ method: req.method(), path: url.pathname, body });

    // ----- auth -----
    let caller = ME;
    try {
      caller = JSON.parse(
        Buffer.from(
          (req.headers().authorization ?? "").split(".")[1],
          "base64url",
        ).toString(),
      ).sub;
    } catch {
      /* anonymous */
    }
    const issue = (id: string, email: string, method = "password") =>
      json(200, {
        access_token: jwt(id, method),
        token_type: "bearer",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: `mock-refresh-${id}`,
        user: user(email, id),
      });
    if (url.pathname === "/auth/v1/token") {
      const id = body?.email === "pending@example.com" ? NURSE2 : ME;
      if (
        body?.password !==
        (id === NURSE2 ? state.recoveryPassword : state.password)
      )
        return json(400, {
          code: 400,
          error_code: "invalid_credentials",
          msg: "Invalid login credentials",
        });
      return issue(id, body.email ?? "nurse@example.com");
    }
    if (url.pathname === "/auth/v1/verify") {
      if (
        !["valid-invite", "valid-recovery"].includes(body?.token_hash) ||
        state.recoveryUsed
      )
        return json(403, {
          code: 403,
          error_code: "otp_expired",
          msg: "Expired link",
        });
      state.recoveryUsed = true;
      return issue(NURSE2, "pending@example.com", "otp");
    }
    if (url.pathname === "/auth/v1/user") {
      if (req.method() === "PUT" && body?.password) {
        if (caller === NURSE2) state.recoveryPassword = body.password;
        else state.password = body.password;
      }
      return json(
        200,
        user(
          caller === NURSE2 ? "pending@example.com" : "nurse@example.com",
          caller,
        ),
      );
    }
    if (url.pathname === "/auth/v1/logout") return empty(204);
    if (url.pathname === "/functions/v1/invite-user")
      return json(200, { ok: true });
    if (url.pathname === "/rest/v1/rpc/read_shift_roster")
      return json(
        200,
        extra.shift_assignments.filter(
          (a) => a.shift_date >= body.p_from && a.shift_date <= body.p_to,
        ),
      );
    if (url.pathname === "/rest/v1/rpc/save_shift_roster") {
      const rows = extra.shift_assignments;
      let a = rows.find(
        (x) =>
          x.shift_date === body.p_date && x.template_id === body.p_template,
      );
      if ((a?.updated_at ?? null) !== body.p_expected_updated_at)
        return json(409, { message: "Roster changed. Refresh and try again." });
      if (!a) {
        a = {
          id: randomUUID(),
          shift_date: body.p_date,
          template_id: body.p_template,
        };
        rows.push(a);
      }
      const id = a.id;
      Object.assign(a, {
        note: body.p_note,
        updated_at: new Date().toISOString(),
        assigned_by: caller,
        shift_assignment_members: [
          ...body.p_staff.map((profile_id: string) => ({
            id: randomUUID(),
            assignment_id: id,
            profile_id,
            external_name: null,
          })),
          ...body.p_external.map((external_name: string) => ({
            id: randomUUID(),
            assignment_id: id,
            profile_id: null,
            external_name,
          })),
        ],
      });
      return json(200, id);
    }
    if (url.pathname === "/rest/v1/rpc/revise_shift_template") {
      if (state.role !== "admin")
        return json(403, { message: "Administrator required" });
      const t = extra.shift_templates.find((t) => t.id === body.p_id);
      if (!t) return json(404, { message: "Template not found" });
      if (extra.shift_assignments.some((a) => a.template_id === t.id)) {
        const id = randomUUID();
        extra.shift_templates.push({
          ...t,
          id,
          name: body.p_name,
          start_time: body.p_start,
          end_time: body.p_end,
        });
        t.active = false;
        return json(200, id);
      }
      Object.assign(t, {
        name: body.p_name,
        start_time: body.p_start,
        end_time: body.p_end,
      });
      return json(200, t.id);
    }
    if (url.pathname === "/rest/v1/rpc/account_touch")
      return json(200, state.sessionAllowed);
    if (
      url.pathname === "/rest/v1/rpc/account_logout" ||
      url.pathname === "/rest/v1/rpc/account_revoke_all"
    )
      return json(200, null);
    if (url.pathname === "/rest/v1/rpc/account_list")
      return json(
        200,
        state.profiles
          .filter((p) => !p.auth_deleted)
          .map((p) => ({ ...p, missing_profile: false })),
      );
    if (url.pathname === "/rest/v1/rpc/account_deleted_list")
      return state.role !== "admin"
        ? json(403, { message: "Administrator required" })
        : json(
            200,
            state.profiles
              .filter((p) => p.auth_deleted)
              .map((p) => ({
                id: p.id,
                full_name: p.full_name,
                role: p.role,
                deleted_at: p.deleted_at ?? "2026-01-01T00:00:00Z",
              })),
          );
    if (url.pathname === "/rest/v1/rpc/account_audit_list")
      return json(200, []);
    if (url.pathname === "/rest/v1/rpc/account_permanent_delete") {
      const p = state.profiles.find(
        (p) => p.id === body.target && !p.auth_deleted,
      );
      if (
        state.role !== "admin" ||
        !p ||
        p.id === caller ||
        body.confirmation !== "DELETE" ||
        !["suspended", "cancelled", "deleted"].includes(p.account_status)
      )
        return json(403, { message: "Deletion not allowed" });
      p.auth_deleted = true;
      p.deleted_at = new Date().toISOString();
      p.active = false;
      p.account_status = "deleted";
      p.email = null;
      return json(200, null);
    }
    if (url.pathname === "/rest/v1/rpc/account_manage") {
      const p = state.profiles.find((p) => p.id === body.target);
      if (!p) return json(400, { message: "Account not found" });
      switch (body.operation) {
        case "approve":
          p.active = true;
          p.account_status = "approved";
          break;
        case "suspend":
          p.active = false;
          p.account_status = "suspended";
          break;
        case "reactivate":
          p.active = true;
          p.account_status = "approved";
          break;
        case "role":
          p.role = body.new_role;
          break;
        case "delete":
          p.active = false;
          p.account_status = "deleted";
          break;
        case "cancel":
          p.active = false;
          p.account_status = "cancelled";
          break;
      }
      return json(200, null);
    }

    // ----- rest -----
    const table = url.pathname.replace("/rest/v1/", "");
    const tables: Record<string, Row[]> = {
      profiles: state.profiles,
      patients: state.patients,
      patient_meds: state.meds,
      patient_alerts: state.alerts,
      rounds: state.rounds,
      ...extra,
    };
    const rows = tables[table];
    if (!rows)
      return json(404, { code: "PGRST205", message: `unknown table ${table}` });

    const filters: [string, string][] = [];
    for (const [k, v] of url.searchParams)
      if (!["select", "order", "limit", "offset", "on_conflict"].includes(k))
        filters.push([k, v]);
    const matches = (r: Row) =>
      filters.every(([k, v]) => {
        if (v.startsWith("eq.")) return String(r[k]) === v.slice(3);
        if (v.startsWith("in.("))
          return v.slice(4, -1).split(",").includes(String(r[k]));
        if (v === "is.null") return r[k] == null;
        if (v === "not.is.null") return r[k] != null;
        if (v.startsWith("gte.")) return String(r[k]) >= v.slice(4);
        if (v.startsWith("lte.")) return String(r[k]) <= v.slice(4);
        throw new Error(`mock: unsupported filter ${k}=${v}`);
      });

    if (req.method() === "GET") {
      const select = url.searchParams.get("select") ?? "*";
      let out = rows.filter(matches).map((r) => ({ ...r }));
      if (table === "patients") {
        out = out.map((p) => ({
          ...p,
          ...(select.includes("patient_meds")
            ? { patient_meds: state.meds.filter((m) => m.patient_id === p.id) }
            : {}),
          ...(select.includes("patient_alerts")
            ? {
                patient_alerts: state.alerts
                  .filter((a) => a.patient_id === p.id)
                  .map((a) => ({
                    ...a,
                    patient_alert_acks: a.patient_alert_acks ?? [],
                  })),
              }
            : {}),
        }));
      }
      return json(200, out);
    }

    if (req.method() === "POST") {
      const items: Row[] = Array.isArray(body) ? body : [body];
      const merge = (req.headers()["prefer"] ?? "").includes(
        "merge-duplicates",
      );
      for (const it of items) {
        const existing = rows.find((r) => r.id === it.id);
        if (existing && merge) {
          Object.assign(existing, it);
          continue;
        }
        if (existing)
          return json(409, {
            code: "23505",
            message: `duplicate key value violates unique constraint "${table}_pkey"`,
            details: "",
          });
        if (table === "patients") {
          if (rows.some((r) => r.bht === it.bht))
            return json(409, {
              code: "23505",
              message:
                'duplicate key value violates unique constraint "patients_bht_unique"',
              details: `Key (bht)=(${it.bht}) already exists.`,
            });
          rows.push({
            ...patientDefaults,
            ...it,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });
        } else if (table === "rounds") {
          rows.push({
            ...roundDefaults,
            ...it,
            created_at: new Date().toISOString(),
          });
        } else if (table === "patient_alerts") {
          rows.push({
            resolved_at: null,
            resolved_by: null,
            ...it,
            id: it.id ?? crypto.randomUUID(),
            created_at: new Date().toISOString(),
          });
        } else if (table === "patient_meds") {
          rows.push({
            status: "active",
            started_at: null,
            started_by: null,
            ended_at: null,
            ended_by: null,
            end_reason: null,
            ...it,
            id: it.id ?? crypto.randomUUID(),
          });
        } else {
          rows.push({
            ...(table === "shift_templates"
              ? { active: true, created_at: new Date().toISOString() }
              : {}),
            ...it,
            id: it.id ?? crypto.randomUUID(),
          });
        }
      }
      return empty(201);
    }
    if (req.method() === "PATCH") {
      rows.filter(matches).forEach((r) => Object.assign(r, body));
      return empty(204);
    }
    if (req.method() === "DELETE") {
      const keep = rows.filter((r) => !matches(r));
      rows.length = 0;
      rows.push(...keep);
      return empty(204);
    }
    return json(405, { message: "mock: method not supported" });
  });
}
