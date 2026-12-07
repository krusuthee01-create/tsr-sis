// ตัวเลือกของฟอร์มจองนิเทศ (ฝั่งเซิร์ฟเวอร์)
import { getSettings, supabaseServer } from "@/lib/supabase/server";
import { fullName, termContext, type StaffName } from "../work/data";
import type { AssignmentOpt, ClassroomOpt, Opt, PeriodOpt, SubjectOpt } from "./booking-form";

export async function bookingFormData(coordinator: boolean, year?: number) {
  const sb = await supabaseServer();
  const [{ current }, settings] = await Promise.all([termContext(), getSettings()]);
  const y = year ?? current.year ?? settings?.current_year ?? 2569;
  const { data: term } = await sb.from("terms").select("id").eq("year", current.year).eq("term", current.term).maybeSingle();
  const [{ data: rooms }, { data: subjects }, { data: periods }, { data: asg }, teachersRes, supsRes] = await Promise.all([
    sb.from("classrooms").select("id, grade, room, grade_levels(sort)").eq("year", y),
    sb.from("subjects").select("id, code, name, grade, learning_area").order("code"),
    sb.from("periods").select("no, start_time, end_time").order("no"),
    term ? sb.from("teaching_assignments").select("staff_id, classroom_id, subject_id").eq("term_id", term.id) : Promise.resolve({ data: [] }),
    coordinator ? sb.from("staff").select("id, prefix, first_name, last_name").eq("active", true).eq("approved", true).order("first_name") : Promise.resolve({ data: [] }),
    coordinator
      ? sb.from("supervision_supervisors").select("staff_id, staff:staff!inner(prefix, first_name, last_name, active)").eq("year", y).order("sort")
      : Promise.resolve({ data: [] }),
  ]);
  const teachers: Opt[] = ((teachersRes.data ?? []) as unknown as (StaffName & { id: string })[]).map((s) => ({ id: s.id, name: fullName(s) }));
  const supervisors: Opt[] = ((supsRes.data ?? []) as unknown as { staff_id: string; staff: StaffName & { active: boolean } }[])
    .filter((s) => s.staff.active).map((s) => ({ id: s.staff_id, name: fullName(s.staff) }));
  return {
    year: y,
    teachers, supervisors,
    classrooms: ((rooms ?? []) as unknown as (ClassroomOpt & { grade_levels: { sort: number } | null })[])
      .sort((a, b) => (a.grade_levels?.sort ?? 99) - (b.grade_levels?.sort ?? 99) || a.room - b.room)
      .map(({ id, grade, room }) => ({ id, grade, room })),
    subjects: (subjects ?? []) as SubjectOpt[],
    periods: (periods ?? []) as PeriodOpt[],
    assignments: (asg ?? []) as AssignmentOpt[],
  };
}
