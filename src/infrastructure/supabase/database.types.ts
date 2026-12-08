// Hand-written to match supabase/migrations. You can replace this file with the generated one:
//   npm run types   (after setting your project ref in package.json)
// Everything in the app derives its types from here via src/lib/models.ts.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type ProfileRow = {
  id: string;
  auth_user_id: string | null;
  full_name: string;
  role: "nurse" | "doctor" | "consultant" | "admin";
  active: boolean;
  created_at: string;
  account_status:
    | "pending"
    | "approved"
    | "suspended"
    | "cancelled"
    | "deleted";
  activated_at: string | null;
  suspended_from: "pending" | "approved" | null;
  sessions_valid_after: string;
};

export type AccountRow = {
  id: string;
  full_name: string | null;
  role: ProfileRow["role"] | null;
  active: boolean | null;
  account_status: ProfileRow["account_status"] | null;
  activated_at: string | null;
  email: string | null;
  last_sign_in_at: string | null;
  missing_profile: boolean;
};
export type DeletedAccountRow = {
  id: string;
  full_name: string | null;
  role: ProfileRow["role"] | null;
  deleted_at: string;
};
export type AccountAuditRow = {
  id: number;
  at: string;
  actor_id: string | null;
  target_id: string | null;
  action: string;
  details: Json;
};

type PatientRow = {
  id: string;
  bht: string;
  full_name: string;
  age: number | null;
  sex: string | null;
  ward: string;
  category: string;
  category_note: string | null;
  surgery: string | null;
  indication: string | null;
  surgery_date: string | null;
  surgery_time: string | null;
  anaesthesia_mode: string | null;
  has_epidural: boolean;
  ep_level: string | null;
  ep_inserted_date: string | null;
  ep_inserted_time: string | null;
  ep_test_dose: string | null;
  has_nerve_catheter: boolean;
  nv_type: string | null;
  nv_inserted_date: string | null;
  nv_inserted_time: string | null;
  has_pca: boolean;
  pca_drug: string | null;
  pca_bolus: string | null;
  pca_lockout: string | null;
  pca_max_hr: string | null;
  status: string;
  discharged_date: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  deleted_by: string | null;
  delete_reason: string | null;
  rib_reason: string | null;
  rib_reason_other: string | null;
  rib_right: number[] | null;
  rib_left: number[] | null;
  rib_injuries: string[] | null;
  rib_injury_other: string | null;
  pdph_level: string | null;
  pdph_needle: string | null;
  pdph_attempts: number | null;
  pdph_symptoms: string | null;
  pdph_complaint: string | null;
  pdph_condition: string | null;
  pdph_management: string | null;
};

type MedRow = {
  id: string;
  patient_id: string;
  sort_order: number;
  drug: string;
  route: string;
  dose: string | null;
  freq: string | null;
  freq_custom: string | null;
  dosing: string;
  topup: string | null;
  status: string;
  started_at: string | null;
  started_by: string | null;
  ended_at: string | null;
  ended_by: string | null;
  end_reason: string | null;
};

type AlertRow = {
  id: string;
  patient_id: string;
  alert_text: string;
  created_by: string;
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
};

type RoundRow = {
  id: string;
  patient_id: string;
  kind: string;
  round_date: string;
  round_time: string | null;
  session: string | null;
  pain_rest: number | null;
  pain_move: number | null;
  pain_cough: number | null;
  pain_physio: number | null;
  rr: number | null;
  spo2: number | null;
  hr: number | null;
  bp_sys: number | null;
  bp_dia: number | null;
  gcs: number | null;
  mobilization: string | null;
  tags: string[];
  note: string | null;
  amended_of: string | null;
  created_by: string;
  created_at: string;
};

type MedChangeRow = {
  id: string;
  med_id: string;
  patient_id: string;
  from_dose: string | null;
  to_dose: string | null;
  from_freq: string | null;
  to_freq: string | null;
  reason: string | null;
  changed_by: string;
  changed_at: string;
};

type AlertAckRow = {
  id: string;
  alert_id: string;
  user_id: string;
  acked_at: string;
};

type WardRow = {
  id: string;
  name: string;
  active: boolean;
  created_by: string | null;
  created_at: string;
};

type ShiftTemplateRow = {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  active: boolean;
  created_at: string;
};

type ShiftAssignmentRow = {
  id: string;
  shift_date: string;
  template_id: string;
  assignee_id: string | null;
  assignee_name: string | null;
  note: string | null;
  assigned_by: string | null;
  updated_at: string;
};

type ExportLogRow = {
  id: string;
  kind: string;
  row_count: number;
  exported_by: string;
  exported_at: string;
};

