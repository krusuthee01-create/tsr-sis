import { notFound, redirect } from "next/navigation";
import { getProfile, getSettings, supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { PrintButton } from "@/components/export-button";
import { withBase } from "@/lib/base-path";
import { formatThaiDate } from "@/lib/thai-date";
import { LEVEL_SCALE, RECOMMENDATIONS, domainScores, isRecommendation, totalOf, type SelfData } from "@/lib/contract-eval";
import { ExportButton } from "../../../work/export-button";
import { isCtAdmin, myStaffId, nameOf, roundProgress, thaiDate, type Person, type Round } from "../../data";

export const metadata = { title: "พิมพ์ผลการประเมินครูอัตราจ้าง" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cell = "border border-black px-1.5 py-0.5";
const f2 = (n: number | null | undefined) => (typeof n === "number" ? n.toFixed(2) : "–");
const recText = (r: string | null | undefined) => (r && isRecommendation(r) ? RECOMMENDATIONS[r] : "–");

export default async function CtPrintPage({ params, searchParams }: { params: Promise<{ round: string }>; searchParams: Promise<{ staff?: string }> }) {
  const [{ round: id }, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(id) || (sp.staff && !UUID.test(sp.staff))) notFound();
  const [profile, settings, sb] = await Promise.all([getProfile(), getSettings(), supabaseServer()]);
  const admin = isCtAdmin(profile);
  const me = await myStaffId(sb);
  const { data: round } = await sb.from("ct_rounds").select("id, year, title, start_date, end_date, self_due, status, form").eq("id", id).maybeSingle();
  if (!round) notFound();
  const r = round as Round;
  const school = settings?.school_name ?? "โรงเรียน";

  if (!sp.staff) {
    if (!admin) redirect("/contract-eval");
    return <Summary round={r} school={school} rows={await roundProgress(sb, r.id)} />;
  }
  const staffId = sp.staff;
  if (!admin && staffId !== me) redirect("/contract-eval");
  const [{ data: person }, { data: member }, { data: res }] = await Promise.all([
    sb.from("staff").select("id, prefix, first_name, last_name, position, photo_file_id").eq("id", staffId).maybeSingle(),
    sb.from("ct_members").select("self").eq("round_id", id).eq("staff_id", staffId).maybeSingle(),
    sb.from("ct_results").select("avg, level, recommendation, director_comment, acknowledged_at, teacher_note").eq("round_id", id).eq("staff_id", staffId).maybeSingle(),
  ]);
  if (!person || !member || (!admin && !res)) redirect("/contract-eval");

  // ผู้ดูแลเห็นคะแนนรายกรรมการ · ครูเห็นเฉพาะค่าเฉลี่ย (เซิร์ฟเวอร์รวมให้)
  type Score = { slot: number; items: Record<string, number>; total: number };
  let scores: Score[] = [];
  let names: Record<number, string> = {};
  const { data: comm } = await sb.from("ct_committees").select("slot, member:member_staff(prefix, first_name, last_name)").eq("round_id", id).eq("staff_id", staffId).order("slot");
  const committees = (comm ?? []) as unknown as { slot: number; member: { prefix: string | null; first_name: string; last_name: string | null } | null }[];
  names = Object.fromEntries(committees.map((c) => [c.slot, c.member ? nameOf(c.member) : ""]));
  if (admin) {
    const { data: sc } = await sb.from("ct_scores").select("slot, items, total").eq("round_id", id).eq("staff_id", staffId).order("slot");
    scores = ((sc ?? []) as Score[]).map((s) => ({ ...s, total: Number(s.total) }));
  } else {
    try {
      const { data: sc } = await supabaseAdmin().from("ct_scores").select("slot, items, total").eq("round_id", id).eq("staff_id", staffId);
      scores = ((sc ?? []) as Score[]).map((s) => ({ ...s, total: Number(s.total) }));
    } catch { scores = []; }
  }
  return (
    <Individual round={r} school={school} person={person as Person} self={((member as { self: SelfData }).self ?? {})} scores={scores}
      committeeNames={names} slotCount={Math.max(committees.length, 1)} showSlots={admin}
      result={res ? { ...res, avg: Number(res.avg) } as { avg: number; level: string; recommendation: string; director_comment: string | null; acknowledged_at: string | null; teacher_note: string | null } : null} />
  );
}

function Toolbar({ children }: { children?: React.ReactNode }) {
  return (
    <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted">ขนาด A4 — เลือก “บันทึกเป็น PDF” ในหน้าต่างพิมพ์ได้</p>
      <div className="flex flex-wrap gap-2">{children}<PrintButton label="พิมพ์ / บันทึกเป็น PDF" /></div>
    </div>
  );
}

function Head({ school, title, round }: { school: string; title: string; round: Round }) {
  return (
    <header className="mb-3 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={withBase("/icons/logo.png")} alt="" className="mx-auto mb-1 size-14" />
      <h1 className="text-base font-bold">{title}</h1>
      <p>{school} · ปี พ.ศ. {round.year}</p>
      <p className="text-[13px]">ช่วงการประเมิน {thaiDate(round.start_date)} – {thaiDate(round.end_date)}</p>
    </header>
  );
}

function Sign({ label, name, date }: { label: string; name?: string; date?: string }) {
  return (
    <div className="break-inside-avoid text-center text-[13px]">
      <p className="mt-6">ลงชื่อ ........................................................</p>
      <p>({name || "........................................................"})</p>
      <p>{label}</p>
      <p>{date ? `วันที่ ${date}` : "วันที่ ........../........../.........."}</p>
    </div>
  );
}

function Individual({ round, school, person, self, scores, committeeNames, slotCount, showSlots, result }: {
  round: Round; school: string; person: Person; self: SelfData; scores: { slot: number; items: Record<string, number>; total: number }[];
  committeeNames: Record<number, string>; slotCount: number; showSlots: boolean;
  result: { avg: number; level: string; recommendation: string; director_comment: string | null; acknowledged_at: string | null; teacher_note: string | null } | null;
}) {
  const form = round.form;
  const slots = Array.from({ length: slotCount }, (_, i) => i + 1);
  const avgLevel = (key: string) => {
    const v = scores.map((s) => s.items[key]).filter((x): x is number => typeof x === "number");
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const domainAvg = form.domains.map((d, i) => {
    const per = scores.map((s) => domainScores(form, s.items)[i].score);
    return { max: d.items.reduce((t, x) => t + x.weight, 0), score: per.length ? per.reduce((a, b) => a + b, 0) / per.length : null };
  });
  const selfTotal = totalOf(form, self.items ?? {});
  const cols = 3 + (showSlots ? slots.length : 0) + 1;

  return (
    <div className="mx-auto max-w-[210mm]">
      <Toolbar />
      <article className="bg-white p-4 text-[13px] leading-snug text-black shadow sm:p-[12mm] print:p-0 print:shadow-none">
        <Head school={school} title="แบบประเมินการปฏิบัติงานครูอัตราจ้าง" round={round} />
        <table className="mb-3 w-full border-collapse">
          <tbody>
            <tr><th className={`${cell} w-36 text-left`}>ชื่อ–สกุล</th><td className={cell}>{nameOf(person)}</td></tr>
            <tr><th className={`${cell} text-left`}>ตำแหน่ง</th><td className={cell}>{person.position || "-"}</td></tr>
          </tbody>
        </table>
        <p className="mb-1 text-[12px]">ระดับ: {LEVEL_SCALE.map((l) => `${l.value} = ${l.label}`).join(" · ")} · คะแนนข้อ = ระดับ ÷ 5 × น้ำหนัก</p>
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[34rem] border-collapse text-center print:min-w-0">
            <thead>
              <tr>
                <th className={`${cell} text-left`}>รายการประเมิน</th>
                <th className={`${cell} w-12`}>น้ำหนัก</th>
                <th className={`${cell} w-12`}>ตนเอง</th>
                {showSlots && slots.map((s) => <th key={s} className={`${cell} w-12`}>กก.{s}</th>)}
                <th className={`${cell} w-14`}>เฉลี่ยกก.</th>
              </tr>
            </thead>
            <tbody>
              {form.domains.map((d, di) => (
                <DomainRows key={d.key} di={di} domain={d} self={self} scores={scores} slots={showSlots ? slots : []} avgLevel={avgLevel} cols={cols} domainAvg={domainAvg[di]} />
              ))}
              <tr className="font-bold">
                <td className={`${cell} text-right`} colSpan={2}>รวม (100)</td>
                <td className={cell}>{f2(selfTotal)}</td>
                {showSlots && slots.map((s) => <td key={s} className={cell}>{f2(scores.find((x) => x.slot === s)?.total)}</td>)}
                <td className={cell}>{f2(result?.avg ?? (scores.length ? scores.reduce((t, s) => t + s.total, 0) / scores.length : null))}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex flex-wrap gap-x-8 gap-y-1">
          <p><b>คะแนนเฉลี่ย:</b> {f2(result?.avg)}</p>
          <p><b>ระดับผลการประเมิน:</b> {result?.level ?? "–"}</p>
        </div>
        <p className="mt-1"><b>ข้อเสนอ:</b>{" "}
          {Object.entries(RECOMMENDATIONS).map(([k, v]) => (
            <span key={k} className="mr-4 whitespace-nowrap"><span className="mr-1 inline-block size-3.5 border border-black text-center align-middle text-[10px] leading-3">{result?.recommendation === k ? "✓" : ""}</span>{v}</span>
          ))}
        </p>
        <p className="mt-1"><b>ความเห็นของผู้อำนวยการ:</b> {result?.director_comment || "................................................................................................................"}</p>

        <div className="mt-2 grid grid-cols-3 gap-x-3">
          {slots.map((s) => <Sign key={s} label={s === 1 ? "ประธานกรรมการ" : "กรรมการ"} name={committeeNames[s]} />)}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-x-6">
          <Sign label="ผู้อำนวยการสถานศึกษา" />
          <Sign label="ผู้รับการประเมิน (รับทราบผล)" name={nameOf(person)} date={result?.acknowledged_at ? formatThaiDate(result.acknowledged_at.slice(0, 10)) : undefined} />
        </div>
        {result?.teacher_note && <p className="mt-2 text-[12px]">หมายเหตุผู้รับการประเมิน: {result.teacher_note}</p>}
      </article>
    </div>
  );
}

function DomainRows({ di, domain, self, scores, slots, avgLevel, cols, domainAvg }: {
  di: number; domain: Round["form"]["domains"][number]; self: SelfData; scores: { slot: number; items: Record<string, number> }[]; slots: number[];
  avgLevel: (k: string) => number | null; cols: number; domainAvg: { max: number; score: number | null };
}) {
  return (
    <>
      <tr><td className={`${cell} bg-slate-100 text-left font-bold print:bg-transparent`} colSpan={cols + 1}>ด้านที่ {di + 1} {domain.title}</td></tr>
      {domain.items.map((it, ii) => {
        const a = avgLevel(it.key);
        return (
          <tr key={it.key}>
            <td className={`${cell} text-left`}>{di + 1}.{ii + 1} {it.title}</td>
            <td className={cell}>{it.weight}</td>
            <td className={cell}>{self.items?.[it.key] ?? "–"}</td>
            {slots.map((s) => <td key={s} className={cell}>{scores.find((x) => x.slot === s)?.items[it.key] ?? "–"}</td>)}
            <td className={cell}>{a === null ? "–" : a.toFixed(2)}</td>
          </tr>
        );
      })}
      <tr className="italic">
        <td className={`${cell} text-right`} colSpan={cols}>คะแนนด้านที่ {di + 1} (เต็ม {domainAvg.max})</td>
        <td className={`${cell} font-semibold`}>{f2(domainAvg.score)}</td>
      </tr>
    </>
  );
}

function Summary({ round, school, rows }: { round: Round; school: string; rows: Awaited<ReturnType<typeof roundProgress>> }) {
  const excel: (string | number | null)[][] = [
    ["ที่", "ชื่อ–สกุล", "ตำแหน่ง", "คะแนนเฉลี่ย", "ระดับ", "ข้อเสนอ", "รับทราบ"],
    ...rows.map((p, i) => [i + 1, nameOf(p.staff), p.staff.position ?? "", p.result ? p.result.avg : null, p.result?.level ?? "ยังไม่ประกาศ",
      p.result ? recText(p.result.recommendation) : "", p.result?.acknowledged_at ? formatThaiDate(p.result.acknowledged_at.slice(0, 10)) : ""]),
  ];
  return (
    <div className="mx-auto max-w-[210mm]">
      <Toolbar><ExportButton filename={`ประเมินครูอัตราจ้าง-${round.year}.xlsx`} sheet={`ปี ${round.year}`} rows={excel} widths={[5, 30, 20, 12, 14, 24, 16]} /></Toolbar>
      <article className="bg-white p-4 text-[13px] leading-snug text-black shadow sm:p-[12mm] print:p-0 print:shadow-none">
        <Head school={school} title="สรุปผลการประเมินการปฏิบัติงานครูอัตราจ้าง" round={round} />
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[34rem] border-collapse text-center print:min-w-0">
            <thead>
              <tr>{["ที่", "ชื่อ–สกุล", "ตำแหน่ง", "คะแนน", "ระดับ", "ข้อเสนอ", "รับทราบ"].map((h) => <th key={h} className={cell}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((p, i) => (
                <tr key={p.staff.id}>
                  <td className={cell}>{i + 1}</td>
                  <td className={`${cell} text-left`}>{nameOf(p.staff)}</td>
                  <td className={`${cell} text-left`}>{p.staff.position}</td>
                  <td className={cell}>{f2(p.result?.avg)}</td>
                  <td className={cell}>{p.result?.level ?? "ยังไม่ประกาศ"}</td>
                  <td className={cell}>{p.result ? recText(p.result.recommendation) : "–"}</td>
                  <td className={cell}>{p.result?.acknowledged_at ? formatThaiDate(p.result.acknowledged_at.slice(0, 10)) : "–"}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td className={cell} colSpan={7}>ยังไม่มีรายชื่อ</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-x-6">
          <div />
          <Sign label="ผู้อำนวยการสถานศึกษา" />
        </div>
      </article>
    </div>
  );
}
