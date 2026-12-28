import { supabaseServer } from "@/lib/supabase/server";
import type { LessonStats } from "@/lib/lesson-stats";
import { PublicFooter, PublicHeader } from "../research/public-shell";
import { StatsView } from "./stats-view";

// หน้าสาธารณะ (ไม่ต้องเข้าสู่ระบบ): สารสนเทศแผนการจัดการเรียนรู้และบันทึกหลังสอน
// ข้อมูลจาก lesson_stats เป็นตัวเลขรวมของงานที่ผู้อำนวยการอนุมัติแล้วเท่านั้น (ไม่มีชื่อครู ชื่อแผน หรือไฟล์)
export const metadata = {
  title: "สารสนเทศแผนการจัดการเรียนรู้และบันทึกหลังสอน",
  description: "จำนวนแผนการจัดการเรียนรู้และบันทึกหลังสอนของโรงเรียนอนุบาลเทพสุนทรินทร์ แยกตามกลุ่มสาระและระดับชั้น",
};
export const dynamic = "force-dynamic";

const int = (v: string | string[] | undefined) => {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) ? n : null;
};

export default async function LessonStatsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const year = int(sp.y);
  const t = int(sp.t);
  const term = t === 1 || t === 2 ? t : null;
  const sb = await supabaseServer();
  const [{ data, error }, { data: auth }] = await Promise.all([
    sb.rpc("lesson_stats", { p_year: year, p_term: term }),
    sb.auth.getUser(),
  ]);
  if (error) console.error("lesson_stats", error.message);
  return (
    <div className="min-h-dvh bg-page">
      <PublicHeader title="สารสนเทศงานวิชาการ" home="/lesson-stats" signedIn={Boolean(auth.user)} submitHref="/work/library" submitLabel="คลังแผนการสอน" />
      <StatsView stats={(data ?? null) as LessonStats | null} failed={Boolean(error)} />
      <PublicFooter />
    </div>
  );
}
