import { notFound } from "next/navigation";
import { can, getProfile, supabaseServer } from "@/lib/supabase/server";
import { classroomName, fullName } from "@/lib/domain";
import type { ReportData } from "@/lib/report-card";
import { canManageReports, TERM_COLS, type TermRow } from "../data";

export type RosterRow = {
  id: string; number: number | null; name: string; student_code: string;
  code: string | null; card: { summary: ReportData["summary"]; mode: ReportData["mode"]; flags: number; comment: string | null } | null;
  viewed: { times: number; last_at: string } | null;
};

/** ข้อมูลห้องเรียน: ผู้บริหาร/ฝ่ายวิชาการ หรือครูประจำชั้นของห้องนี้เท่านั้น */
export async function loadClassroom(classroomId: string, sp: { y?: string; t?: string }) {
  const id = Number(classroomId);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sb = await supabaseServer();
  const [profile, manager] = await Promise.all([getProfile(), canManageReports(sb)]);
  const leader = manager || can(profile, "executive");
  const mine = (profile?.homerooms ?? []).some((h) => h.classroom_id === id);
  if (!leader && !mine) notFound();

  const [{ data: room }, { data: termData }] = await Promise.all([
    sb.from("classrooms").select("id, grade, room, year").eq("id", id).maybeSingle(),
    sb.from("report_terms").select(TERM_COLS).order("year", { ascending: false }).order("term", { ascending: false }),
  ]);
  if (!room) notFound();
  const terms = ((termData ?? []) as TermRow[]).filter((t) => t.year === room.year);
  const y = Number(sp.y), t = Number(sp.t);
  const term = terms.find((x) => x.year === y && x.term === t) ?? terms[0] ?? null;

  const [{ data: enr }, { data: codes }, { data: cards }, { data: views }] = await Promise.all([
    sb.from("enrollments").select("number, students!inner(id, prefix, first_name, last_name, student_code, status)")
      .eq("classroom_id", id).eq("students.status", "studying").order("number"),
    sb.from("report_access_codes").select("student_id, code").limit(5000),
    term ? sb.from("report_cards").select("student_id, comment, summary:data->summary, mode:data->>mode, flags:data->flags")
      .eq("classroom_id", id).eq("year", term.year).eq("term", term.term) : Promise.resolve({ data: [] }),
    term ? sb.from("report_views").select("student_id, times, last_at").eq("year", term.year).eq("term", term.term).limit(5000) : Promise.resolve({ data: [] }),
  ]);
  const codeOf = new Map(((codes ?? []) as { student_id: string; code: string }[]).map((c) => [c.student_id, c.code]));
  type CardRow = { student_id: string; comment: string | null; summary: ReportData["summary"]; mode: ReportData["mode"]; flags: unknown[] | null };
  const cardOf = new Map(((cards ?? []) as CardRow[]).map((c) => [c.student_id, c]));
  const viewOf = new Map(((views ?? []) as { student_id: string; times: number; last_at: string }[]).map((v) => [v.student_id, v]));
  type Enr = { number: number | null; students: { id: string; prefix: string | null; first_name: string; last_name: string | null; student_code: string | null } };
  const roster: RosterRow[] = ((enr ?? []) as unknown as Enr[]).map((e) => {
    const s = e.students, c = cardOf.get(s.id), v = viewOf.get(s.id);
    return {
      id: s.id, number: e.number, name: fullName(s), student_code: s.student_code ?? "",
      code: codeOf.get(s.id) ?? null,
      card: c ? { summary: c.summary, mode: c.mode, flags: c.flags?.length ?? 0, comment: c.comment } : null,
      viewed: v ? { times: v.times, last_at: v.last_at } : null,
    };
  });
  return {
    sb, id, room, name: classroomName(room), terms, term, roster,
    canEdit: manager || mine, // ผู้บริหารดูได้อย่างเดียว
  };
}
