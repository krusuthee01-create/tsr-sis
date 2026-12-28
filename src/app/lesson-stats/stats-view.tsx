import Link from "next/link";
import { formatPct, gradeRows, periodLabel, shareRows, type LessonStats } from "@/lib/lesson-stats";
import { ShareBox } from "./share-box";

// แบบ ข. "ชั้นวางแผน" (1 ช่อง = 1 รายการ แยกตามกลุ่มสาระ) + ตารางสรุปของแบบ ก.
// ตัวเลือกช่วงเวลาเป็นลิงก์ (?y=&t=) ใช้ได้แม้ไม่มี JavaScript และแชร์ลิงก์ช่วงที่เลือกได้
const NAVY = "#1E3A8A";
const LOTUS = "#DB2777";
const fmt = (n: number) => n.toLocaleString("th-TH");

function updatedLabel(iso: string | null) {
  if (!iso) return null;
  return new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " น.";
}

function Units({ n, color }: { n: number; color: string }) {
  if (!n) return <span className="h-3.5 text-sm text-muted">–</span>;
  return (
    <span className="flex flex-wrap gap-[3px]" aria-hidden>
      {Array.from({ length: n }, (_, i) => <i key={i} className="block h-3 w-[7px] rounded-[2px] md:h-3.5 md:w-[9px]" style={{ background: color }} />)}
    </span>
  );
}

