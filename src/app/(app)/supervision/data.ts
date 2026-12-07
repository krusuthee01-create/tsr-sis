// ข้อมูลที่หลายหน้าของระบบนิเทศภายในใช้ร่วมกัน (ฝั่งเซิร์ฟเวอร์)
import type { Profile } from "@/lib/supabase/server";
import type { StaffName } from "../work/data";

export const isCoordinator = (p: Profile | null) => p?.saraban_role === "director" || Boolean(p?.roles.includes("academic"));
export const canViewAllSup = (p: Profile | null) => isCoordinator(p) || Boolean(p?.roles.some((r) => r === "admin" || r === "executive"));

export const BOOKING_SELECT =
  "id, year, term, staff_id, obs_date, period, start_time, end_time, classroom_id, room_label, subject_id, subject_label, learning_area, topic, status, supervisor_id, admin_note, " +
  "plan_work_id, video_url, doc_note, doc_status, doc_review_note, doc_reviewed_at, legacy_id, created_at, updated_at, " +
  "teacher:staff!supervision_bookings_staff_id_fkey(prefix, first_name, last_name, learning_area), " +
  "supervisor:staff!supervision_bookings_supervisor_id_fkey(prefix, first_name, last_name), " +
  "evaluation:supervision_evaluations(status, percent, rating, acknowledged_at, legacy_format)";

export type BookingRow = {
  id: string; year: number; term: number; staff_id: string; obs_date: string; period: number | null; start_time: string; end_time: string;
  classroom_id: number | null; room_label: string; subject_id: number | null; subject_label: string; learning_area: string | null; topic: string | null;
  status: string; supervisor_id: string | null; admin_note: string | null;
  plan_work_id: string | null; video_url: string | null; doc_note: string | null; doc_status: string | null; doc_review_note: string | null; doc_reviewed_at: string | null;
  legacy_id: string | null; created_at: string; updated_at: string;
  teacher: (StaffName & { learning_area: string | null }) | null;
  supervisor: StaffName | null;
  evaluation: { status: string; percent: number | null; rating: string | null; acknowledged_at: string | null; legacy_format: boolean } | null;
};

/** ภาคเรียนจากคีย์ ?p=2569-2 */
export const termKey = (year: number, term: number) => `${year}-${term}`;
