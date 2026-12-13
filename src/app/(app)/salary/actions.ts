"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { withBase } from "@/lib/base-path";
import { pushToStaff } from "@/lib/saraban/push";
import { supabaseServer } from "@/lib/supabase/server";
import { RANKS, RESULTS, roundLabel } from "@/lib/salary";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const thai = (m: string | undefined, fallback: string) => (m && /[฀-๿]/.test(m) ? m : fallback);
const money = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 1e7 ? Math.round(n * 100) / 100 : null;
};

function refresh(id?: string) {
  revalidatePath("/salary");
  revalidatePath("/salary/manage");
  if (id) revalidatePath(`/salary/manage/${id}`);
}

export type RoundInput = {
  fiscal_year: number; round: number; effective_date?: string | null; order_no?: string | null; order_date?: string | null;
  note?: string | null; pool_percent?: number | null;
};

export async function saveRound(id: string | null, f: RoundInput): Promise<Result<{ id: string }>> {
  if (id && !UUID.test(id)) return { ok: false, error: "รอบไม่ถูกต้อง" };
  const fy = Math.trunc(Number(f.fiscal_year));
  if (!(fy >= 2560 && fy <= 2700) || ![1, 2].includes(Number(f.round))) return { ok: false, error: "กรุณาระบุปีงบประมาณและครั้งที่ให้ถูกต้อง" };
  const pp = f.pool_percent == null || f.pool_percent === ("" as unknown) ? 3 : Number(f.pool_percent);
  if (!(pp >= 0 && pp <= 10)) return { ok: false, error: "ร้อยละวงเงินต้องอยู่ระหว่าง 0–10" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("salary_save_round", {
    p: {
      id, fiscal_year: fy, round: Number(f.round), pool_percent: pp,
      effective_date: f.effective_date && DATE.test(f.effective_date) ? f.effective_date : null,
      order_no: (f.order_no ?? "").slice(0, 100), order_date: f.order_date && DATE.test(f.order_date) ? f.order_date : null,
      note: (f.note ?? "").slice(0, 1000),
    },
  });
  if (error) return { ok: false, error: thai(error.message, "บันทึกรอบไม่สำเร็จ") };
  refresh(data as string);
  return { ok: true, id: data as string };
}

export async function deleteRound(id: string): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, error: "รอบไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("salary_delete_round", { p_id: id });
  if (error) return { ok: false, error: thai(error.message, "ลบรอบไม่สำเร็จ") };
  refresh();
  return { ok: true };
}

export type RowInput = {
  staff_id: string; rank: string | null; old_salary: number; base_salary: number | null; percent: number;
  inc_amount: number; new_salary: number; special_pay: number; result: string; score: number | null; note: string | null;
};

