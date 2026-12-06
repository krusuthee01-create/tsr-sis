import { redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { fullName } from "../data";
import { ImportView } from "./import-view";

export const metadata = { title: "นำเข้าข้อมูลส่งแผนจากระบบเดิม" };

export default async function ImportPage() {
  const profile = await getProfile();
  if (!(profile?.saraban_role === "director" || profile?.roles.includes("admin"))) redirect("/work");
  const sb = await supabaseServer();
  const { data } = await sb.from("staff").select("id, prefix, first_name, last_name").eq("approved", true).order("first_name");
  const staff = (data ?? []).map((s) => ({ id: s.id as string, name: fullName(s as { prefix: string | null; first_name: string; last_name: string }) }));
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader title="นำเข้าข้อมูลจากระบบเดิม" module="work" back="/work?t=stats" help="work"
        subtitle="ย้ายแผนการสอน บันทึกหลังสอน และคลังสื่อจาก Google Sheet ของระบบ GAS เดิม" />
      <ImportView staff={staff} />
    </div>
  );
}
