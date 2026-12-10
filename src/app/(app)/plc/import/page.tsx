import { redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { fullName } from "@/lib/domain";
import { PlcImportView } from "./import-view";

export const metadata = { title: "นำเข้าบันทึก PLC จากระบบเดิม" };

export default async function PlcImportPage() {
  const profile = await getProfile();
  if (!(profile?.roles.includes("admin") || profile?.saraban_role === "director")) redirect("/plc");
  const sb = await supabaseServer();
  const { data } = await sb.from("staff").select("id, prefix, first_name, last_name").eq("approved", true).order("first_name");
  const staff = (data ?? []).map((s) => ({ id: s.id as string, name: fullName(s as { prefix: string | null; first_name: string; last_name: string }) }));
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="นำเข้าบันทึก PLC จากระบบเดิม" module="plc" back="/plc" help="plc"
        subtitle="บันทึก PLC-1/2/3 และรายชื่อสมาชิก จากไฟล์ Excel ของระบบรายงาน PLC เดิม" />
      <PlcImportView staff={staff} />
    </div>
  );
}
