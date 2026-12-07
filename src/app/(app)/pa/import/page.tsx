import { redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { fullName, type StaffName } from "../../work/data";
import { isPaAdmin, yearContext } from "../data";
import { PaImportView } from "./import-view";

export const metadata = { title: "นำเข้าข้อมูล วPA จากระบบเดิม" };

export default async function PaImportPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  if (!isPaAdmin(profile)) redirect("/pa");
  const sb = await supabaseServer();
  const [{ year }, { data }] = await Promise.all([
    yearContext(sb, sp.y),
    sb.from("staff").select("id, prefix, first_name, last_name").eq("approved", true).order("first_name"),
  ]);
  const staff = ((data ?? []) as (StaffName & { id: string })[]).map((s) => ({ id: s.id, name: fullName(s) }));
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="นำเข้าจากระบบเดิม" module="pa" back={`/pa/settings?y=${year}`} help="pa"
        subtitle="รายการส่งงาน PA1–PA3 กำหนดการ และคะแนนรวมของคณะกรรมการ จากไฟล์ Excel ของระบบ วPA เดิม" />
      <PaImportView staff={staff} year={year} />
    </div>
  );
}
