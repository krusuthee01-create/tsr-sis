import Link from "next/link";
import { ChartBar } from "@phosphor-icons/react/dist/ssr";
import { supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { periodLabel, type LessonStats } from "@/lib/lesson-stats";
import { LibraryBrowser, type LessonItem } from "./library-browser";

// คลังแผนการจัดการเรียนรู้/บันทึกหลังสอน: บุคลากรทุกคนเปิดดูงานที่ผู้อำนวยการอนุมัติแล้วของเพื่อนครูได้
// (lesson_library ตรวจสิทธิ์บุคลากร · ไฟล์เปิดผ่าน /work/api/file ที่ RLS ของ work_files อนุญาตเฉพาะงานที่อนุมัติแล้ว)
export const metadata = { title: "คลังแผนและบันทึกหลังสอน" };

const int = (v: string | undefined) => (v && /^\d{1,4}$/.test(v) ? Number(v) : null);

export default async function LessonLibraryPage({ searchParams }: { searchParams: Promise<{ y?: string; t?: string }> }) {
  const sp = await searchParams;
  const t = int(sp.t);
  const term = t === 1 || t === 2 ? t : null;
  const sb = await supabaseServer();
  const { data: stats } = await sb.rpc("lesson_stats", { p_year: int(sp.y), p_term: term });
  const s = stats as LessonStats | null;
  const { data, error } = await sb.rpc("lesson_library", { p_year: s?.year ?? null, p_term: term });
  if (error) console.error("lesson_library", error.message);

  const year = s?.year ?? null;
  const terms = (s?.periods ?? []).filter((p) => p.year === year).map((p) => p.term).sort();
  const years = [...new Set((s?.periods ?? []).map((p) => p.year))];
  const href = (y: number, tt: number | null) => `/work/library?y=${y}${tt ? `&t=${tt}` : ""}`;
  const pill = (on: boolean) =>
    `inline-flex min-h-11 items-center rounded-xl px-3.5 font-semibold ${on ? "bg-navy-700 text-white" : "bg-white text-navy-700 hover:bg-navy-50"}`;

  return (
    <div>
      <PageHeader
        title="คลังแผนและบันทึกหลังสอน"
        subtitle={year ? `${periodLabel(year, term)} · งานที่ผู้อำนวยการอนุมัติแล้วของครูทุกคน` : "งานที่ผู้อำนวยการอนุมัติแล้วของครูทุกคน"}
        module="work"
        help="lesson-library"
        actions={
          <Link href="/lesson-stats" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white/20 px-3.5 font-semibold text-white hover:bg-white/30">
            <ChartBar size={20} /> แดชบอร์ดสาธารณะ
          </Link>
        }
      />
      {year && (
        <nav aria-label="เลือกช่วงเวลา" className="mb-4 flex flex-wrap gap-2">
          <Link href={href(year, null)} aria-current={term === null ? "page" : undefined} className={pill(term === null)}>ทั้งปี {year}</Link>
          {terms.map((tt) => <Link key={tt} href={href(year, tt)} aria-current={term === tt ? "page" : undefined} className={pill(term === tt)}>ภาคเรียน {tt}</Link>)}
          {years.filter((y) => y !== year).map((y) => <Link key={y} href={href(y, null)} className={pill(false)}>ปี {y}</Link>)}
        </nav>
      )}
      {error
        ? <p role="alert" className="rounded-xl bg-red-50 p-3 font-medium text-red-800">โหลดคลังไม่สำเร็จ: {error.message}</p>
        : <LibraryBrowser items={(data ?? []) as LessonItem[]} />}
    </div>
  );
}
