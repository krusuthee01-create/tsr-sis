import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { fullName } from "@/lib/domain";
import { canManage } from "../../data";
import { SalaryImportView } from "./import-view";

export const metadata = { title: "นำเข้าผลเลื่อนเงินเดือนจากระบบเดิม" };

export default async function SalaryImportPage() {
  const sb = await supabaseServer();
  if (!(await canManage(sb))) redirect("/salary");
  const { data } = await sb.from("staff").select("id, prefix, first_name, last_name").eq("approved", true).order("first_name");
  const staff = (data ?? []).map((s) => ({ id: s.id as string, name: fullName(s as { prefix: string | null; first_name: string; last_name: string }) }));
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="นำเข้าผลเลื่อนเงินเดือนจากระบบเดิม" module="salary" back="/salary/manage" help="salary"
        subtitle="ไฟล์ Excel จาก Google Sheets ของระบบแจ้งผลเดิม (ชีต Teachers และ Scores)" />
      <SalaryImportView staff={staff} />
    </div>
  );
}
