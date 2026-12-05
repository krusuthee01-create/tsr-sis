import { supabaseServer } from "@/lib/supabase/server";
import { normalizeArea } from "@/lib/work";
import type { SubjectOpt } from "./work-form";

/** รายวิชาที่ครูสอนในภาคเรียนนั้น (ช่วยกรอกรหัสวิชา/กลุ่มสาระ/ชั้น) และกลุ่มสาระของครู */
export async function formHelpers(staffId: string, year: number, term: number): Promise<{ subjects: SubjectOpt[]; area: string }> {
  const sb = await supabaseServer();
  const [{ data: t }, { data: me }] = await Promise.all([
    sb.from("terms").select("id").eq("year", year).eq("term", term).maybeSingle(),
    sb.from("staff").select("learning_area").eq("id", staffId).maybeSingle(),
  ]);
  let subjects: SubjectOpt[] = [];
  if (t) {
    const { data } = await sb.from("teaching_assignments").select("subjects(code, name, learning_area), classrooms(grade)").eq("staff_id", staffId).eq("term_id", t.id);
    const seen = new Map<string, SubjectOpt>();
    for (const r of (data ?? []) as unknown as { subjects: { code: string; name: string; learning_area: string | null } | null; classrooms: { grade: string } | null }[]) {
      if (r.subjects && !seen.has(r.subjects.code)) seen.set(r.subjects.code, { code: r.subjects.code, name: r.subjects.name, learning_area: normalizeArea(r.subjects.learning_area), grade: r.classrooms?.grade ?? null });
    }
    subjects = [...seen.values()].sort((a, b) => a.code.localeCompare(b.code));
  }
  return { subjects, area: normalizeArea(me?.learning_area as string | null) ?? "" };
}
