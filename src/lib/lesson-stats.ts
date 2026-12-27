// แดชบอร์ดสารสนเทศแผนการจัดการเรียนรู้/บันทึกหลังสอน — ฟังก์ชันล้วน (ใช้ทั้งหน้าเว็บและเทส)
// ข้อมูลมาจาก RPC lesson_stats (ตัวเลขรวมของงานที่อนุมัติแล้ว ไม่มีข้อมูลรายคน)

export type LessonCount = { name: string; plan: number; rec: number };
export type LessonStats = {
  year: number | null;
  term: number | null;
  plan: number;
  rec: number;
  teachers: number;
  areas: LessonCount[];
  grades: LessonCount[];
  periods: { year: number; term: number }[];
  updated_at: string | null;
};
export type ShareRow = LessonCount & { planPct: number; recPct: number };

export const UNKNOWN = "ไม่ระบุ";

/** ร้อยละ ปัดทศนิยม 1 ตำแหน่ง · ทั้งหมดเป็น 0 คืน 0 */
export function pct(n: number, total: number): number {
  if (!total) return 0;
  return Math.round((n / total) * 1000) / 10;
}

export function formatPct(n: number): string {
  return `${n.toFixed(1)}%`;
}

/** กลุ่มสาระ: จำนวนแผนมากไปน้อย (เท่ากันเรียงตามชื่อ) "ไม่ระบุ" อยู่ท้าย · ร้อยละคิดจากทั้งหมดของประเภทเดียวกัน */
export function shareRows(stats: LessonStats): ShareRow[] {
  return [...stats.areas]
    .sort((a, b) => Number(a.name === UNKNOWN) - Number(b.name === UNKNOWN) || b.plan - a.plan || b.rec - a.rec || a.name.localeCompare(b.name, "th"))
    .map((a) => ({ ...a, planPct: pct(a.plan, stats.plan), recPct: pct(a.rec, stats.rec) }));
}

function gradeOrder(name: string): number {
  const m = name.match(/^(อ|ป)\.(\d)$/);
  if (!m) return 100;
  return (m[1] === "อ" ? 0 : 10) + Number(m[2]);
}

/** ระดับชั้น: อ.1–อ.3 แล้ว ป.1–ป.6 ชื่ออื่นตามมา "ไม่ระบุ" อยู่ท้าย */
export function gradeRows(stats: LessonStats): LessonCount[] {
  return [...stats.grades].sort((a, b) => Number(a.name === UNKNOWN) - Number(b.name === UNKNOWN) || gradeOrder(a.name) - gradeOrder(b.name) || a.name.localeCompare(b.name, "th"));
}

export function periodLabel(year: number, term: number | null): string {
  return term ? `ภาคเรียนที่ ${term}/${year}` : `ทั้งปีการศึกษา ${year}`;
}
