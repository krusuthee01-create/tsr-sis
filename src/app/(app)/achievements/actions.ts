"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { withBase } from "@/lib/base-path";
import { pushToStaff } from "@/lib/saraban/push";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { CATEGORIES, LEVELS, PERSON_ROLES, RESULTS, SAR_STANDARDS, SCHOOL_CATEGORIES, validate, type AchPerson } from "@/lib/achievements";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const thai = (m: string | undefined, fallback: string) => (m && /[฀-๿]/.test(m) ? m : fallback);
const txt = (v: unknown, max: number) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s.slice(0, max) : null;
};

export type AchInput = {
  category: string; level: string | null; result: string | null; result_note: string | null;
  title: string; event_name: string | null; organizer: string | null; award_date: string; description: string | null;
  for_school: boolean; sar_standards: string[]; link_url: string | null; publish: boolean; photo_consent: boolean;
  people: AchPerson[];
};

function refresh(id?: string) {
  revalidatePath("/achievements");
  if (id) revalidatePath(`/achievements/${id}`);
}

function cleanPeople(list: AchPerson[]): AchPerson[] {
  const seen = new Set<string>();
  const out: AchPerson[] = [];
  for (const p of list ?? []) {
    const kind = p.kind === "student" || p.kind === "staff" ? p.kind : "external";
    const student_id = kind === "student" && p.student_id && UUID.test(p.student_id) ? p.student_id : null;
    const staff_id = kind === "staff" && p.staff_id && UUID.test(p.staff_id) ? p.staff_id : null;
    const name = txt(p.name, 200);
    if (!name || (kind === "student" && !student_id) || (kind === "staff" && !staff_id)) continue;
    const key = student_id ?? staff_id ?? `x:${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind, student_id, staff_id, name, class_label: kind === "student" ? txt(p.class_label, 40) : null, role: PERSON_ROLES[p.role] ? p.role : "awardee" });
  }
  return out;
}

/** บันทึก/แก้ไขผลงานพร้อมผู้เกี่ยวข้อง (ไฟล์อัปโหลดแยกหลังได้รหัส) */
export async function saveAchievement(id: string | null, f: AchInput): Promise<Result<{ id: string }>> {
  if (id && !UUID.test(id)) return { ok: false, error: "รายการไม่ถูกต้อง" };
  const people = cleanPeople(f.people);
  const for_school = Boolean(f.for_school) || SCHOOL_CATEGORIES.has(f.category);
  const bad = validate({ ...f, title: f.title ?? "", award_date: f.award_date ?? "", people, for_school });
  if (bad) return { ok: false, error: bad };
  if (f.level && !LEVELS[f.level]) return { ok: false, error: "ระดับไม่ถูกต้อง" };
  if (f.result && !RESULTS[f.result]) return { ok: false, error: "ผลที่ได้ไม่ถูกต้อง" };
  const link = txt(f.link_url, 500);
  if (link && !/^https?:\/\/\S+$/.test(link)) return { ok: false, error: "ลิงก์ต้องขึ้นต้นด้วย https://" };

  const row = {
    category: f.category, level: f.level || null,
    result: CATEGORIES[f.category].result ? f.result || null : null,
    result_note: f.result === "other" || !CATEGORIES[f.category].result ? txt(f.result_note, 200) : null,
    title: txt(f.title, 300), event_name: txt(f.event_name, 300), organizer: txt(f.organizer, 300),
    award_date: f.award_date, description: txt(f.description, 4000), for_school,
    sar_standards: [...new Set((f.sar_standards ?? []).filter((s) => SAR_STANDARDS[s]))],
    link_url: link, publish: Boolean(f.publish), photo_consent: Boolean(f.publish && f.photo_consent),
  };

  const sb = await supabaseServer();
  let achId = id;
  if (id) {
    const { data, error } = await sb.from("achievements").update(row).eq("id", id).select("id");
    if (error || !data?.length) return { ok: false, error: thai(error?.message, "แก้ไขไม่สำเร็จ (ผลงานที่ยืนยันแล้วแก้ไขได้เฉพาะผู้ตรวจสอบ)") };
  } else {
    const { data, error } = await sb.from("achievements").insert(row).select("id").single();
    if (error || !data) return { ok: false, error: thai(error?.message, "บันทึกไม่สำเร็จ") };
    achId = data.id as string;
  }

  const { error: de } = await sb.from("achievement_people").delete().eq("achievement_id", achId!);
  if (de) return { ok: false, error: "บันทึกรายชื่อผู้เกี่ยวข้องไม่สำเร็จ" };
  if (people.length) {
    const { error: pe } = await sb.from("achievement_people").insert(people.map((p, i) => ({ achievement_id: achId, seq: i + 1, ...p })));
    if (pe) return { ok: false, error: "บันทึกรายชื่อผู้เกี่ยวข้องไม่สำเร็จ" };
  }
  refresh(achId!);
  return { ok: true, id: achId! };
}

/** บันทึกรายการไฟล์ (เกียรติบัตร/ภาพ) หลังอัปโหลดเข้า bucket achievement-files */
export async function setAchievementFiles(id: string, files: { certificate: string | null; photos: string[] }): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, error: "รายการไม่ถูกต้อง" };
  const ok = (p: string) => (p.startsWith(`${id}/`) && !p.includes("..") && p.length <= 400) || /^https:\/\/\S+$/.test(p);
  const sb = await supabaseServer();
  const { data, error } = await sb.from("achievements")
    .update({ photos: (files.photos ?? []).filter(ok).slice(0, 6), certificate: files.certificate && ok(files.certificate) ? files.certificate : null })
    .eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: "บันทึกไฟล์ไม่สำเร็จ" };
  refresh(id);
  return { ok: true };
}

export async function deleteAchievement(id: string): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, error: "รายการไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data: rec } = await sb.from("achievements").select("photos, certificate").eq("id", id).maybeSingle();
  const { data, error } = await sb.from("achievements").delete().eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: "ลบไม่สำเร็จ (ผลงานที่ยืนยันแล้วลบได้เฉพาะผู้ตรวจสอบ)" };
  const paths = [...((rec?.photos as string[]) ?? []), rec?.certificate as string | null].filter((p): p is string => Boolean(p && p.startsWith(`${id}/`)));
  // หลังลบผลงานแล้วนโยบาย storage หาผลงานไม่พบ จึงลบไฟล์ด้วยสิทธิ์ระบบ
  if (paths.length) await supabaseAdmin().storage.from("achievement-files").remove(paths);
  refresh();
  return { ok: true };
}

/** ตรวจสอบ: verify ยืนยัน · reject ส่งคืน (ต้องมีเหตุผล) · reopen ยกเลิกการยืนยัน · แจ้งผู้บันทึก */
export async function reviewAchievement(id: string, action: "verify" | "reject" | "reopen", note?: string): Promise<Result> {
  if (!UUID.test(id) || !["verify", "reject", "reopen"].includes(action)) return { ok: false, error: "รายการไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("achievement_review", { p_id: id, p_action: action, p_note: note ?? null });
  if (error) return { ok: false, error: thai(error.message, "บันทึกผลการตรวจไม่สำเร็จ") };
  if (action !== "reopen") {
    const { data } = await sb.from("achievements").select("title, created_by").eq("id", id).maybeSingle();
    if (data?.created_by) {
      const title = action === "verify" ? "ผลงานได้รับการยืนยันแล้ว" : "ผลงานถูกส่งคืนให้แก้ไข";
      after(() => pushToStaff([data.created_by as string], { title, body: String(data.title), url: withBase(`/achievements/${id}`) }).catch(() => {}));
    }
  }
  refresh(id);
  return { ok: true };
}

/** ค้นหานักเรียนเพื่อผูกกับผลงาน (ชื่อ ชั้น เท่านั้น) */
export async function searchStudents(q: string): Promise<{ id: string; name: string; class_label: string }[]> {
  const term = (q ?? "").trim().slice(0, 60);
  if (term.length < 2) return [];
  const sb = await supabaseServer();
  const { data } = await sb.rpc("achievement_student_search", { p_q: term });
  return ((data ?? []) as { student_id: string; prefix: string | null; first_name: string; last_name: string; class_label: string }[])
    .map((s) => ({ id: s.student_id, name: `${s.prefix ?? ""}${s.first_name} ${s.last_name}`.trim(), class_label: s.class_label }));
}
