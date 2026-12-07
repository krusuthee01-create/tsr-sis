// ช่วงเวลาของหน้าพัฒนาตนเอง: ปีงบประมาณ (ค่าเริ่มต้น) · ภาคเรียน · ทั้งหมด — ?r=fy2569 / t2569-2 / all
export type TrainingRange =
  | { kind: "fy"; key: string; fy: number }
  | { kind: "term"; key: string; year: number; term: number }
  | { kind: "all"; key: "all" };

/** ไม่ระบุ ?r: ปีงบประมาณปัจจุบัน หรือทั้งหมด (fallbackAll — รายงานของฉัน) */
export function rangeOf(r: string | undefined, currentFy: number, fallbackAll = false): TrainingRange {
  const fy = r?.match(/^fy(\d{4})$/);
  if (fy) return { kind: "fy", key: r!, fy: Number(fy[1]) };
  const t = r?.match(/^t(\d{4})-([12])$/);
  if (t) return { kind: "term", key: r!, year: Number(t[1]), term: Number(t[2]) };
  if (r === "all" || (!r && fallbackAll)) return { kind: "all", key: "all" };
  return { kind: "fy", key: `fy${currentFy}`, fy: currentFy };
}

export const rangeLabel = (r: TrainingRange) =>
  r.kind === "fy" ? `ปีงบประมาณ ${r.fy}` : r.kind === "term" ? `ภาคเรียนที่ ${r.term}/${r.year}` : "ทุกปี";

/** ภาคเรียนให้เลือก (ใหม่ → เก่า) ครอบคลุมปีงบประมาณที่มีข้อมูล */
export function termOptions(years: number[]): { key: string; label: string }[] {
  if (!years.length) return [];
  const out: { key: string; label: string }[] = [];
  for (let y = Math.max(...years); y >= Math.min(...years) - 1; y--) for (const t of [2, 1]) out.push({ key: `t${y}-${t}`, label: `ภาคเรียนที่ ${t}/${y}` });
  return out;
}
