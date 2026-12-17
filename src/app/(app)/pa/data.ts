// ข้อมูลที่หลายหน้าของระบบ วPA ใช้ร่วมกัน (ฝั่งเซิร์ฟเวอร์)
import type { Profile, supabaseServer } from "@/lib/supabase/server";
import { fiscalYearOf, type PaSettings, type Round, type SubStatus } from "@/lib/pa";
import { todayISO } from "@/lib/thai-date";
import { fullName, type StaffName } from "../work/data";

export type SB = Awaited<ReturnType<typeof supabaseServer>>;

/** ผู้ดูแล วPA: ผอ. ผู้บริหาร ผู้ดูแลระบบ (ตรงกับ pa_is_admin()) */
export const isPaAdmin = (p: Profile | null) => p?.saraban_role === "director" || Boolean(p?.roles.some((r) => r === "admin" || r === "executive"));

export const SETTINGS_SELECT = "year, is_current, is_open, pa1_mode, pa1_start, pa1_end, pa2_mode, pa2_start, pa2_end, pa3_mode, pa3_start, pa3_end";

/** ปีงบประมาณที่เลือก (?y=) — ค่าเริ่มต้น = ปีที่ตั้งเป็นปีปัจจุบัน หรือปีงบประมาณของวันนี้ */
export async function yearContext(sb: SB, y?: string) {
  const { data } = await sb.from("pa_settings").select(SETTINGS_SELECT).order("year", { ascending: false });
  const all = (data ?? []) as PaSettings[];
  const current = all.find((s) => s.is_current)?.year ?? fiscalYearOf(todayISO());
  const year = /^\d{4}$/.test(y ?? "") ? Number(y) : current;
  const years = [...new Set([current + 1, current, ...all.map((s) => s.year), current - 1, year])].sort((a, b) => b - a);
  return { year, current, years, settings: all.find((s) => s.year === year) ?? null };
}

export type SubRow = {
  id: string; year: number; staff_id: string; round: Round; title: string; learning_area: string | null;
  drive_file_id: string | null; external_url: string | null; file_name: string | null; size: number | null;
  status: SubStatus; review_note: string | null; reviewed_at: string | null; legacy_id: string | null; created_at: string;
  staff: StaffName | null;
};
export const SUB_SELECT = "id, year, staff_id, round, title, learning_area, drive_file_id, external_url, file_name, size, status, review_note, reviewed_at, legacy_id, created_at, staff:staff!pa_submissions_staff_id_fkey(prefix, first_name, last_name)";

export type CommitteeRow = { staff_id: string; slot: number; member_staff: string | null; member_external: number | null };
export type ExternalRow = { id: number; name: string; position: string | null; organization: string | null; active: boolean };
export type ScoreRow = {
  staff_id: string; slot: number; evaluator_staff: string | null; evaluator_external: number | null; evaluator_name: string;
  workload_ok: boolean | null; items: Record<string, number>; part1: number | null; method: number | null; quant: number | null; qual: number | null;
  total: number; strengths: string | null; improvements: string | null; comments: string | null; legacy: boolean; entered_by: string | null; updated_at: string;
};
export const SCORE_SELECT = "staff_id, slot, evaluator_staff, evaluator_external, evaluator_name, workload_ok, items, part1, method, quant, qual, total, strengths, improvements, comments, legacy, entered_by, updated_at";
export type ResultRow = { staff_id: string; avg: number; passed: boolean; confirmed_at: string; acknowledged_at: string | null; legacy: boolean };

export type Person = StaffName & { id: string; position: string | null; academic_rank: string | null; learning_area: string | null };
export const PERSON_SELECT = "id, prefix, first_name, last_name, position, academic_rank, learning_area, photo_file_id";

/** ชื่อกรรมการ (บุคลากรหรือผู้ทรงคุณวุฒิภายนอก) */
export function memberName(c: Pick<CommitteeRow, "member_staff" | "member_external"> | undefined, staff: Map<string, Person>, ext: Map<number, ExternalRow>) {
  if (!c) return null;
  if (c.member_staff) return fullName(staff.get(c.member_staff) ?? null);
  return c.member_external ? ext.get(c.member_external)?.name ?? null : null;
}

/** ลิงก์เปิดไฟล์รายการส่ง: ไฟล์ในระบบ → ผ่านเซิร์ฟเวอร์ (ตรวจสิทธิ์) · ลิงก์ → ลิงก์เดิม */
export const fileHref = (s: Pick<SubRow, "id" | "drive_file_id" | "external_url">) => (s.drive_file_id ? `/pa/api/file/${s.id}` : s.external_url ?? "#");

/** ตัวเลขจาก numeric ของ PostgREST (อาจเป็น string) */
export const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));
