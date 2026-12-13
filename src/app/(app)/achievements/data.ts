import "server-only";
import { fullName } from "@/lib/domain";
import type { supabaseServer } from "@/lib/supabase/server";
import type { AchPerson } from "@/lib/achievements";
import type { StaffOpt } from "./achievement-form";

type SB = Awaited<ReturnType<typeof supabaseServer>>;
type Name = { prefix: string | null; first_name: string; last_name: string | null };

export const ACH_COLS = "id, category, level, result, result_note, title, event_name, organizer, award_date, year, term, fiscal_year, description, for_school, sar_standards, certificate, photos, link_url, publish, photo_consent, created_by, status, reviewed_by, reviewed_at, review_note, legacy_id, created_at";

export type AchRow = {
  id: string; category: string; level: string | null; result: string | null; result_note: string | null; title: string;
  event_name: string | null; organizer: string | null; award_date: string; year: number; term: number; fiscal_year: number;
  description: string | null; for_school: boolean; sar_standards: string[]; certificate: string | null; photos: string[];
  link_url: string | null; publish: boolean; photo_consent: boolean; created_by: string | null; status: string;
  reviewed_by: string | null; reviewed_at: string | null; review_note: string | null; legacy_id: string | null; created_at: string;
};

export async function canReview(sb: SB): Promise<boolean> {
  const { data } = await sb.rpc("can_review_achievements");
  return data === true;
}

export async function staffOptions(sb: SB): Promise<StaffOpt[]> {
  const { data } = await sb.from("staff").select("id, prefix, first_name, last_name").eq("active", true).eq("approved", true).order("first_name");
  return ((data ?? []) as (Name & { id: string })[]).map((s) => ({ id: s.id, name: fullName(s) }));
}

export async function peopleOf(sb: SB, ids: string[]): Promise<Map<string, AchPerson[]>> {
  const out = new Map<string, AchPerson[]>();
  if (!ids.length) return out;
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await sb.from("achievement_people").select("achievement_id, seq, kind, student_id, staff_id, name, class_label, role")
      .in("achievement_id", ids.slice(i, i + 200)).order("seq");
    for (const p of (data ?? []) as (AchPerson & { achievement_id: string })[]) {
      const { achievement_id, ...rest } = p;
      out.set(achievement_id, [...(out.get(achievement_id) ?? []), rest]);
    }
  }
  return out;
}

/** URL ชั่วคราวของไฟล์ใน bucket (ไม่รวมลิงก์ภายนอกจากข้อมูลนำเข้า) */
export async function signedUrls(sb: SB, paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const own = [...new Set(paths.filter((p): p is string => Boolean(p && !/^https?:\/\//.test(p))))];
  if (!own.length) return {};
  const { data } = await sb.storage.from("achievement-files").createSignedUrls(own, 3600);
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
  return out;
}
