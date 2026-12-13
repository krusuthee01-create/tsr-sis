import "server-only";
import type { supabaseServer } from "@/lib/supabase/server";
import type { SalaryBase } from "@/lib/salary";

type SB = Awaited<ReturnType<typeof supabaseServer>>;

export type RoundRow = {
  id: string; fiscal_year: number; round: number; effective_date: string; order_no: string | null; order_date: string | null;
  note: string | null; pool_percent: number; status: "draft" | "published"; published_at: string | null; created_at: string;
};

export type ResultRow = {
  round_id: string; staff_id: string; position: string | null; academic_rank: string | null; rank: string | null;
  old_salary: number; base_salary: number | null; percent: number; inc_amount: number; new_salary: number; special_pay: number;
  result: string; score: number | null; note: string | null; updated_at: string;
};

export const ROUND_COLS = "id, fiscal_year, round, effective_date, order_no, order_date, note, pool_percent, status, published_at, created_at";
export const RESULT_COLS = "round_id, staff_id, position, academic_rank, rank, old_salary, base_salary, percent, inc_amount, new_salary, special_pay, result, score, note, updated_at";

const num = (v: unknown) => (v == null ? null : Number(v));

/** ตัวเลข numeric จาก PostgREST มาเป็นข้อความได้ → แปลงเป็น number */
export function toResult(r: Record<string, unknown>): ResultRow {
  return {
    ...(r as ResultRow),
    old_salary: Number(r.old_salary), base_salary: num(r.base_salary), percent: Number(r.percent),
    inc_amount: Number(r.inc_amount), new_salary: Number(r.new_salary), special_pay: Number(r.special_pay ?? 0), score: num(r.score),
  };
}

export async function canManage(sb: SB): Promise<boolean> {
  const { data } = await sb.rpc("can_manage_salary");
  return data === true;
}

export async function loadBases(sb: SB): Promise<SalaryBase[]> {
  const { data } = await sb.from("salary_bases").select("rank, seq, lower_min, lower_max, lower_base, upper_min, upper_max, upper_base, source").order("seq");
  return (data ?? []) as SalaryBase[];
}

export function sortRounds<T extends { fiscal_year: number; round: number }>(rs: T[]): T[] {
  return [...rs].sort((a, b) => b.fiscal_year - a.fiscal_year || b.round - a.round);
}
