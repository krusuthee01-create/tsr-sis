import Link from "next/link";
import { ClipboardText, GearSix, Printer, UserCheck } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, EmptyState, LinkButton, SectionTitle, Stat } from "@/components/ui";
import { StaffAvatar } from "@/components/staff-avatar";
import { withBase } from "@/lib/base-path";
import { RECOMMENDATIONS, ROUND_STATUS, SELF_STATUS, isRecommendation } from "@/lib/contract-eval";
import { currentRound, isCtAdmin, myStaffId, nameOf, roundProgress, thaiDate, type Progress, type Round } from "./data";

export const metadata = { title: "ประเมินครูอัตราจ้าง" };

const SELF_TONE = { draft: "gray", submitted: "green", returned: "amber" } as const;

function RoundInfo({ round }: { round: Round }) {
  return (
    <p className="text-sm text-muted">
      {round.title} · ช่วงประเมิน {thaiDate(round.start_date)} – {thaiDate(round.end_date)}
      {round.self_due ? ` · ส่งประเมินตนเองภายใน ${thaiDate(round.self_due)}` : ""} · <Badge tone={round.status === "open" ? "green" : "gray"}>{ROUND_STATUS[round.status]}</Badge>
    </p>
  );
}

function resultBadge(p: Progress) {
  if (!p.result) return null;
  return <Badge tone="purple">ประกาศผลแล้ว{p.result.acknowledged_at ? " · รับทราบแล้ว" : ""}</Badge>;
}