export function StatsView({ stats, failed }: { stats: LessonStats | null; failed: boolean }) {
  if (failed || !stats) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-semibold text-navy-800">แผนการจัดการเรียนรู้และบันทึกหลังสอน</h1>
        <p className="mt-3 text-muted">โหลดข้อมูลไม่สำเร็จ ลองรีเฟรชหน้านี้อีกครั้ง</p>
      </main>
    );
  }
  const year = stats.year;
  const years = [...new Set(stats.periods.map((p) => p.year))];
  const terms = stats.periods.filter((p) => p.year === year).map((p) => p.term).sort();
  const rows = shareRows(stats);
  const grades = gradeRows(stats);
  const areasWithPlans = rows.filter((r) => r.plan > 0 && r.name !== "ไม่ระบุ").length;
  const href = (y: number, t: number | null) => `/lesson-stats?y=${y}${t ? `&t=${t}` : ""}`;
  const seg = (active: boolean) =>
    `inline-flex min-h-10 flex-1 items-center justify-center rounded-[9px] px-3 text-[15px] sm:flex-none ${active ? "bg-white font-semibold text-navy-800" : "text-navy-100 hover:bg-white/10"}`;

  return (
    <main>
      <section className="bg-navy-800 text-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 md:grid-cols-[1.2fr_1fr] md:items-end md:gap-10 md:py-9">
          <div className="min-w-0">
            <h1 className="font-display text-[22px] font-semibold leading-snug md:text-[30px]">แผนการจัดการเรียนรู้และ<br className="sm:hidden" />บันทึกหลังสอน</h1>
            <p className="mt-2 max-w-[40rem] text-navy-100 md:text-[17px]">
              {year ? `${periodLabel(year, stats.term)} ครู ${fmt(stats.teachers)} คนร่วมส่งงาน ครอบคลุม ${areasWithPlans} กลุ่มสาระ นับเฉพาะงานที่ผู้อำนวยการอนุมัติแล้ว` : "ยังไม่มีงานที่อนุมัติแล้ว"}
            </p>
            {year && (
              <nav aria-label="เลือกช่วงเวลา" className="mt-5 flex flex-wrap gap-2 print:hidden">
                <div className="flex w-full rounded-xl border border-white/20 bg-white/[.08] p-[3px] sm:w-auto">
                  <Link href={href(year, null)} aria-current={stats.term === null ? "page" : undefined} className={seg(stats.term === null)}>ทั้งปี {year}</Link>
                  {terms.map((t) => <Link key={t} href={href(year, t)} aria-current={stats.term === t ? "page" : undefined} className={seg(stats.term === t)}>ภาคเรียน {t}</Link>)}
                </div>
                {years.length > 1 && (
                  <div className="flex rounded-xl border border-white/20 bg-white/[.08] p-[3px]">
                    {years.map((y) => <Link key={y} href={href(y, null)} aria-current={y === year ? "page" : undefined} className={seg(y === year)}>ปี {y}</Link>)}
                  </div>
                )}
              </nav>
            )}
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-4">
            <div className="flex flex-col-reverse"><dt className="text-[15px] text-navy-100">แผนการจัดการเรียนรู้</dt><dd className="font-display text-[40px] font-semibold leading-none tracking-tight md:text-[56px]" data-testid="kpi-plan">{fmt(stats.plan)}</dd></div>
            <div className="flex flex-col-reverse"><dt className="text-[15px] text-navy-100">บันทึกหลังสอน</dt><dd className="font-display text-[40px] font-semibold leading-none tracking-tight text-[#F9A8D4] md:text-[56px]" data-testid="kpi-rec">{fmt(stats.rec)}</dd></div>
            <div className="flex flex-col-reverse"><dt className="text-[15px] text-navy-100">ครูที่ร่วมส่งงาน</dt><dd className="font-display text-[40px] font-semibold leading-none tracking-tight md:text-[56px]">{fmt(stats.teachers)}</dd></div>
          </dl>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4">
        <section className="mt-6 rounded-2xl border border-line bg-white" aria-labelledby="shelf-h">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pb-1.5 pt-4 md:px-6">
            <h2 id="shelf-h" className="font-display text-lg font-semibold">ชั้นวางแผนการสอน แยกตามกลุ่มสาระ</h2>
            <p className="flex flex-wrap gap-x-4 text-sm text-muted md:ml-auto">
              <span><i className="mr-1.5 inline-block size-2.5 rounded-[2px] align-middle" style={{ background: NAVY }} />1 ช่อง = 1 แผน</span>
              <span><i className="mr-1.5 inline-block size-2.5 rounded-[2px] align-middle" style={{ background: LOTUS }} />1 ช่อง = บันทึก 1 ครั้ง</span>
            </p>
          </div>
          {rows.length ? (
            <ul className="px-4 pb-3 md:px-6">
              {rows.map((r) => (
                <li key={r.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-t border-slate-100 py-2.5 first:border-t-0 md:grid-cols-[15rem_minmax(0,1fr)_7.5rem]"
                    aria-label={`${r.name} แผน ${r.plan} แผน (${formatPct(r.planPct)}) บันทึกหลังสอน ${r.rec} ครั้ง (${formatPct(r.recPct)})`}>
                  <span className="font-medium leading-snug">{r.name}</span>
                  <span className="col-span-2 row-start-2 grid gap-[5px] md:col-span-1 md:col-start-2 md:row-start-1">
                    <Units n={r.plan} color={NAVY} /><Units n={r.rec} color={LOTUS} />
                  </span>
                  <span className="text-right leading-snug tabular-nums md:col-start-3 md:row-start-1">
                    <b className="font-semibold">{fmt(r.plan)} แผน</b>
                    <span className="block text-sm text-muted">{formatPct(r.planPct)} · บันทึก {fmt(r.rec)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="px-6 pb-6 pt-2 text-muted">ยังไม่มีงานที่อนุมัติแล้วในช่วงนี้</p>}
        </section>

        {grades.length > 0 && (
          <section className="mt-5 rounded-2xl border border-line bg-white" aria-labelledby="grade-h">
            <h2 id="grade-h" className="px-4 pb-1 pt-4 font-display text-lg font-semibold md:px-6">แผนแยกตามระดับชั้น</h2>
            <ul className="grid grid-cols-5 gap-y-2 px-4 pb-4 pt-2 md:grid-flow-col md:auto-cols-fr md:grid-cols-none md:px-6">
              {grades.map((g, i) => (
                <li key={g.name} className={`border-line px-1 py-2 text-center ${i === 0 ? "" : i % 5 === 0 ? "md:border-l" : "border-l"}`}>
                  <b className="block font-display text-[22px] font-semibold text-navy-700">{fmt(g.plan)}</b>
                  <span className="block text-[13px] text-muted">{g.name}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {rows.length > 0 && (
          <section className="mt-5 overflow-hidden rounded-2xl border border-line bg-white" aria-labelledby="table-h">
            <h2 id="table-h" className="px-4 pb-2 pt-4 font-display text-lg font-semibold md:px-6">ตารางสรุป</h2>
            <table className="w-full border-collapse tabular-nums">
              <thead>
                <tr className="text-sm text-muted">
                  <th scope="col" className="border-b border-line py-2.5 pl-4 pr-2 text-left font-semibold md:pl-6">กลุ่มสาระ</th>
                  <th scope="col" className="border-b border-line px-2 py-2.5 text-right font-semibold">แผน</th>
                  <th scope="col" className="border-b border-line px-2 py-2.5 text-right font-semibold">ร้อยละ</th>
                  <th scope="col" className="border-b border-line px-2 py-2.5 text-right font-semibold">บันทึก</th>
                  <th scope="col" className="border-b border-line py-2.5 pl-2 pr-4 text-right font-semibold md:pr-6">ร้อยละ</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name}>
                    <th scope="row" className="border-b border-line py-2.5 pl-4 pr-2 text-left font-normal md:pl-6">{r.name}</th>
                    <td className="border-b border-line px-2 py-2.5 text-right">{fmt(r.plan)}</td>
                    <td className="border-b border-line px-2 py-2.5 text-right">{formatPct(r.planPct)}</td>
                    <td className="border-b border-line px-2 py-2.5 text-right">{fmt(r.rec)}</td>
                    <td className="border-b border-line py-2.5 pl-2 pr-4 text-right md:pr-6">{formatPct(r.recPct)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold">
                  <th scope="row" className="py-2.5 pl-4 pr-2 text-left md:pl-6">รวม</th>
                  <td className="px-2 py-2.5 text-right">{fmt(stats.plan)}</td>
                  <td className="px-2 py-2.5 text-right">{stats.plan ? "100%" : "–"}</td>
                  <td className="px-2 py-2.5 text-right">{fmt(stats.rec)}</td>
                  <td className="py-2.5 pl-2 pr-4 text-right md:pr-6">{stats.rec ? "100%" : "–"}</td>
                </tr>
              </tfoot>
            </table>
          </section>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-4">
          <ShareBox />
          <p className="text-sm text-muted md:ml-auto md:max-w-md md:text-right">
            ร้อยละคิดจากจำนวนทั้งหมดของประเภทเดียวกันในช่วงที่เลือก นับเฉพาะงานที่ผู้อำนวยการอนุมัติแล้ว
            {updatedLabel(stats.updated_at) && <> · อัปเดตล่าสุด {updatedLabel(stats.updated_at)}</>}
          </p>
        </div>
      </div>
    </main>
  );
}
