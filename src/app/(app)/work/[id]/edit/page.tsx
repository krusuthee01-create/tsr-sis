import { notFound, redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { WORK_KINDS, isWorkKind } from "@/lib/work";
import { termContext } from "../../data";
import { formHelpers } from "../../form-data";
import { WorkForm } from "../../work-form";

export const metadata = { title: "แก้ไขรายละเอียดงาน" };

export default async function EditWorkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const [profile, terms, { data: w }] = await Promise.all([
    getProfile(), termContext(),
    sb.from("work_submissions").select("kind, staff_id, status, year, term, learning_area, subject_code, title, grade_label, note, media_type, media_url, abstract, tags").eq("id", id).maybeSingle(),
  ]);
  if (!w || !isWorkKind(w.kind)) notFound();
  if (w.kind === "training") redirect(`/training/${id}/edit`);
  if (!profile || w.staff_id !== profile.id || w.status === "approved") redirect(`/work/${id}`);
  const { subjects } = await formHelpers(profile.id, w.year, w.term);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader title={`แก้ไข${WORK_KINDS[w.kind].label}`} module="work" back={`/work/${id}`} help="work" />
      <WorkForm id={id} kind={w.kind} terms={terms.options} subjects={subjects}
        initial={{ kind: w.kind, year: w.year, term: w.term, learning_area: w.learning_area ?? "", subject_code: w.subject_code ?? "", title: w.title, grade_label: w.grade_label ?? "", note: w.note ?? "", media_type: w.media_type ?? "", media_url: w.media_url ?? "", abstract: w.abstract ?? "", tags: w.tags ?? "" }} />
    </div>
  );
}
