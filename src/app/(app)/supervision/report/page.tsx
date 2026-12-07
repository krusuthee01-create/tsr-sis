import Link from "next/link";
import { redirect } from "next/navigation";
import { getProfile, getSettings, supabaseServer } from "@/lib/supabase/server";
import { ExportButton, PrintButton } from "@/components/export-button";
import { PageHeader } from "@/components/page-header";
import { formatThaiDate } from "@/lib/thai-date";
import { withBase } from "@/lib/base-path";
import type { Question, Section } from "@/lib/supervision";
import { fullName, termContext, type StaffName } from "../../work/data";
import { canViewAllSup, supervisionPool, type PoolTeacher } from "../data";

export const metadata = { title: "รายงานสรุปผลการนิเทศภายใน" };

type Row = {
  id: string; year: number; term: number; obs_date: string; room_label: string; subject_label: string; learning_area: string | null; staff_id: string;
  teacher: (StaffName & { learning_area: string | null }) | null; supervisor: StaffName | null;
  evaluation: {
    status: string; supervisor_name: string | null; questions: Question[]; scores: Record<string, number>; sections: Section[];
    raw_score: number | null; max_score: number | null; percent: number | null; rating: string | null;
    strengths: string | null; improvements: string | null; suggestions: string | null; legacy_format: boolean;
  } | null;
};

const RATINGS = ["ดีเยี่ยม", "ดีมาก", "ดี", "พอใช้"];
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null);

