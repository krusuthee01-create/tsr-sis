import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { ReportCard } from "@/components/report-card";
import type { ReportData } from "@/lib/report-card";
import { loadClassroom } from "../load";
import { PrintButton } from "@/components/export-button";

export const metadata = { title: "บัตรรายงานผลการเรียน" };

export default async function StudentReportPreview({ params, searchParams }: {
  params: Promise<{ classroom: string; student: string }>; searchParams: Promise<{ y?: string; t?: string }>;
}) {
  const [{ classroom, student }, sp] = await Promise.all([params, searchParams]);
  const d = await loadClassroom(classroom, sp);
  const row = d.roster.find((r) => r.id === student);
  if (!row || !d.term) notFound();
  const [{ data: card }, { data: hr }] = await Promise.all([
    d.sb.from("report_cards").select("grade_level, data, comment").eq("year", d.term.year).eq("term", d.term.term).eq("student_id", student).maybeSingle(),
    d.sb.from("homeroom_assignments").select("staff(prefix, first_name, last_name)").eq("classroom_id", d.id).eq("kind", "homeroom"),
  ]);
  if (!card) notFound();
  type Staff = { prefix: string | null; first_name: string; last_name: string };
  const homeroom = ((hr ?? []) as unknown as { staff: Staff | null }[])
    .filter((h) => h.staff).map((h) => `${h.staff!.prefix ?? ""}${h.staff!.first_name} ${h.staff!.last_name}`.trim());
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="บัตรรายงานผลการเรียน" module="report" back={`/report-cards/${d.id}?y=${d.term.year}&t=${d.term.term}`}
        subtitle="ตัวอย่างสิ่งที่ผู้ปกครองเห็น" actions={<PrintButton />} />
      <ReportCard student={{ name: row.name, student_code: row.student_code, number: row.number }}
        report={{ year: d.term.year, term: d.term.term, grade_level: card.grade_level, classroom: d.name,
          data: card.data as ReportData, comment: card.comment, homeroom }} />
    </div>
  );
}
