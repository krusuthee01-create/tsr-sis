import { redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { fullName } from "../../work/data";
import { TrainingImportView } from "./import-view";

export const metadata = { title: "นำเข้ารายงานพัฒนาตนเองจากระบบเดิม" };

export default async function TrainingImportPage() {
  const profile = await getProfile();
  if (!(profile?.saraban_role === "director" || profile?.roles.includes("admin"))) redirect("/training");
  const sb = await supabaseServer();
  const { data } = await sb.from("staff").select("id, prefix, first_name, last_name").eq("approved", true).order("first_name");
  const staff = (data ?? []).map((s) => ({ id: s.id as string, name: fullName(s as { prefix: string | null; first_name: string; last_name: string }) }));
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader title="นำเข้าจากระบบเดิม" module="training" back="/training" help="training"
        subtitle="ระบบรายงานการอบรมออนไลน์ (ชีต Records) และ e-Training (ชีต Trainings) — เลือกได้ทั้ง 2 ไฟล์ ระบบตัดรายการซ้ำให้" />
      <TrainingImportView staff={staff} />
    </div>
  );
}
