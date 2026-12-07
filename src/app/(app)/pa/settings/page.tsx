import { redirect } from "next/navigation";
import { FileXls } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { withBase } from "@/lib/base-path";
import { Card, LinkButton, SectionTitle } from "@/components/ui";
import { fullName, type StaffName } from "../../work/data";
import { isPaAdmin, yearContext, type CommitteeRow, type ExternalRow } from "../data";
import { CommitteeTable, ExternalsManager, FormsManager, MembersEditor, ScheduleForm } from "./settings-view";

export const metadata = { title: "ตั้งค่า วPA" };

export default async function PaSettingsPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  if (!isPaAdmin(profile)) redirect("/pa");
  const sb = await supabaseServer();
  const { year, years, settings } = await yearContext(sb, sp.y);

  const [{ data: staffRows }, { data: mem }, { data: comm }, { data: ext }, { data: subs }, { data: sc }, { data: res }, { data: forms }] = await Promise.all([
    sb.from("staff").select("id, prefix, first_name, last_name, position").eq("active", true).eq("approved", true).order("first_name"),
    sb.from("pa_members").select("staff_id, evaluate, learning_area").eq("year", year),
    sb.from("pa_committees").select("staff_id, slot, member_staff, member_external").eq("year", year),
    sb.from("pa_externals").select("id, name, position, organization, active").order("name"),
    sb.from("pa_submissions").select("staff_id").eq("year", year).limit(5000),
    sb.from("pa_scores").select("staff_id, slot").eq("year", year),
    sb.from("pa_results").select("staff_id").eq("year", year),
    sb.from("pa_forms").select("id, title, description, drive_file_id, external_url, file_name").order("sort").order("id"),
  ]);
  const staff = ((staffRows ?? []) as (StaffName & { id: string; position: string | null })[]).map((s) => ({ id: s.id, name: fullName(s), position: s.position ?? "" }));
  const byId = new Map(staff.map((s) => [s.id, s]));
  const members = (mem ?? []) as { staff_id: string; evaluate: boolean; learning_area: string | null }[];
  const committees = (comm ?? []) as CommitteeRow[];
  const scores = (sc ?? []) as { staff_id: string; slot: number }[];
  const confirmed = new Set(((res ?? []) as { staff_id: string }[]).map((r) => r.staff_id));
  const hasSub = new Set(((subs ?? []) as { staff_id: string }[]).map((s) => s.staff_id));
  const externals = ((ext ?? []) as ExternalRow[]).map((e) => ({ ...e, position: e.position ?? "", organization: e.organization ?? "" }));
  const sortName = (a: string, b: string) => (byId.get(a)?.name ?? "").localeCompare(byId.get(b)?.name ?? "", "th");

  const memberRows = members.map((m) => ({
    staff_id: m.staff_id, evaluate: m.evaluate, learning_area: m.learning_area ?? "",
    locked: hasSub.has(m.staff_id) || scores.some((s) => s.staff_id === m.staff_id),
  })).sort((a, b) => sortName(a.staff_id, b.staff_id));
  const committeeRows = members.filter((m) => m.evaluate).sort((a, b) => sortName(a.staff_id, b.staff_id)).map((m) => ({
    staff_id: m.staff_id, name: byId.get(m.staff_id)?.name ?? "(ไม่พบในทะเบียน)", position: byId.get(m.staff_id)?.position ?? "",
    committee: Object.fromEntries(committees.filter((c) => c.staff_id === m.staff_id).map((c) => [c.slot, c])),
    scored: scores.filter((s) => s.staff_id === m.staff_id).map((s) => s.slot),
    confirmed: confirmed.has(m.staff_id),
  }));

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <PageHeader title="ตั้งค่า วPA" module="pa" back={`/pa?y=${year}&t=overview`} help="pa"
        subtitle="กำหนดการเปิดรับ ผู้ต้องส่ง คณะกรรมการประเมิน 3 ท่านต่อคน และแบบฟอร์มให้ดาวน์โหลด"
        actions={<LinkButton href={`/pa/import?y=${year}`} variant="secondary"><FileXls size={20} /> นำเข้าจากระบบเดิม</LinkButton>} />

      <nav aria-label="ปีงบประมาณ" className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">ปีงบประมาณ:</span>
        {years.map((y) => (
          <a key={y} href={withBase(`/pa/settings?y=${y}`)} aria-current={y === year ? "page" : undefined}
            className={`inline-flex min-h-10 items-center rounded-full px-4 font-semibold ${y === year ? "bg-indigo-800 text-white" : "border-[1.5px] border-slate-300 bg-white"}`}>{y}</a>
        ))}
      </nav>

      <Card>
        <SectionTitle>กำหนดการเปิดรับ ปีงบประมาณ {year}</SectionTitle>
        <ScheduleForm key={`s-${year}`} year={year} settings={settings} />
      </Card>
      <Card>
        <SectionTitle>ผู้ต้องส่ง วPA ({members.length} คน)</SectionTitle>
        <MembersEditor key={`m-${year}-${members.length}`} year={year} staff={staff} initial={memberRows} />
      </Card>
      <Card>
        <SectionTitle>คณะกรรมการประเมิน (3 ท่านต่อคน)</SectionTitle>
        <CommitteeTable key={`c-${year}-${committees.length}-${committeeRows.length}`} year={year} rows={committeeRows} staff={staff} externals={externals} />
      </Card>
      <Card>
        <SectionTitle>ผู้ทรงคุณวุฒิภายนอก</SectionTitle>
        <ExternalsManager externals={externals} />
      </Card>
      <Card>
        <SectionTitle>แบบฟอร์ม / คู่มือให้ดาวน์โหลด</SectionTitle>
        <FormsManager forms={((forms ?? []) as { id: number; title: string; description: string | null; drive_file_id: string | null; external_url: string | null; file_name: string | null }[])
          .map((f) => ({ id: f.id, title: f.title, description: f.description, is_file: Boolean(f.drive_file_id), file_name: f.file_name, external_url: f.external_url }))} />
      </Card>
    </div>
  );
}