export async function saveRows(roundId: string, rows: RowInput[]): Promise<Result<{ saved: number }>> {
  if (!UUID.test(roundId)) return { ok: false, error: "รอบไม่ถูกต้อง" };
  if (!Array.isArray(rows) || rows.length === 0) return { ok: true, saved: 0 };
  if (rows.length > 500) return { ok: false, error: "บันทึกได้ครั้งละไม่เกิน 500 คน" };
  const clean = [];
  for (const r of rows) {
    if (!UUID.test(r.staff_id)) return { ok: false, error: "รายชื่อไม่ถูกต้อง" };
    const old = money(r.old_salary), inc = money(r.inc_amount), next = money(r.new_salary), sp = money(r.special_pay ?? 0);
    const pct = Number(r.percent);
    if (!old || old <= 0 || inc == null || !next || sp == null) return { ok: false, error: "กรุณากรอกเงินเดือนเดิมให้ครบทุกคน" };
    if (!(pct >= 0 && pct <= 10)) return { ok: false, error: "ร้อยละต้องอยู่ระหว่าง 0–10" };
    if (!(RESULTS as readonly string[]).includes(r.result)) return { ok: false, error: "กรุณาเลือกระดับผลการประเมินให้ครบทุกคน" };
    if (Math.abs(next + sp - old - inc) > 0.001) return { ok: false, error: "ตัวเลขไม่สมดุล กรุณาคำนวณใหม่" };
    const score = r.score == null || (r.score as unknown) === "" ? null : Number(r.score);
    if (score != null && !(score >= 0 && score <= 100)) return { ok: false, error: "คะแนนประเมินต้องอยู่ระหว่าง 0–100" };
    clean.push({
      staff_id: r.staff_id, rank: r.rank && (RANKS as readonly string[]).includes(r.rank) ? r.rank : null,
      old_salary: old, base_salary: money(r.base_salary), percent: Math.round(pct * 100) / 100, inc_amount: inc,
      new_salary: next, special_pay: sp, result: r.result, score, note: (r.note ?? "").trim().slice(0, 500) || null,
    });
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("salary_save_rows", { p_round: roundId, p_rows: clean });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ") };
  refresh(roundId);
  return { ok: true, saved: Number(data) };
}

export async function removeRow(roundId: string, staffId: string): Promise<Result> {
  if (!UUID.test(roundId) || !UUID.test(staffId)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("salary_remove_row", { p_round: roundId, p_staff: staffId });
  if (error) return { ok: false, error: thai(error.message, "นำออกไม่สำเร็จ") };
  refresh(roundId);
  return { ok: true };
}

/** ประกาศผล: แจ้งเตือนเฉพาะ "มีผลแล้ว" — ไม่ส่งตัวเลขใด ๆ ไปกับการแจ้งเตือน */
export async function publishRound(roundId: string, publish: boolean): Promise<Result<{ count: number }>> {
  if (!UUID.test(roundId)) return { ok: false, error: "รอบไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("salary_publish", { p_id: roundId, p_publish: publish });
  if (error) return { ok: false, error: thai(error.message, "ดำเนินการไม่สำเร็จ") };
  if (publish) {
    const [{ data: round }, { data: people }] = await Promise.all([
      sb.from("salary_rounds").select("fiscal_year, round").eq("id", roundId).maybeSingle(),
      sb.from("salary_results").select("staff_id").eq("round_id", roundId),
    ]);
    const ids = ((people ?? []) as { staff_id: string }[]).map((p) => p.staff_id);
    if (round && ids.length) {
      after(() => pushToStaff(ids, {
        title: "แจ้งผลการเลื่อนเงินเดือน",
        body: `ผลการเลื่อนเงินเดือน ${roundLabel(round.fiscal_year, round.round, true)} ประกาศแล้ว กรุณาเปิดดูและกดรับทราบ`,
        url: withBase("/salary"),
      }).catch(() => {}));
    }
  }
  refresh(roundId);
  return { ok: true, count: Number(data) };
}

export async function acknowledge(roundId: string): Promise<Result<{ at: string }>> {
  if (!UUID.test(roundId)) return { ok: false, error: "รอบไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("salary_ack", { p_round: roundId });
  if (error) return { ok: false, error: thai(error.message, "รับทราบไม่สำเร็จ") };
  refresh(roundId);
  return { ok: true, at: String(data) };
}

export type BaseInput = { rank: string; lower_min: number; lower_max: number; lower_base: number; upper_min: number; upper_max: number; upper_base: number; source: string | null };

export async function saveBases(rows: BaseInput[]): Promise<Result> {
  for (const r of rows) {
    if (!(RANKS as readonly string[]).includes(r.rank)) return { ok: false, error: "อันดับไม่ถูกต้อง" };
    const v = [r.lower_min, r.lower_max, r.lower_base, r.upper_min, r.upper_max, r.upper_base].map(Number);
    if (v.some((x) => !Number.isInteger(x) || x <= 0)) return { ok: false, error: `กรุณากรอกตัวเลขของ ${r.rank} ให้ครบเป็นจำนวนเต็ม` };
    if (!(v[0] < v[1] && v[1] < v[3] && v[3] < v[4])) return { ok: false, error: `ช่วงเงินเดือนของ ${r.rank} ไม่เรียงจากน้อยไปมาก` };
  }
  const sb = await supabaseServer();
  const { error } = await sb.rpc("salary_save_bases", { p_rows: rows });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ") };
  revalidatePath("/salary/manage/bases");
  return { ok: true };
}

export type ImportRow = {
  staff_id: string; fiscal_year: number; round: number; rank: string | null; old_salary: number; percent: number;
  inc_amount: number; new_salary: number; base_salary: number | null; result: string;
};

/** นำเข้าผลย้อนหลัง: สร้างรอบที่ยังไม่มี แล้วบันทึกผลทีละรอบ · ประกาศได้ทันทีโดยไม่ส่งแจ้งเตือน */
export async function importLegacy(rows: ImportRow[], publish: boolean): Promise<Result<{ saved: number; rounds: number }>> {
  if (!Array.isArray(rows) || !rows.length) return { ok: false, error: "ไม่มีข้อมูลที่จะนำเข้า" };
  if (rows.length > 5000) return { ok: false, error: "ไฟล์ใหญ่เกินไป" };
  const sb = await supabaseServer();
  const { data: existing } = await sb.from("salary_rounds").select("id, fiscal_year, round");
  const ids = new Map(((existing ?? []) as { id: string; fiscal_year: number; round: number }[]).map((r) => [`${r.fiscal_year}-${r.round}`, r.id]));
  const groups = new Map<string, ImportRow[]>();
  for (const r of rows) {
    const k = `${Math.trunc(r.fiscal_year)}-${Math.trunc(r.round)}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  let saved = 0;
  for (const [k, list] of [...groups].sort()) {
    const [fy, rd] = k.split("-").map(Number);
    let id = ids.get(k);
    if (!id) {
      const res = await saveRound(null, { fiscal_year: fy, round: rd });
      if (!res.ok) return { ok: false, error: `รอบ ${fy} ครั้งที่ ${rd}: ${res.error}` };
      id = res.id;
    }
    const res = await saveRows(id, list.map((r) => ({
      staff_id: r.staff_id, rank: r.rank, old_salary: r.old_salary, base_salary: r.base_salary, percent: r.percent,
      inc_amount: r.inc_amount, new_salary: r.new_salary, special_pay: 0, result: r.result, score: null, note: null,
    })));
    if (!res.ok) return { ok: false, error: `รอบ ${fy} ครั้งที่ ${rd}: ${res.error}` };
    saved += res.saved;
    if (publish) {
      const { error } = await sb.rpc("salary_publish", { p_id: id, p_publish: true });
      if (error) return { ok: false, error: thai(error.message, "ประกาศผลไม่สำเร็จ") };
    }
  }
  refresh();
  return { ok: true, saved, rounds: groups.size };
}