export default async function ContractEvalPage({ searchParams }: { searchParams: Promise<{ y?: string }> }) {
  const sp = await searchParams;
  const [profile, sb] = await Promise.all([getProfile(), supabaseServer()]);
  const admin = isCtAdmin(profile);
  const { round, rounds } = await currentRound(sb, admin, sp.y);
  const header = (
    <PageHeader title="ประเมินครูอัตราจ้าง" module="contract" help="contract-eval"
      subtitle="ประเมินตนเอง · คณะกรรมการให้คะแนน · ผู้อำนวยการประกาศผลและข้อเสนอการต่อสัญญา"
      actions={admin ? <LinkButton href="/contract-eval/settings" variant="secondary"><GearSix size={20} /> ตั้งค่า</LinkButton> : undefined} />
  );
  if (!round) {
    return (
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        {header}
        <EmptyState icon={<UserCheck size={40} />} title="ยังไม่มีรอบการประเมิน"
          action={admin ? <LinkButton href="/contract-eval/settings">สร้างรอบการประเมิน</LinkButton> : undefined}>
          {admin ? "สร้างรอบ กำหนดรายชื่อครูอัตราจ้างและคณะกรรมการ แล้วเปิดรอบให้ครูประเมินตนเอง" : "เมื่อผู้บริหารเปิดรอบการประเมิน จะแสดงที่นี่"}
        </EmptyState>
      </div>
    );
  }

  const [me, progress] = await Promise.all([myStaffId(sb), roundProgress(sb, round.id)]);
  const mine = progress.find((p) => p.staff.id === me) ?? null;
  const assigned = progress.filter((p) => p.committee.some((c) => c.member_staff === me));
  const base = `/contract-eval`;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      {header}
      {rounds.length > 1 && (
        <nav aria-label="ปีการประเมิน" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">ปี:</span>
          {rounds.map((r) => (
            <a key={r.id} href={withBase(`${base}?y=${r.year}`)} aria-current={r.id === round.id ? "page" : undefined}
              className={`inline-flex min-h-10 items-center rounded-full px-4 font-semibold ${r.id === round.id ? "bg-teal-800 text-white" : "border-[1.5px] border-slate-300 bg-white"}`}>{r.year}</a>
          ))}
        </nav>
      )}

      {mine && (
        <Card>
          <SectionTitle>การประเมินของฉัน ปี {round.year}</SectionTitle>
          <RoundInfo round={round} />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Badge tone={SELF_TONE[mine.self_status]}>ประเมินตนเอง: {SELF_STATUS[mine.self_status]}</Badge>
            {resultBadge(mine)}
          </div>
          {mine.self_status === "returned" && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">ผู้บริหารส่งคืนให้แก้ไข กรุณาตรวจสอบและส่งใหม่</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <LinkButton href={`${base}/self/${round.id}`} variant={mine.result ? "secondary" : "primary"}>
              <ClipboardText size={20} /> {mine.self_status === "submitted" || round.status !== "open" ? "ดูการประเมินตนเอง" : "ประเมินตนเอง"}
            </LinkButton>
            {mine.result && <LinkButton href={`${base}/result/${round.id}/${mine.staff.id}`}><UserCheck size={20} /> ดูผลการประเมิน{mine.result.acknowledged_at ? "" : " และรับทราบ"}</LinkButton>}
          </div>
        </Card>
      )}

      {assigned.length > 0 && (
        <Card>
          <SectionTitle>ผู้รับการประเมินที่ท่านเป็นกรรมการ ({assigned.length} คน)</SectionTitle>
          {!mine && <RoundInfo round={round} />}
          <ul className="mt-2 flex flex-col divide-y divide-slate-100">
            {assigned.map((p) => {
              const slot = p.committee.find((c) => c.member_staff === me)!.slot;
              const done = p.scored.includes(slot);
              return (
                <li key={p.staff.id}>
                  <Link href={`${base}/score/${round.id}/${p.staff.id}`} className="flex min-h-16 items-center gap-3 rounded-xl px-2 py-2 hover:bg-slate-50">
                    <StaffAvatar person={p.staff} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{nameOf(p.staff)}</span>
                      <span className="block text-xs text-muted">{p.staff.position} · ประเมินตนเอง: {SELF_STATUS[p.self_status]}</span>
                    </span>
                    {p.result ? <Badge tone="purple">ประกาศผลแล้ว</Badge> : <Badge tone={done ? "green" : "amber"}>{done ? "ให้คะแนนแล้ว" : "รอให้คะแนน"}</Badge>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {admin && <AdminOverview round={round} rows={progress} />}

      {!mine && !assigned.length && !admin && (
        <EmptyState icon={<UserCheck size={40} />} title="ท่านไม่มีรายการในรอบนี้">ระบบนี้ใช้สำหรับครูอัตราจ้าง คณะกรรมการประเมิน และผู้บริหาร</EmptyState>
      )}
    </div>
  );
}

function AdminOverview({ round, rows }: { round: Round; rows: Progress[] }) {
  const submitted = rows.filter((r) => r.self_status === "submitted").length;
  const fullyScored = rows.filter((r) => r.committee.length > 0 && r.scored.length === r.committee.length).length;
  const published = rows.filter((r) => r.result).length;
  return (
    <Card>
      <SectionTitle action={<LinkButton href={`/contract-eval/print/${round.id}`} variant="secondary" size="sm"><Printer size={18} /> พิมพ์สรุป / Excel</LinkButton>}>
        ความคืบหน้าทุกคน ปี {round.year}
      </SectionTitle>
      <RoundInfo round={round} />
      <div className="my-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="ผู้รับการประเมิน" value={rows.length} />
        <Stat label="ส่งประเมินตนเอง" value={`${submitted}/${rows.length}`} tone="green" />
        <Stat label="กรรมการให้คะแนนครบ" value={`${fullyScored}/${rows.length}`} tone="amber" />
        <Stat label="ประกาศผลแล้ว" value={`${published}/${rows.length}`} tone="blue" />
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">ยังไม่มีรายชื่อ · <Link className="font-semibold text-teal-800 underline" href={`/contract-eval/settings?y=${round.year}&t=members`}>เพิ่มรายชื่อ</Link></p>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100">
          {rows.map((p) => (
            <li key={p.staff.id}>
              <Link href={`/contract-eval/result/${round.id}/${p.staff.id}`} className="flex min-h-16 flex-wrap items-center gap-3 rounded-xl px-2 py-2 hover:bg-slate-50">
                <StaffAvatar person={p.staff} size="md" />
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block font-semibold">{nameOf(p.staff)}</span>
                  <span className="block text-xs text-muted">{p.staff.position}</span>
                </span>
                <span className="flex flex-wrap gap-1">
                  <Badge tone={SELF_TONE[p.self_status]}>ตนเอง: {SELF_STATUS[p.self_status]}</Badge>
                  {p.committee.length === 0 ? <Badge tone="red">ยังไม่มีกรรมการ</Badge>
                    : <Badge tone={p.scored.length === p.committee.length ? "green" : "amber"}>กรรมการ {p.scored.length}/{p.committee.length}</Badge>}
                  {p.result && <Badge tone="purple">{p.result.avg.toFixed(2)} · {p.result.level} · {isRecommendation(p.result.recommendation) ? RECOMMENDATIONS[p.result.recommendation] : ""}</Badge>}
                  {p.result?.acknowledged_at && <Badge tone="blue">รับทราบแล้ว</Badge>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
