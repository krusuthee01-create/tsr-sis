import { notFound, redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { formatThaiDate, todayISO } from "@/lib/thai-date";
import { formQuestions, periodText, type FormItem, type Question } from "@/lib/supervision";
import { fullName, type StaffName } from "../../../work/data";
import { EvaluateForm } from "./evaluate-form";
import { SupWorkEvidence } from "../work-evidence";

export const metadata = { title: "บันทึกผลการนิเทศ" };

export default async function EvaluatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const [profile, { data: b }, { data: e }, { data: active }] = await Promise.all([
    getProfile(),
    sb.from("supervision_bookings").select("id, staff_id, supervisor_id, status, year, term, obs_date, period, start_time, end_time, room_label, subject_label, teacher:staff!supervision_bookings_staff_id_fkey(prefix, first_name, last_name)").eq("id", id).maybeSingle(),
    sb.from("supervision_evaluations").select("status, form_id, questions, scores, strengths, improvements, suggestions").eq("booking_id", id).maybeSingle(),
    sb.from("supervision_forms").select("id, name, items, excellent, very_good, good").eq("active", true).maybeSingle(),
  ]);
  if (!b) notFound();
  if (b.supervisor_id !== profile?.id || !["confirmed", "completed"].includes(b.status as string) || e?.status === "published") redirect(`/supervision/${id}`);
  const hasDraft = Boolean(e && Array.isArray(e.questions) && e.questions.length);
  const { data: draftForm } = hasDraft && e?.form_id ? await sb.from("supervision_forms").select("id, name, excellent, very_good, good").eq("id", e.form_id).maybeSingle() : { data: null };
  const form = hasDraft ? draftForm : active;
  const questions: Question[] = hasDraft ? (e!.questions as Question[]) : active ? formQuestions(active.items as FormItem[]) : [];
  const teacher = fullName(b.teacher as unknown as StaffName);
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="บันทึกผลการนิเทศ" module="supervision" back={`/supervision/${id}`} help="supervision"
        subtitle={`${teacher} · ${b.subject_label} ${b.room_label} · ${formatThaiDate(b.obs_date as string)} ${periodText(b.period as number | null, b.start_time as string, b.end_time as string)}`} />
      <Card><SupWorkEvidence bookingId={id} term={b.term as number} year={b.year as number} /></Card>
      {questions.length ? (
        <EvaluateForm id={id} formName={(form?.name as string) ?? "แบบประเมิน"} questions={questions} canPublish={(b.obs_date as string) <= todayISO()}
          thresholds={{ excellent: Number(form?.excellent ?? 90), very_good: Number(form?.very_good ?? 80), good: Number(form?.good ?? 70) }}
          initial={{
            scores: (e?.scores as Record<string, number>) ?? {}, strengths: (e?.strengths as string) ?? "",
            improvements: (e?.improvements as string) ?? "", suggestions: (e?.suggestions as string) ?? "",
          }} />
      ) : (
        <Card><p className="text-sm">ยังไม่ได้เปิดใช้แบบประเมิน — ติดต่อฝ่ายวิชาการ (นิเทศภายใน › ตั้งค่า › แบบประเมิน)</p></Card>
      )}
    </div>
  );
}
