// ข้อมูลที่หลายหน้าของระบบส่งงานใช้ร่วมกัน (ฝั่งเซิร์ฟเวอร์)
import { getSettings, supabaseServer, type Profile } from "@/lib/supabase/server";
import { todayISO } from "@/lib/thai-date";
import { currentTermOf } from "@/lib/work";

export type TermOpt = { year: number; term: number; key: string; label: string };

/** ภาคเรียนให้เลือก + ภาคปัจจุบัน + ภาคที่เลือก (?p=2569-2) */
export async function termContext(p?: string): Promise<{ options: TermOpt[]; current: TermOpt; selected: TermOpt }> {
  const sb = await supabaseServer();
  const [{ data }, settings] = await Promise.all([
    sb.from("terms").select("year, term, start_date, end_date").order("start_date", { ascending: false }),
    getSettings(),
  ]);
  const terms = (data ?? []) as { year: number; term: number; start_date: string; end_date: string }[];
  const cur = currentTermOf(terms, todayISO(), settings?.current_year ?? 2569);
  const mk = (year: number, term: number): TermOpt => ({ year, term, key: `${year}-${term}`, label: `ภาคเรียนที่ ${term}/${year}` });
  const options = terms.map((t) => mk(t.year, t.term));
  const current = mk(cur.year, cur.term);
  if (!options.some((o) => o.key === current.key)) options.unshift(current);
  // ข้อมูลจากระบบเดิมอาจอยู่ในภาคที่ยังไม่มีในตาราง terms
  for (const k of [`${cur.year}-1`, `${cur.year}-2`]) if (!options.some((o) => o.key === k)) options.push(mk(Number(k.slice(0, 4)), Number(k.slice(5))));
  options.sort((a, b) => b.key.localeCompare(a.key));
  const m = p?.match(/^(\d{4})-([12])$/);
  const selected = m ? mk(Number(m[1]), Number(m[2])) : current;
  return { options, current, selected };
}

export const canReviewWork = (p: Profile | null) => p?.saraban_role === "director";
export const canViewAllWork = (p: Profile | null) => canReviewWork(p) || Boolean(p?.roles.some((r) => ["admin", "executive", "academic"].includes(r)));

export type StaffName = { prefix: string | null; first_name: string; last_name: string; id?: string; photo_file_id?: string | null };
export const fullName = (s: StaffName | null | undefined) => (s ? `${s.prefix ?? ""}${s.first_name} ${s.last_name}`.trim() : "-");
