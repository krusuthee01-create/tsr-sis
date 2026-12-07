import Link from "next/link";
import { notFound } from "next/navigation";
import { CaretLeft } from "@phosphor-icons/react/dist/ssr";
import { getProfile, getSettings, supabaseServer } from "@/lib/supabase/server";
import { PrintButton } from "@/components/export-button";
import { todayISO } from "@/lib/thai-date";
import { fiscalYearOf, fmtHours } from "@/lib/training";
import { canViewAllWork, fullName, type StaffName } from "../../../work/data";
import { dateRange, type TrainingRow } from "../../shared";
import { rangeLabel, rangeOf } from "../../range";

export const metadata = { title: "สรุปการพัฒนาตนเองรายบุคคล" };

/** สรุปการพัฒนาตนเองรายบุคคล (พิมพ์ A4 / บันทึก PDF) — ไม่นับรายงานที่ส่งคืนแก้ไข */
export default async function PersonSummary({ params, searchParams }: { params: Promise<{ staffId: string }>; searchParams: Promise<{ r?: string }> }) {
  const { staffId } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(staffId)) notFound();
  const profile = await getProfile();
  if (!profile || (profile.id !== staffId && !canViewAllWork(profile))) notFound();
  const range = rangeOf(sp.r, fiscalYearOf(todayISO()));
  const sb = await supabaseServer();
  let q = sb.from("work_submissions").select("id, status, title, media_type, start_date, end_date, hours, details").eq("kind", "training").eq("staff_id", staffId).in("status", ["approved", "pending"]);
  q = range.kind === "fy" ? q.eq("fiscal_year", range.fy) : range.kind === "term" ? q.eq("year", range.year).eq("term", range.term) : q;
  const [settings, { data: staff }, { data }] = await Promise.all([
    getSettings(),
    sb.from("staff").select("prefix, first_name, last_name, position, academic_rank, learning_area").eq("id", staffId).maybeSingle(),
    q.order("start_date").limit(2000),
  ]);
  if (!staff) notFound();
  const s = staff as StaffName & { position: string | null; academic_rank: string | null; learning_area: string | null };
  const rows = (data ?? []) as unknown as TrainingRow[];
  const total = rows.reduce((a, r) => a + Number(r.hours ?? 0), 0);
  const pending = rows.filter((r) => r.status === "pending");
  const school = settings?.school_name ?? "โรงเรียน";
  const cell = "border border-black p-1.5 align-top";

  return (
    <div className="mx-auto max-w-[210mm]">
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <Link href={`/training?t=${profile.id === staffId ? "mine" : "people"}&r=${range.key}`} className="inline-flex min-h-11 items-center gap-1 font-semibold text-navy-700"><CaretLeft size={20} /> กลับ</Link>
        <form className="flex items-center gap-2">
          <select name="r" defaultValue={range.key} className="field-input" aria-label="ช่วงเวลา">
            {[0, 1, 2, 3].map((i) => { const y = fiscalYearOf(todayISO()) - i; return <option key={y} value={`fy${y}`}>ปีงบประมาณ {y}</option>; })}
            {range.kind !== "fy" && <option value={range.key}>{rangeLabel(range)}</option>}
            <option value="all">ทั้งหมดทุกปี</option>
          </select>
          <button className="min-h-11 rounded-xl bg-navy-700 px-4 font-bold text-white">แสดง</button>
        </form>
        <PrintButton label="พิมพ์ / บันทึกเป็น PDF" />
      </div>
      <article className="bg-white p-[15mm] text-[14px] leading-relaxed text-black shadow print:p-0 print:shadow-none">
        <h1 className="text-center text-xl font-bold">สรุปการพัฒนาตนเอง (อบรม / ประชุม / ศึกษาดูงาน)</h1>
        <p className="text-center font-semibold">{school} · {rangeLabel(range)}</p>
        <div className="my-4 grid grid-cols-[auto_1fr] gap-x-3 sm:grid-cols-[auto_1fr_auto_1fr]">
          <b>ชื่อ-สกุล</b><span>{fullName(s)}</span>
          <b>ตำแหน่ง</b><span>{[s.position, s.academic_rank].filter(Boolean).join(" ") || "-"}</span>
          <b>กลุ่มสาระ/ฝ่าย</b><span>{s.learning_area ?? "-"}</span>
          <b>รวม</b><span>{rows.length} รายการ · {fmtHours(total)} ชั่วโมง</span>
        </div>
        {rows.length ? (
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="bg-slate-100 print:bg-slate-200">
                <th className={`${cell} w-8`}>ที่</th><th className={`${cell} w-32`}>วัน เดือน ปี</th><th className={cell}>หัวข้อการอบรม / กิจกรรม</th>
                <th className={`${cell} w-40`}>หน่วยงานที่จัด / สถานที่</th><th className={`${cell} w-14`}>ชม.</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id}>
                  <td className={`${cell} text-center`}>{i + 1}</td>
                  <td className={cell}>{dateRange(r.start_date, r.end_date)}</td>
                  <td className={cell}>{r.title}{r.media_type && <span className="text-slate-600"> ({r.media_type})</span>}{r.status === "pending" && <span className="text-slate-600"> *</span>}</td>
                  <td className={cell}>{[r.details?.organizer, r.details?.location].filter(Boolean).join(" / ") || "-"}</td>
                  <td className={`${cell} text-center`}>{fmtHours(r.hours)}</td>
                </tr>
              ))}
              <tr className="font-bold"><td className={`${cell} text-right`} colSpan={4}>รวม</td><td className={`${cell} text-center`}>{fmtHours(total)}</td></tr>
            </tbody>
          </table>
        ) : <p className="py-8 text-center text-slate-600">ยังไม่มีรายงานใน{rangeLabel(range)}</p>}
        {pending.length > 0 && <p className="mt-2 text-[13px]">* รอผู้อำนวยการตรวจ {pending.length} รายการ</p>}
        <div className="mt-10 grid grid-cols-2 gap-6 text-center">
          <div><div className="mb-1 border-b border-dotted border-black pt-8" /><p>({fullName(s)})</p><p>ผู้รายงาน</p></div>
          <div><div className="mb-1 border-b border-dotted border-black pt-8" /><p>({settings?.director_name || "................................................"})</p><p>ผู้อำนวยการ{school}</p></div>
        </div>
      </article>
    </div>
  );
}