/** รายงานสรุปผลการนิเทศรายภาคเรียน/รายปี (A4) + ส่งออก Excel — ผู้บริหาร/วิชาการ/ผู้ดูแลระบบ */
export default async function SupervisionReport({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  if (!canViewAllSup(profile)) redirect("/supervision");
  const wholeYear = /^\d{4}$/.test(sp.p ?? "");
  const [sb, settings, terms] = await Promise.all([supabaseServer(), getSettings(), termContext(wholeYear ? undefined : sp.p)]);
  const year = wholeYear ? Number(sp.p) : terms.selected.year;
  const term = wholeYear ? null : terms.selected.term;
  const scope = term ? `ภาคเรียนที่ ${term} ปีการศึกษา ${year}` : `ปีการศึกษา ${year} (ภาคเรียนที่ 1–2)`;

  let q = sb.from("supervision_bookings").select("id, year, term, obs_date, room_label, subject_label, learning_area, staff_id, " +
    "teacher:staff!supervision_bookings_staff_id_fkey(prefix, first_name, last_name, learning_area), " +
    "supervisor:staff!supervision_bookings_supervisor_id_fkey(prefix, first_name, last_name), " +
    "evaluation:supervision_evaluations(status, supervisor_name, questions, scores, sections, raw_score, max_score, percent, rating, strengths, improvements, suggestions, legacy_format)")
    .eq("year", year).eq("status", "completed");
  if (term) q = q.eq("term", term);
  const { data } = await q.order("obs_date").limit(3000);
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.evaluation?.status === "published")
    .sort((a, b) => (a.teacher?.first_name ?? "").localeCompare(b.teacher?.first_name ?? "", "th") || a.obs_date.localeCompare(b.obs_date));

  // ครูที่ควรได้รับการนิเทศ (รวมทั้งปี = รวมรายชื่อทั้ง 2 ภาค)
  const pools = await Promise.all((term ? [term] : [1, 2]).map((t) => supervisionPool(sb, year, t)));
  const poolMap = new Map<string, PoolTeacher>();
  for (const p of pools.flat()) if (!poolMap.has(p.name)) poolMap.set(p.name, p);
  const pool = [...poolMap.values()].sort((a, b) => a.first.localeCompare(b.first, "th"));
  const doneIds = new Set(rows.map((r) => r.staff_id));
  const supervised = pool.length ? pool.filter((t) => t.ids.some((id) => doneIds.has(id))).length : doneIds.size;
  const notYet = pool.filter((t) => !t.ids.some((id) => doneIds.has(id)));

  const pcts = rows.map((r) => Number(r.evaluation!.percent)).filter((n) => Number.isFinite(n));
  const byRating = RATINGS.map((k) => ({ k, n: rows.filter((r) => r.evaluation!.rating === k).length }));
  const other = rows.length - byRating.reduce((s, x) => s + x.n, 0);

  // รายด้าน (เฉพาะผลแบบใหม่ — ผลรูปแบบเก่าใช้ชุดคำถามต่างกัน)
  const secAcc = new Map<string, { s: number; m: number; n: number }>();
  for (const r of rows) {
    if (r.evaluation!.legacy_format) continue;
    for (const s of r.evaluation!.sections ?? []) {
      const a = secAcc.get(s.topic) ?? { s: 0, m: 0, n: 0 };
      a.s += Number(s.score) || 0; a.m += Number(s.max) || 0; a.n++;
      secAcc.set(s.topic, a);
    }
  }
  const sections = [...secAcc].map(([topic, a]) => ({ topic, n: a.n, percent: a.m ? Math.round((a.s * 10000) / a.m) / 100 : null }));

  // รายกลุ่มสาระ
  const areaOf = (r: Row) => r.learning_area || r.teacher?.learning_area || "ไม่ระบุ";
  const areas = [...new Set(rows.map(areaOf))].sort((a, b) => a.localeCompare(b, "th"))
    .map((a) => { const list = rows.filter((r) => areaOf(r) === a); return { a, n: list.length, teachers: new Set(list.map((r) => r.staff_id)).size, avg: avg(list.map((r) => Number(r.evaluation!.percent)).filter(Number.isFinite)) }; });

  const supName = (r: Row) => r.evaluation!.supervisor_name || fullName(r.supervisor) || "";
  const school = settings?.school_name ?? "โรงเรียน";
  const cell = "border border-slate-400 px-2 py-1";

  // Excel
  const topicCols = [...new Set(rows.filter((r) => !r.evaluation!.legacy_format).flatMap((r) => r.evaluation!.sections.map((s) => s.topic)))];
  const sheets = [
    { name: "สรุปรายบุคคล", widths: [5, 28, 22, 26, 8, 14, 26, 8, 8, 8, 10, 40, 40, 40, 12],
      rows: [["ที่", "ชื่อ-สกุล", "กลุ่มสาระ", "รายวิชา", "ชั้น", "วันที่นิเทศ", "ผู้นิเทศ", "คะแนน", "เต็ม", "ร้อยละ", "ระดับ", "จุดเด่น", "จุดที่ควรพัฒนา", "ข้อเสนอแนะ", "แบบประเมิน"],
        ...rows.map((r, i) => { const e = r.evaluation!; return [i + 1, fullName(r.teacher), areaOf(r), r.subject_label, r.room_label, formatThaiDate(r.obs_date), supName(r),
          e.raw_score, e.max_score, e.percent === null ? null : Number(e.percent), e.rating, e.strengths, e.improvements, e.suggestions, e.legacy_format ? "รูปแบบเดิม" : "ปัจจุบัน"]; })] },
    { name: "รายด้าน (ร้อยละ)", widths: [28, 14, ...topicCols.map(() => 18)],
      rows: [["ชื่อ-สกุล", "วันที่นิเทศ", ...topicCols],
        ...rows.filter((r) => !r.evaluation!.legacy_format).map((r) => [fullName(r.teacher), formatThaiDate(r.obs_date),
          ...topicCols.map((t) => { const s = r.evaluation!.sections.find((x) => x.topic === t); return s?.percent ?? null; })])] },
    { name: "รายข้อ", widths: [28, 14, 30, 6, 60, 8],
      rows: [["ชื่อ-สกุล", "วันที่นิเทศ", "ด้าน", "ข้อ", "รายการประเมิน", "คะแนน"],
        ...rows.flatMap((r) => r.evaluation!.questions.map((qq) => [fullName(r.teacher), formatThaiDate(r.obs_date), qq.topic, qq.id, qq.sub, r.evaluation!.scores[qq.id] ?? null]))] },
    { name: "ยังไม่ได้นิเทศ", widths: [5, 30, 26], rows: [["ที่", "ชื่อ-สกุล", "กลุ่มสาระ"], ...notYet.map((t, i) => [i + 1, t.name, t.area ?? ""])] },
  ];

  return (
    <div className="mx-auto flex max-w-[210mm] flex-col gap-3">
      <div className="no-print flex flex-col gap-3">
        <PageHeader title="รายงานผลการนิเทศ" module="supervision" back="/supervision?t=overview" help="supervision"
          subtitle="สรุปรายภาคเรียนหรือทั้งปี · พิมพ์ A4 / บันทึก PDF · ส่งออก Excel (รายบุคคล รายด้าน รายข้อ)" />
        <div className="flex flex-wrap items-center gap-2">
          <form className="flex flex-wrap items-center gap-2" action={withBase("/supervision/report")}>
            <label htmlFor="rep-term" className="text-sm font-semibold">ช่วง</label>
            <select id="rep-term" name="p" defaultValue={wholeYear ? String(year) : terms.selected.key} className="field-input w-auto">
              {[...new Set(terms.options.map((o) => o.year))].map((y) => <option key={`y${y}`} value={String(y)}>ปีการศึกษา {y} (ทั้งปี)</option>)}
              {terms.options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
            <button type="submit" className="min-h-[2.875rem] rounded-xl border-[1.5px] border-slate-300 bg-white px-4 font-semibold">แสดง</button>
          </form>
          <div className="ml-auto flex flex-wrap gap-2">
            <ExportButton filename={`สรุปผลการนิเทศ-${term ? `${term}-${year}` : year}`} sheets={sheets} />
            <PrintButton label="พิมพ์ / PDF" />
          </div>
        </div>
      </div>

      <article className="bg-white p-4 text-[14px] sm:p-[15mm] leading-snug text-black shadow print:p-0 print:shadow-none">
        <header className="mb-4 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withBase("/icons/logo.png")} alt="" className="mx-auto mb-1 size-16" />
          <h1 className="text-lg font-bold">รายงานสรุปผลการนิเทศการจัดการเรียนรู้ในชั้นเรียน</h1>
          <p>{school} · {scope}</p>
        </header>

        <h2 className="mb-1 font-bold">1. ภาพรวม</h2>
        <table className="mb-4 w-full border-collapse">
          <tbody>
            <tr><th className={`${cell} w-1/2 text-left font-semibold`}>ครูที่ได้รับการนิเทศ</th><td className={cell}>{supervised}{pool.length ? ` จาก ${pool.length} คน (ร้อยละ ${Math.round((supervised * 10000) / pool.length) / 100})` : " คน"}</td></tr>
            <tr><th className={`${cell} text-left font-semibold`}>จำนวนครั้งที่นิเทศ (ประกาศผลแล้ว)</th><td className={cell}>{rows.length} ครั้ง</td></tr>
            <tr><th className={`${cell} text-left font-semibold`}>คะแนนเฉลี่ย</th><td className={cell}>{avg(pcts) !== null ? `ร้อยละ ${avg(pcts)}` : "-"}{pcts.length ? ` (ต่ำสุด ${Math.min(...pcts)} · สูงสุด ${Math.max(...pcts)})` : ""}</td></tr>
            <tr><th className={`${cell} text-left font-semibold`}>ระดับคุณภาพ</th>
              <td className={cell}>{byRating.map((x) => `${x.k} ${x.n}`).join(" · ")}{other ? ` · อื่นๆ ${other}` : ""}</td></tr>
          </tbody>
        </table>

        {sections.length > 0 && (
          <>
            <h2 className="mb-1 font-bold">2. ผลการนิเทศรายด้าน (เฉลี่ย)</h2>
            <table className="mb-4 w-full border-collapse">
              <thead><tr className="bg-slate-100 print:bg-transparent"><th className={`${cell} text-left`}>ด้าน</th><th className={`${cell} w-20 text-center`}>จำนวน</th><th className={`${cell} w-24 text-center`}>ร้อยละ</th></tr></thead>
              <tbody>
                {sections.map((s) => <tr key={s.topic}><td className={cell}>{s.topic}</td><td className={`${cell} text-center`}>{s.n}</td><td className={`${cell} text-center font-semibold`}>{s.percent ?? "-"}</td></tr>)}
              </tbody>
            </table>
            {rows.some((r) => r.evaluation!.legacy_format) && <p className="-mt-3 mb-4 text-[12px]">* ไม่รวมผลจากแบบประเมินรูปแบบเดิม {rows.filter((r) => r.evaluation!.legacy_format).length} ครั้ง (ชุดคำถามต่างกัน)</p>}
          </>
        )}

        {areas.length > 0 && (
          <>
            <h2 className="mb-1 font-bold">{sections.length ? 3 : 2}. ผลการนิเทศรายกลุ่มสาระการเรียนรู้</h2>
            <table className="mb-4 w-full border-collapse">
              <thead><tr className="bg-slate-100 print:bg-transparent"><th className={`${cell} text-left`}>กลุ่มสาระ</th><th className={`${cell} w-20 text-center`}>ครู (คน)</th><th className={`${cell} w-20 text-center`}>ครั้ง</th><th className={`${cell} w-24 text-center`}>ร้อยละเฉลี่ย</th></tr></thead>
              <tbody>
                {areas.map((a) => <tr key={a.a}><td className={cell}>{a.a}</td><td className={`${cell} text-center`}>{a.teachers}</td><td className={`${cell} text-center`}>{a.n}</td><td className={`${cell} text-center font-semibold`}>{a.avg ?? "-"}</td></tr>)}
              </tbody>
            </table>
          </>
        )}

        <h2 className="mb-1 font-bold">{2 + Number(sections.length > 0) + Number(areas.length > 0)}. รายละเอียดรายบุคคล</h2>
        {rows.length ? (
          <div className="mb-4 overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[34rem] border-collapse text-[13px] print:min-w-0">
            <thead>
              <tr className="bg-slate-100 print:bg-transparent">
                <th className={`${cell} w-8`}>ที่</th><th className={`${cell} text-left`}>ชื่อ-สกุล</th><th className={`${cell} text-left`}>รายวิชา / ชั้น</th>
                <th className={`${cell} w-24`}>วันที่</th><th className={`${cell} text-left`}>ผู้นิเทศ</th><th className={`${cell} w-14`}>ร้อยละ</th><th className={`${cell} w-16`}>ระดับ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className="break-inside-avoid">
                  <td className={`${cell} text-center`}>{i + 1}</td>
                  <td className={cell}><Link href={`/supervision/${r.id}/print`} className="hover:underline print:no-underline">{fullName(r.teacher)}</Link></td>
                  <td className={cell}>{r.subject_label} {r.room_label !== "ไม่ระบุ" ? r.room_label : ""}</td>
                  <td className={`${cell} whitespace-nowrap text-center`}>{formatThaiDate(r.obs_date)}</td>
                  <td className={cell}>{supName(r)}</td>
                  <td className={`${cell} text-center`}>{r.evaluation!.percent ?? "-"}</td>
                  <td className={`${cell} text-center`}>{r.evaluation!.rating ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        ) : <p className="mb-4">ยังไม่มีผลการนิเทศที่ประกาศใน{scope}</p>}

        {notYet.length > 0 && (
          <div className="mb-4 break-inside-avoid">
            <h2 className="mb-1 font-bold">ครูที่ยังไม่ได้รับการนิเทศ ({notYet.length} คน)</h2>
            <p>{notYet.map((t) => t.name).join(", ")}</p>
          </div>
        )}

        <div className="mt-10 grid grid-cols-2 gap-8 text-center break-inside-avoid">
          {[["", "ผู้รายงาน (ฝ่ายวิชาการ)"], [settings?.director_name ?? "", `ผู้อำนวยการ${school}`]].map(([n, r], i) => (
            <div key={i}>
              <div className="mb-1 border-b border-dotted border-black pt-10" />
              <p>({n || "................................................"})</p>
              <p className="text-[13px]">{r}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-right text-[11px] text-slate-500">พิมพ์จาก TSR-SIS ณ {formatThaiDate(new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10), "long")}</p>
      </article>
    </div>
  );
}
