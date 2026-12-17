// อ่านข้อมูลประเมินครูอัตราจ้าง (ผ่าน RLS ของผู้ใช้)
import type { Profile, supabaseServer } from "@/lib/supabase/server";
import type { CtForm } from "@/lib/contract-eval";

type SB = Awaited<ReturnType<typeof supabaseServer>>;

/** ผู้ดูแล = ผอ. ผู้บริหาร ผู้ดูแลระบบ (ตรงกับ ct_is_admin()) */
export const isCtAdmin = (p: Profile | null) => p?.saraban_role === "director" || Boolean(p?.roles.some((r) => r === "admin" || r === "executive"));

export type Round = {
  id: string; year: number; title: string; start_date: string; end_date: string; self_due: string | null;
  status: "draft" | "open" | "closed"; form: CtForm;
};

export type StaffOpt = { id: string; name: string; position: string };

const ROUND_SELECT = "id, year, title, start_date, end_date, self_due, status, form";

export async function listRounds(sb: SB): Promise<Round[]> {
  const { data } = await sb.from("ct_rounds").select(ROUND_SELECT).order("year", { ascending: false });
  return (data ?? []) as Round[];
}

/** รอบที่เลือกจาก ?y= · ไม่ระบุ = รอบที่เปิดอยู่ หรือรอบล่าสุด */
export function pickRound(rounds: Round[], y?: string): Round | null {
  const year = Number(y);
  return rounds.find((r) => r.year === year) ?? rounds.find((r) => r.status === "open") ?? rounds[0] ?? null;
}

export const nameOf = (s: { prefix: string | null; first_name: string; last_name: string | null }) => `${s.prefix ?? ""}${s.first_name} ${s.last_name ?? ""}`.trim();

export async function staffOptions(sb: SB): Promise<StaffOpt[]> {
  const { data } = await sb.from("staff").select("id, prefix, first_name, last_name, position").eq("active", true).eq("approved", true).order("first_name");
  return ((data ?? []) as { id: string; prefix: string | null; first_name: string; last_name: string | null; position: string | null }[])
    .map((s) => ({ id: s.id, name: nameOf(s), position: s.position ?? "" }));
}

export type MemberRow = { staff_id: string; self_status: "draft" | "submitted" | "returned"; submitted_at: string | null };

export async function roundMembers(sb: SB, roundId: string): Promise<MemberRow[]> {
  const { data } = await sb.from("ct_members").select("staff_id, self_status, submitted_at").eq("round_id", roundId);
  return (data ?? []) as MemberRow[];
}

/** วันที่แบบไทยสั้น เช่น 17 ธ.ค. 2569 */
export function thaiDate(d: string | null | undefined): string {
  if (!d) return "-";
  return new Date(`${d.slice(0, 10)}T00:00:00+07:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
}
