import { redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { withBase } from "@/lib/base-path";
import { Card, LinkTabs, SectionTitle } from "@/components/ui";
import { DEFAULT_FORM, type CtForm } from "@/lib/contract-eval";
import { isCtAdmin, listRounds, pickRound, roundMembers, staffOptions } from "../data";
import { CommitteeTable, MembersEditor, RoundForm, RoundFormEditor, StatusSwitch, type CommitteeRow } from "./settings-view";

export const metadata = { title: "ตั้งค่าประเมินครูอัตราจ้าง" };

const TABS = [
  { id: "round", label: "รอบการประเมิน" },
  { id: "members", label: "ผู้รับการประเมิน" },
  { id: "committee", label: "คณะกรรมการ" },
  { id: "form", label: "แบบประเมิน" },
] as const;

const thisYear = () => Number(new Date().toLocaleDateString("en-US", { year: "numeric", timeZone: "Asia/Bangkok" })) + 543;

export default async function CtSettingsPage({ searchParams }: { searchParams: Promise<{ y?: string; t?: string; new?: string }> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  if (!isCtAdmin(profile)) redirect("/contract-eval");
  const sb = await supabaseServer();
  const rounds = await listRounds(sb);
  const creating = sp.new === "1" || rounds.length === 0;
  const round = creating ? null : pickRound(rounds, sp.y);
  const tab = (TABS.find((t) => t.id === sp.t)?.id ?? "round") as (typeof TABS)[number]["id"];

  const header = (
    <PageHeader title="ตั้งค่าประเมินครูอัตราจ้าง" module="contract" back="/contract-eval" help="contract-eval"
      subtitle="รอบการประเมิน รายชื่อครูอัตราจ้าง คณะกรรมการ 1–3 คนต่อคน และแบบประเมิน" />
  );

  if (!round) {
    const { data: tpl } = await sb.from("ct_form_template").select("form").eq("id", 1).maybeSingle();
    const nextYear = rounds.length ? Math.max(...rounds.map((r) => r.year)) + 1 : thisYear();
    return (
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        {header}
        <Card>
          <SectionTitle>สร้างรอบการประเมินใหม่</SectionTitle>
          <RoundForm round={null} defaultYear={nextYear} />
          <p className="mt-2 text-xs text-muted">รอบใหม่ใช้แบบประเมินเริ่มต้น ({((tpl?.form as CtForm | undefined) ?? DEFAULT_FORM).domains.length} ด้าน) แก้ได้ในแท็บแบบประเมินหลังสร้างรอบ</p>
        </Card>
      </div>
    );
  }

  const [staff, members, { data: comm }, { data: sc }, { data: res }] = await Promise.all([
    staffOptions(sb),
    roundMembers(sb, round.id),
    sb.from("ct_committees").select("staff_id, slot, member_staff").eq("round_id", round.id),
    sb.from("ct_scores").select("staff_id, slot").eq("round_id", round.id),
    sb.from("ct_results").select("staff_id").eq("round_id", round.id),
  ]);
  const byId = new Map(staff.map((s) => [s.id, s]));
  const scores = (sc ?? []) as { staff_id: string; slot: number }[];
  const committees = (comm ?? []) as { staff_id: string; slot: number; member_staff: string }[];
  const published = new Set(((res ?? []) as { staff_id: string }[]).map((r) => r.staff_id));
  const sortName = (a: string, b: string) => (byId.get(a)?.name ?? "").localeCompare(byId.get(b)?.name ?? "", "th");
  const memberIds = members.map((m) => m.staff_id).sort(sortName);
  const committeeRows: CommitteeRow[] = memberIds.map((id) => ({
    staff_id: id, name: byId.get(id)?.name ?? "(ไม่พบในทะเบียน)", position: byId.get(id)?.position ?? "",
    members: committees.filter((c) => c.staff_id === id).sort((a, b) => a.slot - b.slot).map((c) => c.member_staff),
    scored: scores.filter((s) => s.staff_id === id).map((s) => s.slot),
    published: published.has(id),
  }));
  const q = (t: string) => `/contract-eval/settings?y=${round.year}&t=${t}`;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      {header}
      <nav aria-label="ปีการประเมิน" className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">ปี:</span>
        {rounds.map((r) => (
          <a key={r.id} href={withBase(`/contract-eval/settings?y=${r.year}&t=${tab}`)} aria-current={r.id === round.id ? "page" : undefined}
            className={`inline-flex min-h-10 items-center rounded-full px-4 font-semibold ${r.id === round.id ? "bg-teal-800 text-white" : "border-[1.5px] border-slate-300 bg-white"}`}>{r.year}</a>
        ))}
        <a href={withBase("/contract-eval/settings?new=1")} className="inline-flex min-h-10 items-center rounded-full border-[1.5px] border-dashed border-teal-500 px-4 font-semibold text-teal-800">+ รอบใหม่</a>
      </nav>
      <LinkTabs label="หมวดการตั้งค่า" current={tab} tabs={TABS.map((t) => ({ id: t.id, label: t.label, href: q(t.id) }))} />

      {tab === "round" && (
        <>
          <Card><SectionTitle>สถานะรอบ</SectionTitle><StatusSwitch round={round} /></Card>
          <Card><SectionTitle>ข้อมูลรอบ ปี {round.year}</SectionTitle><RoundForm key={round.id} round={round} defaultYear={round.year} /></Card>
        </>
      )}
      {tab === "members" && (
        <Card>
          <SectionTitle>ผู้รับการประเมิน ({members.length} คน)</SectionTitle>
          <MembersEditor key={`${round.id}-${memberIds.join()}`} roundId={round.id} staff={staff} initial={memberIds}
            locked={[...new Set(scores.map((s) => s.staff_id))]} />
        </Card>
      )}
      {tab === "committee" && (
        <Card>
          <SectionTitle>คณะกรรมการประเมิน (1–3 คนต่อคน)</SectionTitle>
          <p className="mb-2 text-sm text-muted">ผลการประเมินใช้คะแนนเฉลี่ยของกรรมการทุกคน · ประกาศผลได้เมื่อกรรมการให้คะแนนครบ</p>
          <CommitteeTable roundId={round.id} rows={committeeRows} staff={staff} />
        </Card>
      )}
      {tab === "form" && (
        <Card>
          <SectionTitle>แบบประเมินของรอบปี {round.year}</SectionTitle>
          <RoundFormEditor key={round.id} roundId={round.id} initial={round.form} locked={scores.length > 0} />
        </Card>
      )}
    </div>
  );
}