type AuditRow = {
  id: number;
  at: string;
  actor: string | null;
  table_name: string;
  row_id: string | null;
  action: string;
  old_row: Json | null;
  new_row: Json | null;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: Partial<ProfileRow> & { id: string };
        Update: Partial<ProfileRow>;
        Relationships: [];
      };
      patients: {
        Row: PatientRow;
        Insert: Partial<PatientRow> &
          Pick<PatientRow, "bht" | "full_name" | "ward">;
        Update: Partial<PatientRow>;
        Relationships: [];
      };
      patient_meds: {
        Row: MedRow;
        Insert: Partial<MedRow> & Pick<MedRow, "patient_id" | "drug" | "route">;
        Update: Partial<MedRow>;
        Relationships: [];
      };
      patient_med_changes: {
        Row: MedChangeRow;
        Insert: Partial<MedChangeRow> &
          Pick<MedChangeRow, "med_id" | "patient_id">;
        Update: Partial<MedChangeRow>;
        Relationships: [];
      };
      patient_alerts: {
        Row: AlertRow;
        Insert: Partial<AlertRow> & Pick<AlertRow, "patient_id" | "alert_text">;
        Update: Partial<AlertRow>;
        Relationships: [];
      };
      patient_alert_acks: {
        Row: AlertAckRow;
        Insert: Partial<AlertAckRow> & Pick<AlertAckRow, "alert_id">;
        Update: Partial<AlertAckRow>;
        Relationships: [];
      };
      rounds: {
        Row: RoundRow;
        Insert: Partial<RoundRow> &
          Pick<RoundRow, "patient_id" | "kind" | "round_date">;
        Update: Partial<RoundRow>;
        Relationships: [];
      };
      wards: {
        Row: WardRow;
        Insert: Partial<WardRow> & Pick<WardRow, "name">;
        Update: Partial<WardRow>;
        Relationships: [];
      };
      export_log: {
        Row: ExportLogRow;
        Insert: Partial<ExportLogRow> &
          Pick<ExportLogRow, "kind" | "row_count">;
        Update: Partial<ExportLogRow>;
        Relationships: [];
      };
      audit_log: {
        Row: AuditRow;
        Insert: Partial<AuditRow> & Pick<AuditRow, "table_name" | "action">;
        Update: Partial<AuditRow>;
        Relationships: [];
      };
      shift_templates: {
        Row: ShiftTemplateRow;
        Insert: Partial<ShiftTemplateRow> &
          Pick<ShiftTemplateRow, "name" | "start_time" | "end_time">;
        Update: Partial<ShiftTemplateRow>;
        Relationships: [];
      };
      shift_assignment_members: {
        Row: {
          id: string;
          assignment_id: string;
          profile_id: string | null;
          external_name: string | null;
        };
        Insert: {
          id?: string;
          assignment_id: string;
          profile_id?: string | null;
          external_name?: string | null;
        };
        Update: { profile_id?: string | null; external_name?: string | null };
        Relationships: [
          {
            foreignKeyName: "shift_assignment_members_assignment_id_fkey";
            columns: ["assignment_id"];
            isOneToOne: false;
            referencedRelation: "shift_assignments";
            referencedColumns: ["id"];
          },
        ];
      };
      shift_assignments: {
        Row: ShiftAssignmentRow;
        Insert: Partial<ShiftAssignmentRow> &
          Pick<ShiftAssignmentRow, "shift_date" | "template_id">;
        Update: Partial<ShiftAssignmentRow>;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      read_shift_roster: {
        Args: { p_from: string; p_to: string };
        Returns: Json;
      };
      save_shift_roster: {
        Args: {
          p_date: string;
          p_template: string;
          p_staff: string[];
          p_external: string[];
          p_note: string;
          p_expected_updated_at: string | null;
          p_allow_overlap?: boolean;
        };
        Returns: string;
      };
      revise_shift_template: {
        Args: { p_id: string; p_name: string; p_start: string; p_end: string };
        Returns: string;
      };
      account_touch: { Args: { activity?: boolean }; Returns: boolean };
      account_logout: { Args: Record<PropertyKey, never>; Returns: undefined };
      account_deleted_list: {
        Args: Record<PropertyKey, never>;
        Returns: DeletedAccountRow[];
      };
      account_list: { Args: Record<PropertyKey, never>; Returns: AccountRow[] };
      account_manage: {
        Args: {
          target: string;
          operation: string;
          new_role?: ProfileRow["role"];
        };
        Returns: undefined;
      };
      account_permanent_delete: {
        Args: { target: string; confirmation: string };
        Returns: undefined;
      };
      account_revoke_all: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      account_audit_list: {
        Args: Record<PropertyKey, never>;
        Returns: AccountAuditRow[];
      };
      log_export: {
        Args: { description: string; export_kind: string; row_count: number };
        Returns: undefined;
      };
      change_med_dose: {
        Args: {
          p_med: string;
          p_dose: string;
          p_freq: string;
          p_freq_custom: string;
          p_reason: string;
        };
        Returns: undefined;
      };
      end_med: {
        Args: { p_med: string; p_status: string; p_reason: string };
        Returns: undefined;
      };
    };
    Enums: { app_role: "nurse" | "doctor" | "consultant" | "admin" };
    CompositeTypes: { [_ in never]: never };
  };
};
