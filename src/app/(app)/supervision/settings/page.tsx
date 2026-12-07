import { redirect } from "next/navigation";
import { getProfile, getSettings, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { FileXls } from "@phosphor-icons/react/dist/ssr";
import { Card, LinkButton, SectionTitle } from "@/components/ui";
import type { FormItem } from "@/lib/supervision";
import { fullName, termContext, type StaffName } from "../../work/data";
import { isCoordinator } from "../data";
import { FormsManager, SupervisorsEditor } from "./settings-view";

export const metadata = { title: "ตั้งค่านิเทศภายใน" };

export default async function SupervisionSettings({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  if (!isCoordinator(profile)) redirect("/supervision");
  const [sb, { current }, settings] = await Promise.all([supabaseServer(), termContext(), getSettings()]);
  const thisYear = current.year ?? settings?.current_year ?? 2569;
  const year = /^\d{4}$/.test(sp.y ?? "") ? Number(sp.y) : thisYear;
  const [{ data: staff }, { data: sups }, { data: forms }, { data: used }] = await Promise.all([
    sb.from("staff").select("id, prefix, first_name, last_name, position").eq("active", true).eq("approved", true).order("first_name"),
    sb.from("supervision_supervisors").select("staff_id, duty").eq("year", year).order("sort"),
    sb.from("supervision_forms").select("id, name, items, excellent, very_good, good, active").order("id"),
    sb.from("supervision_evaluations").select("form_id").not("form_id", "is", null).limit(10000),
  ]);
  const usedSet = new Set(((used ?? []) as { form_id: number }[]).map((u) => u.form_id));
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="ตั้งค่านิเทศภายใน" module="supervision" back="/supervision?t=manage" help="supervision"
        subtitle="รายชื่อผู้นิเทศตามคำสั่งแต่งตั้งรายปี และแบบประเมิน (เปิดใช้ทีละ 1 แบบ)"
        actions={<LinkButton href="/supervision/import" variant="secondary"><FileXls size={20} /> นำเข้าจากระบบเดิม</LinkButton>} />
      <Card>
        <SectionTitle>ผู้นิเทศ ปีการศึกษา {year}</SectionTitle>
        <SupervisorsEditor key={year} year={year} years={[thisYear + 1, thisYear, thisYear - 1, thisYear - 2]}
          staff={((staff ?? []) as (StaffName & { id: string; position: string | null })[]).map((s) => ({ id: s.id, name: fullName(s), position: s.position ?? "" }))}
          initial={((sups ?? []) as { staff_id: string; duty: string | null }[]).map((s) => ({ staff_id: s.staff_id, duty: s.duty ?? "" }))} />
      </Card>
      <Card>
        <SectionTitle>แบบประเมิน</SectionTitle>
        <FormsManager forms={((forms ?? []) as { id: number; name: string; items: FormItem[]; excellent: number; very_good: number; good: number; active: boolean }[])
          .map((f) => ({ ...f, excellent: Number(f.excellent), very_good: Number(f.very_good), good: Number(f.good), used: usedSet.has(f.id) }))} />
      </Card>
    </div>
  );
}
