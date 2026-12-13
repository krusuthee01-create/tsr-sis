import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { canManage, loadBases } from "../../data";
import { BasesForm } from "./bases-form";

export const metadata = { title: "ฐานในการคำนวณเลื่อนเงินเดือน" };

export default async function BasesPage() {
  const sb = await supabaseServer();
  if (!(await canManage(sb))) redirect("/salary");
  const bases = await loadBases(sb);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="ฐานในการคำนวณและช่วงเงินเดือน" subtitle="แก้เมื่อ ก.ค.ศ. ประกาศตัวเลขใหม่ · ใช้กับการคำนวณครั้งถัดไป ผลที่บันทึกแล้วไม่เปลี่ยน"
        module="salary" back="/salary/manage" help="salary" />
      <BasesForm initial={bases} />
    </div>
  );
}
