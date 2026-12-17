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

/** รอบที่ผู้ใช้เห็น: ผู้ดูแลเห็นทุกรอบ คนอื่นเห็นเฉพาะรอบที่ไม่ใช่ร่าง */
export const visibleRounds = (rounds: Round[], admin: boolean) => (admin ? rounds : rounds.filter((r) => r.status !== "draft"));

/** รอบปัจจุบัน = ?y= ถ้ามี · ไม่งั้นรอบที่เปิดอยู่ หรือรอบล่าสุด */
export async function currentRound(sb: SB, admin: boolean, y?: string): Promise<{ round: Round | null; rounds: Round[] }> {
  const rounds = visibleRounds(await listRounds(sb), admin);
  return { round: pickRound(rounds, y), rounds };
}

export type Person = { id: string; prefix: string | null; first_name: string; last_name: string | null; position: string | null; photo_file_id: string | null };

export type Progress = {
  staff: Person; self_status: MemberRow["self_status"]; submitted_at: string | null;
  committee: { slot: number; member_staff: string }[]; scored: number[];
  result: { avg: number; level: string; recommendation: string; acknowledged_at: string | null } | null;
};

/** ความคืบหน้ารายคน (เท่าที่ RLS ให้เห็น: ผู้ดูแลเห็นทุกคน กรรมการเห็นคนที่ได้รับมอบหมาย ครูเห็นตนเอง) */
export async function roundProgress(sb: SB, roundId: string): Promise<Progress[]> {
  const [{ data: mem }, { data: comm }, { data: sc }, { data: res }] = await Promise.all([
    sb.from("ct_members").select("staff_id, self_status, submitted_at, staff:staff_id(id, prefix, first_name, last_name, position, photo_file_id)").eq("round_id", roundId),
    sb.from("ct_committees").select("staff_id, slot, member_staff").eq("round_id", roundId),
    sb.from("ct_scores").select("staff_id, slot").eq("round_id", roundId),
    sb.from("ct_results").select("staff_id, avg, level, recommendation, acknowledged_at").eq("round_id", roundId),
  ]);
  const committees = (comm ?? []) as { staff_id: string; slot: number; member_staff: string }[];
  const scores = (sc ?? []) as { staff_id: string; slot: number }[];
  const results = new Map(((res ?? []) as { staff_id: string; avg: number; level: string; recommendation: string; acknowledged_at: string | null }[]).map((r) => [r.staff_id, r]));
  return ((mem ?? []) as unknown as { staff_id: string; self_status: MemberRow["self_status"]; submitted_at: string | null; staff: Person | null }[])
    .filter((m) => m.staff)
    .map((m) => {
      const r = results.get(m.staff_id);
      return {
        staff: m.staff as Person, self_status: m.self_status, submitted_at: m.submitted_at,
        committee: committees.filter((c) => c.staff_id === m.staff_id).sort((a, b) => a.slot - b.slot),
        scored: scores.filter((s) => s.staff_id === m.staff_id).map((s) => s.slot),
        result: r ? { avg: Number(r.avg), level: r.level, recommendation: r.recommendation, acknowledged_at: r.acknowledged_at } : null,
      };
    })
    .sort((a, b) => nameOf(a.staff).localeCompare(nameOf(b.staff), "th"));
}

export async function myStaffId(sb: SB): Promise<string | null> {
  const { data } = await sb.rpc("my_staff_id");
  return typeof data === "string" ? data : null;
}
