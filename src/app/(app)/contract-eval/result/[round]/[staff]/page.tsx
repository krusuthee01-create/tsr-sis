import { notFound, redirect } from "next/navigation";
import { Printer } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, LinkButton } from "@/components/ui";
import { StaffAvatar } from "@/components/staff-avatar";
import { domainScores, SELF_STATUS, type CtForm } from "@/lib/contract-eval";
import { isCtAdmin, myStaffId, nameOf, thaiDate, type Person, type Round } from "../../../data";
import { AdminPanel, TeacherResult, type DomainAvg, type ResultRow, type SlotRow } from "./result-view";

export const metadata = { title: "ผลการประเมิน ครูอัตราจ้าง" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** คะแนนรายด้าน = ค่าเฉลี่ยของกรรมการทุกคน */
function averageDomains(form: CtForm, scores: { items: Record<string, number> }[]): DomainAvg[] {
  const per = scores.map((s) => domainScores(form, s.items));
  return form.domains.map((d, i) => ({
    title: d.title, max: per[0]?.[i]?.max ?? d.items.reduce((t, x) => t + x.weight, 0),
    score: per.length ? Math.round((per.reduce((t, p) => t + p[i].score, 0) / per.length) * 100) / 100 : 0,
  }));
}

export default async function ResultPage({ params }: { params: Promise<{ round: string; staff: string }> }) {
  const { round: id, staff: staffId } = await params;
  if (!UUID.test(id) || !UUID.test(staffId)) notFound();
  const [profile, sb] = await Promise.all([getProfile(), supabaseServer()]);
  const me = await myStaffId(sb);
  const admin = isCtAdmin(profile);
  const own = me === staffId;
  if (!own && !admin) redirect(`/contract-eval/score/${id}/${staffId}`);

  const [{ data: round }, { data: member }, { data: person }, { data: res }] = await Promise.all([
    sb.from("ct_rounds").select("id, year, title, start_date, end_date, self_due, status, form").eq("id", id).maybeSingle(),
    sb.from("ct_members").select("self_status").eq("round_id", id).eq("staff_id", staffId).maybeSingle(),
    sb.from("staff").select("id, prefix, first_name, last_name, position, photo_file_id").eq("id", staffId).maybeSingle(),
    sb.from("ct_results").select("avg, level, recommendation, director_comment, published_at, acknowledged_at, teacher_note").eq("round_id", id).eq("staff_id", staffId).maybeSingle(),
  ]);
  if (!round || !member || !person) redirect("/contract-eval");
  const r = round as Round;
  const p = person as Person;
  const result = res ? ({ ...res, avg: Number(res.avg) } as ResultRow) : null;

  let slots: SlotRow[] = [];
  let domains: DomainAvg[] = [];
  if (admin) {
    const [{ data: comm }, { data: sc }] = await Promise.all([
      sb.from("ct_committees").select("slot, member:member_staff(prefix, first_name, last_name)").eq("round_id", id).eq("staff_id", staffId).order("slot"),
      sb.from("ct_scores").select("slot, items, total, comment").eq("round_id", id).eq("staff_id", staffId),
    ]);
    const scores = (sc ?? []) as { slot: number; items: Record<string, number>; total: number; comment: string | null }[];
    slots = ((comm ?? []) as unknown as { slot: number; member: { prefix: string | null; first_name: string; last_name: string | null } | null }[]).map((c) => {
      const s = scores.find((x) => x.slot === c.slot);
      return { slot: c.slot, name: c.member ? nameOf(c.member) : "-", total: s ? Number(s.total) : null, comment: s?.comment ?? "" };
    });
    domains = averageDomains(r.form, scores);
  } else if (result) {
    // ครูไม่มีสิทธิ์อ่านคะแนนรายกรรมการ: เซิร์ฟเวอร์รวมเป็นค่าเฉลี่ยรายด้านให้เท่านั้น
    try {
      const { data: sc } = await supabaseAdmin().from("ct_scores").select("items").eq("round_id", id).eq("staff_id", staffId);
      domains = averageDomains(r.form, (sc ?? []) as { items: Record<string, number> }[]);
    } catch { domains = []; }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="ผลการประเมินการปฏิบัติงาน" module="contract" back={`/contract-eval?y=${r.year}`} help="contract-eval"
        subtitle={`${r.title} · ช่วงประเมิน ${thaiDate(r.start_date)} – ${thaiDate(r.end_date)}`}
        actions={result || admin ? <LinkButton href={`/contract-eval/print/${r.id}?staff=${staffId}`} variant="secondary"><Printer size={20} /> พิมพ์ A4</LinkButton> : undefined} />
      <Card className="flex flex-wrap items-center gap-3">
        <StaffAvatar person={p} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold">{nameOf(p)}</p>
          <p className="text-sm text-muted">{p.position} · ประเมินตนเอง: {SELF_STATUS[(member as { self_status: keyof typeof SELF_STATUS }).self_status]}</p>
        </div>
      </Card>
      {result ? <TeacherResult roundId={r.id} result={result} domains={domains} canAcknowledge={own} />
        : !admin && <Card><p className="font-semibold">ยังไม่ประกาศผลการประเมิน</p><p className="text-sm text-muted">เมื่อผู้อำนวยการประกาศผล ระบบจะแจ้งเตือนท่าน</p></Card>}
      {admin && <AdminPanel roundId={r.id} staffId={staffId} slots={slots} domains={domains} result={result}
        selfSubmitted={(member as { self_status: string }).self_status === "submitted"} />}
    </div>
  );
}
