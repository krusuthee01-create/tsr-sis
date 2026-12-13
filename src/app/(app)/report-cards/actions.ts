"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import type { ImportRow } from "@/lib/report-card";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const thai = (m: string | undefined, fallback: string) => (m && /[฀-๿]/.test(m) ? m : fallback);
const validPeriod = (year: number, term: number) => Number.isInteger(year) && year >= 2560 && year <= 2700 && (term === 1 || term === 2);

function refresh(classroom?: number) {
  revalidatePath("/report-cards");
  if (classroom) revalidatePath(`/report-cards/${classroom}`);
}

export type TermInput = { year: number; term: number; open_at?: string | null; close_at?: string | null; grades?: string[]; note?: string | null };

export async function saveTerm(f: TermInput): Promise<Result<{ id: string }>> {
  if (!validPeriod(Number(f.year), Number(f.term))) return { ok: false, error: "ปีการศึกษาหรือภาคเรียนไม่ถูกต้อง" };
  const open = f.open_at ? new Date(f.open_at) : null, close = f.close_at ? new Date(f.close_at) : null;
  if ((open && isNaN(+open)) || (close && isNaN(+close))) return { ok: false, error: "วันเวลาไม่ถูกต้อง" };
  if (open && close && close <= open) return { ok: false, error: "เวลาปิดต้องอยู่หลังเวลาเปิด" };
  const grades = Array.isArray(f.grades) ? f.grades.filter((g) => /^(อ\.[1-3]|ป\.[1-6])$/.test(g)) : [];
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("report_term_save", {
    p: { year: Number(f.year), term: Number(f.term), open_at: open?.toISOString() ?? null, close_at: close?.toISOString() ?? null, grades, note: String(f.note ?? "").slice(0, 500) },
  });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ") };
  refresh();
  return { ok: true, id: data as string };
}

export async function publishTerm(id: string, publish: boolean): Promise<Result<{ count: number }>> {
  if (!UUID.test(id)) return { ok: false, error: "ภาคเรียนไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("report_term_publish", { p_id: id, p_publish: publish });
  if (error) return { ok: false, error: thai(error.message, "ดำเนินการไม่สำเร็จ") };
  refresh();
  return { ok: true, count: data as number };
}

/** นำเข้าทีละชุด (ไม่เกิน 100 คนต่อครั้ง เพื่อไม่ให้เกินขนาดคำขอ) */
export async function importReports(year: number, term: number, rows: ImportRow[]): Promise<Result<{ saved: number; unmatched: string[] }>> {
  if (!validPeriod(year, term)) return { ok: false, error: "ปีการศึกษาหรือภาคเรียนไม่ถูกต้อง" };
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 100) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const clean = rows.map((r) => ({
    student_code: String(r?.student_code ?? "").slice(0, 20),
    grade_level: String(r?.grade_level ?? "").slice(0, 10),
    data: r?.data && typeof r.data === "object" && r.data.v === 1 ? r.data : null,
  }));
  if (clean.some((r) => !r.data)) return { ok: false, error: "ข้อมูลบัตรรายงานไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("report_import", { p_year: year, p_term: term, p_rows: clean });
  if (error) return { ok: false, error: thai(error.message, "นำเข้าไม่สำเร็จ") };
  refresh();
  const r = data as { saved: number; unmatched: string[] };
  return { ok: true, saved: r.saved, unmatched: r.unmatched };
}

export async function removeTermCards(year: number, term: number): Promise<Result<{ count: number }>> {
  if (!validPeriod(year, term)) return { ok: false, error: "ปีการศึกษาหรือภาคเรียนไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("report_remove_term_cards", { p_year: year, p_term: term });
  if (error) return { ok: false, error: thai(error.message, "ลบไม่สำเร็จ") };
  refresh();
  return { ok: true, count: data as number };
}

export async function ensureCodes(classroom: number): Promise<Result<{ count: number }>> {
  if (!Number.isInteger(classroom) || classroom <= 0) return { ok: false, error: "ห้องเรียนไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("report_codes_ensure", { p_classroom: classroom });
  if (error) return { ok: false, error: thai(error.message, "สร้างรหัสไม่สำเร็จ") };
  refresh(classroom);
  return { ok: true, count: data as number };
}

export async function resetCode(student: string, classroom: number): Promise<Result<{ code: string }>> {
  if (!UUID.test(student)) return { ok: false, error: "นักเรียนไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("report_code_reset", { p_student: student });
  if (error) return { ok: false, error: thai(error.message, "สร้างรหัสใหม่ไม่สำเร็จ") };
  refresh(classroom);
  return { ok: true, code: data as string };
}

export async function saveComment(year: number, term: number, student: string, comment: string, classroom: number): Promise<Result> {
  if (!validPeriod(year, term) || !UUID.test(student)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const text = String(comment ?? "").trim();
  if (text.length > 600) return { ok: false, error: "ความเห็นยาวเกิน 600 ตัวอักษร" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("report_set_comment", { p_year: year, p_term: term, p_student: student, p_comment: text });
  if (error) return { ok: false, error: thai(error.message, "บันทึกความเห็นไม่สำเร็จ") };
  refresh(classroom);
  return { ok: true };
}
