import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { canManageReports } from "../data";
import { ReportImportView } from "./import-view";

export const metadata = { title: "นำเข้าผลการเรียนจากระบบเดิม" };

export default async function ReportImportPage() {
  const sb = await supabaseServer();
  if (!(await canManageReports(sb))) redirect("/report-cards");
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="นำเข้าผลการเรียนจากระบบเดิม" module="report" back="/report-cards" help="report-cards"
        subtitle="ไฟล์ Excel ของระบบแจ้งผลการเรียนเดิม (ชีต Students, Subjects, Scores)" />
      <ReportImportView />
    </div>
  );
}
