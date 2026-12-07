import { redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { fullName } from "../../work/data";
import { isCoordinator } from "../data";
import { SupImportView } from "./import-view";

export const metadata = { title: "นำเข้าข้อมูลนิเทศจากระบบเดิม" };

export default async function SupImportPage() {
  const profile = await getProfile();
  if (!(isCoordinator(profile) || profile?.roles.includes("admin"))) redirect("/supervision");
  const sb = await supabaseServer();
  const { data } = await sb.from("staff").select("id, prefix, first_name, last_name").eq("approved", true).order("first_name");
  const staff = (data ?? []).map((s) => ({ id: s.id as string, name: fullName(s as { prefix: string | null; first_name: string; last_name: string }) }));
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="นำเข้าจากระบบเดิม" module="supervision" back="/supervision/settings" help="supervision"
        subtitle="การจอง ผลการนิเทศ เอกสาร และภาพกิจกรรม จากไฟล์ Excel ของระบบนิเทศเดิม" />
      <SupImportView staff={staff} />
    </div>
  );
}
