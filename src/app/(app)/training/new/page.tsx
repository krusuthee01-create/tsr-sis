import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { normalizeArea } from "@/lib/work";
import { TrainingForm } from "../training-form";

export const metadata = { title: "บันทึกรายงานการพัฒนาตนเอง" };

export default async function NewTrainingPage() {
  const profile = await getProfile();
  const sb = await supabaseServer();
  const { data: me } = await sb.from("staff").select("learning_area").eq("id", profile?.id ?? "").maybeSingle();
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader title="บันทึกรายงานการพัฒนาตนเอง" module="training" back="/training" help="training"
        subtitle="อบรม ประชุม ศึกษาดูงาน PLC — กดส่งแล้วผู้อำนวยการได้รับแจ้งเตือนทันที และพิมพ์แบบรายงานได้" />
      <TrainingForm id={null} initial={{
        title: "", learning_area: normalizeArea(me?.learning_area as string | null) ?? "", note: "", media_type: "", start_date: "", end_date: "", hours: "",
        doc_no: "", organizer: "", format: "", location: "", takeaways: "", benefits: "", evidence_url: "",
      }} />
    </div>
  );
}
