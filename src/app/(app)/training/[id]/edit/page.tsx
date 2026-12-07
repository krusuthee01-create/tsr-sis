import { notFound, redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import type { TrainingDetails } from "@/lib/training";
import { TrainingForm } from "../../training-form";

export const metadata = { title: "แก้ไขรายงานการพัฒนาตนเอง" };

export default async function EditTrainingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const [profile, { data: w }] = await Promise.all([
    getProfile(),
    sb.from("work_submissions").select("kind, staff_id, status, title, learning_area, note, media_type, start_date, end_date, hours, details").eq("id", id).maybeSingle(),
  ]);
  if (!w || w.kind !== "training") notFound();
  if (!profile || w.staff_id !== profile.id || w.status === "approved") redirect(`/work/${id}`);
  const d = (w.details ?? {}) as TrainingDetails;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader title="แก้ไขรายงานการพัฒนาตนเอง" module="training" back={`/work/${id}`} help="training" />
      <TrainingForm id={id} initial={{
        title: w.title, learning_area: w.learning_area ?? "", note: w.note ?? "", media_type: w.media_type ?? "",
        start_date: w.start_date ?? "", end_date: w.end_date && w.end_date !== w.start_date ? w.end_date : "", hours: w.hours != null ? String(Number(w.hours)) : "",
        doc_no: d.doc_no ?? "", organizer: d.organizer ?? "", format: d.format ?? "", location: d.location ?? "",
        takeaways: d.takeaways ?? "", benefits: d.benefits ?? "", evidence_url: d.evidence_url ?? "",
      }} />
    </div>
  );
}
