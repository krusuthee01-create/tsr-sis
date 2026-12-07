import { ListChecks, Printer, SealCheck } from "@phosphor-icons/react/dist/ssr";
import { getProfile } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, LinkButton, SectionTitle } from "@/components/ui";
import { formatThaiDateTime } from "@/lib/thai-date";
import { expectedLevel, fmt2, PASS_SCORE, SLOT_LABELS } from "@/lib/pa";
import { fullName } from "../../../../work/data";
import { isPaAdmin } from "../../../data";
import { loadResult } from "../../../result-data";
import { AcknowledgeButton } from "./ack";

export const metadata = { title: "ผลการประเมิน วPA" };

export default async function ResultPage({ params }: { params: Promise<{ year: string; staffId: string }> }) {
  const { year: ys, staffId } = await params;
  const [profile, d] = await Promise.all([getProfile(), loadResult(ys, staffId)]);
  const { year, person, result, rows } = d;
  const owner = profile?.id === staffId;
  const admin = isPaAdmin(profile);
  const exp = expectedLevel(person.academic_rank, person.position);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="ผลการประเมิน วPA" module="pa" back={owner ? `/pa?y=${year}` : `/pa?y=${year}&t=overview`}
        subtitle={`${fullName(person)} · ปีงบประมาณ ${year}`}
        actions={<LinkButton href={`/pa/print/${year}/${staffId}`} variant="secondary"><Printer size={20} /> พิมพ์ใบ PA3</LinkButton>} />

      <Card className={result.passed ? "bg-green-50" : "bg-red-50"}>
        <div className="flex flex-wrap items-center gap-4">
          <SealCheck size={56} weight="fill" className={result.passed ? "text-green-700" : "text-red-700"} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-sm">ผลการประเมิน</p>
            <p className={`text-2xl font-bold ${result.passed ? "text-green-900" : "text-red-900"}`}>{result.passed ? "ผ่านเกณฑ์การประเมิน" : "ไม่ผ่านเกณฑ์การประเมิน"}</p>
            <p>คะแนนเฉลี่ย <b className="text-xl">{fmt2(result.avg)}</b> / 100 <span className="text-sm text-muted">(เกณฑ์: กรรมการทุกท่าน ≥ {PASS_SCORE} และเฉลี่ย ≥ {PASS_SCORE})</span></p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-black/10 pt-3 text-sm">
          <span className="min-w-0 flex-1">ยืนยันผลเมื่อ {formatThaiDateTime(result.confirmed_at)}{result.legacy && " · นำเข้าจากระบบเดิม"}
            {result.acknowledged_at && <> · รับทราบผลแล้ว {formatThaiDateTime(result.acknowledged_at)}</>}</span>
          {owner && !result.acknowledged_at && <AcknowledgeButton year={year} />}
        </div>
      </Card>

      <Card>
        <SectionTitle>คะแนนจากคณะกรรมการ</SectionTitle>
        <p className="mb-3 text-sm text-muted">ระดับการปฏิบัติที่คาดหวัง: {exp.rank} — <b>{exp.level}</b></p>
        <div className="grid gap-3 md:grid-cols-3">
          {rows.map((r) => (
            <section key={r.slot} className="flex flex-col gap-1 rounded-2xl border-[1.5px] border-slate-200 p-3">
              <p className="text-xs text-muted">{SLOT_LABELS[r.slot]}</p>
              <p className="font-semibold">{r.name || "-"}</p>
              {r.score ? (
                <>
                  <p className={`text-3xl font-bold ${r.score.total >= PASS_SCORE ? "text-green-800" : "text-red-800"}`}>{fmt2(r.score.total)}</p>
                  <dl className="grid grid-cols-[1fr_auto] gap-x-2 text-sm">
                    <dt>ส่วนที่ 1 (60)</dt><dd className="text-right font-semibold">{r.score.part1 ?? "–"}</dd>
                    <dt>ส่วนที่ 2 (40)</dt><dd className="text-right font-semibold">{fmt2(r.part2)}</dd>
                  </dl>
                  {r.score.legacy && <p className="text-xs text-muted">ระบบเดิมเก็บเฉพาะคะแนนรวม</p>}
                </>
              ) : <p className="text-muted">ไม่มีคะแนน</p>}
            </section>
          ))}
        </div>
      </Card>

      {rows.some((r) => r.score?.strengths || r.score?.improvements || r.score?.comments) && (
        <Card>
          <SectionTitle>ความเห็นของคณะกรรมการ</SectionTitle>
          <div className="flex flex-col gap-3">
            {rows.filter((r) => r.score?.strengths || r.score?.improvements || r.score?.comments).map((r) => (
              <section key={r.slot} className="rounded-2xl bg-slate-50 p-3 text-sm">
                <p className="mb-1 font-semibold">{SLOT_LABELS[r.slot]} · {r.name}</p>
                {([["จุดเด่น", r.score?.strengths], ["จุดที่ควรพัฒนา", r.score?.improvements], ["ข้อเสนอแนะ", r.score?.comments]] as const).filter(([, t]) => t).map(([k, t]) => (
                  <p key={k} className="whitespace-pre-line"><b>{k}:</b> {t}</p>
                ))}
              </section>
            ))}
          </div>
        </Card>
      )}
      {(admin || !owner) && (
        <div><LinkButton href={`/pa/evaluate/${year}/${staffId}`} variant="ghost"><ListChecks size={20} /> ดูแบบ PA2 รายข้อ</LinkButton></div>
      )}
    </div>
  );
}
