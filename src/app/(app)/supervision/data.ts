// ข้อมูลที่หลายหน้าของระบบนิเทศภายในใช้ร่วมกัน (ฝั่งเซิร์ฟเวอร์)
import type { Profile } from "@/lib/supabase/server";
import type { supabaseServer } from "@/lib/supabase/server";
import { fullName, type StaffName } from "../work/data";

export const isCoordinator = (p: Profile | null) => p?.saraban_role === "director" || Boolean(p?.roles.includes("academic"));
export const canViewAllSup = (p: Profile | null) => isCoordinator(p) || Boolean(p?.roles.some((r) => r === "admin" || r === "executive"));

export const BOOKING_SELECT =
  "id, year, term, staff_id, obs_date, period, start_time, end_time, classroom_id, room_label, subject_id, subject_label, learning_area, topic, status, supervisor_id, admin_note, " +
  "plan_work_id, video_url, doc_note, doc_status, doc_review_note, doc_reviewed_at, legacy_id, created_at, updated_at, " +
  "teacher:staff!supervision_bookings_staff_id_fkey(id, prefix, first_name, last_name, learning_area, photo_file_id), " +
  "supervisor:staff!supervision_bookings_supervisor_id_fkey(prefix, first_name, last_name), " +
  "evaluation:supervision_evaluations(status, percent, rating, acknowledged_at, legacy_format)";

export type BookingRow = {
  id: string; year: number; term: number; staff_id: string; obs_date: string; period: number | null; start_time: string | null; end_time: string | null;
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

export type PoolTeacher = { id: string; ids: string[]; name: string; first: string; area: string | null };

/**
 * ครูที่ควรได้รับการนิเทศในภาคเรียน: ครูผู้สอนของภาคเรียน (ตารางครูผู้สอน)
 * ยังไม่มีข้อมูลครูผู้สอน → บุคลากรที่ใช้งานและมีคำนำหน้าชื่อ ยกเว้น ผอ./ธุรการ (ตัดบัญชีหน่วยงานที่ไม่ใช่บุคคล)
 * ชื่อซ้ำกัน (บัญชีซ้ำในทะเบียน) นับเป็นคนเดียว · เรียงตามชื่อ
 */
export async function supervisionPool(sb: Awaited<ReturnType<typeof supabaseServer>>, year: number, term: number): Promise<PoolTeacher[]> {
  const { data: t } = await sb.from("terms").select("id").eq("year", year).eq("term", term).maybeSingle();
  const { data: asg } = t ? await sb.from("teaching_assignments").select("staff_id").eq("term_id", t.id) : { data: [] };
  const ids = new Set(((asg ?? []) as { staff_id: string }[]).map((a) => a.staff_id));
  const { data: staff } = await sb.from("staff").select("id, prefix, first_name, last_name, saraban_role, learning_area").eq("active", true).eq("approved", true);
  const all = (staff ?? []) as (StaffName & { id: string; saraban_role: string; learning_area: string | null })[];
  const pool = all.filter((s) => (ids.size ? ids.has(s.id) : Boolean(s.prefix?.trim()) && s.saraban_role !== "director" && s.saraban_role !== "clerk"));
  const byName = new Map<string, typeof pool>();
  for (const s of pool) { const k = fullName(s).replace(/\s+/g, " ").trim(); byName.set(k, [...(byName.get(k) ?? []), s]); }
  return [...byName].map(([name, list]) => ({ id: list[0].id, ids: list.map((s) => s.id), name, first: list[0].first_name, area: list.find((s) => s.learning_area)?.learning_area ?? null }))
    .sort((a, b) => a.first.localeCompare(b.first, "th"));
}
