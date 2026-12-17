// ประเมินการปฏิบัติงานครูอัตราจ้าง: แบบประเมิน คะแนน ระดับผล ข้อเสนอการต่อสัญญา
// สูตรเดียวกับฐานข้อมูล (ct_total / ct_level ใน migration 0045) — แก้ที่หนึ่งต้องแก้อีกที่

export const CT_COLOR = "#0F766E";

export type CtItem = { key: string; title: string; weight: number };
export type CtDomain = { key: string; title: string; items: CtItem[] };
export type CtForm = { domains: CtDomain[] };

export const DEFAULT_FORM: CtForm = {
  domains: [
    { key: "d1", title: "ด้านการจัดการเรียนรู้", items: [
      { key: "d1_1", title: "แผนการจัดการเรียนรู้", weight: 8 },
      { key: "d1_2", title: "การจัดกิจกรรมการเรียนรู้", weight: 8 },
      { key: "d1_3", title: "สื่อและแหล่งเรียนรู้", weight: 8 },
      { key: "d1_4", title: "การวัดและประเมินผล", weight: 8 },
      { key: "d1_5", title: "การดูแลช่วยเหลือผู้เรียน", weight: 8 },
    ] },
    { key: "d2", title: "ด้านงานที่ได้รับมอบหมาย", items: [
      { key: "d2_1", title: "การปฏิบัติงานตามที่ได้รับมอบหมาย", weight: 10 },
      { key: "d2_2", title: "ความรับผิดชอบและการส่งงานตรงเวลา", weight: 10 },
      { key: "d2_3", title: "การทำงานร่วมกับผู้อื่น", weight: 10 },
    ] },
    { key: "d3", title: "ด้านคุณลักษณะและวินัย", items: [
      { key: "d3_1", title: "การรักษาวินัยและระเบียบ", weight: 6 },
      { key: "d3_2", title: "การมาปฏิบัติงานและการลา", weight: 6 },
      { key: "d3_3", title: "การแต่งกายและบุคลิกภาพ", weight: 6 },
      { key: "d3_4", title: "การพัฒนาตนเอง", weight: 6 },
      { key: "d3_5", title: "จรรยาบรรณวิชาชีพ", weight: 6 },
    ] },
  ],
};

export const LEVEL_SCALE = [
  { value: 5, label: "ดีมาก" }, { value: 4, label: "ดี" }, { value: 3, label: "พอใช้" },
  { value: 2, label: "ควรปรับปรุง" }, { value: 1, label: "ต้องปรับปรุงเร่งด่วน" },
] as const;

const KEY = /^[a-z0-9_]{1,40}$/;

/** ตรวจแบบประเมิน (กฎเดียวกับ ct_check_form) คืนรายการข้อผิดพลาดภาษาไทย ว่าง = ถูกต้อง */
export function formErrors(f: unknown): string[] {
  const errs: string[] = [];
  const form = f as CtForm | null;
  if (!form || !Array.isArray(form.domains) || form.domains.length === 0) return ["แบบประเมินต้องมีอย่างน้อย 1 ด้าน"];
  const seen = new Set<string>();
  let total = 0;
  for (const d of form.domains) {
    if (!KEY.test(d?.key ?? "") || !d.title?.trim()) errs.push("ชื่อหรือรหัสด้านไม่ถูกต้อง");
    if (seen.has(d?.key)) errs.push(`รหัสซ้ำ: ${d.key}`);
    seen.add(d?.key);
    if (!Array.isArray(d?.items) || d.items.length === 0) { errs.push(`ด้าน "${d?.title ?? ""}" ต้องมีอย่างน้อย 1 ข้อ`); continue; }
    for (const i of d.items) {
      if (!KEY.test(i?.key ?? "") || !i.title?.trim()) errs.push("ชื่อหรือรหัสข้อไม่ถูกต้อง");
      if (seen.has(i?.key)) errs.push(`รหัสซ้ำ: ${i.key}`);
      seen.add(i?.key);
      if (typeof i?.weight !== "number" || !(i.weight > 0) || i.weight > 100) errs.push(`น้ำหนักข้อ "${i?.title ?? ""}" ไม่ถูกต้อง`);
      else total += i.weight;
    }
  }
  if (Math.abs(total - 100) > 1e-9) errs.push(`น้ำหนักรวมต้องเท่ากับ 100 (ตอนนี้ ${Math.round(total * 100) / 100})`);
  return errs;
}

export const itemKeys = (f: CtForm): string[] => f.domains.flatMap((d) => d.items.map((i) => i.key));

const round2 = (n: number) => Math.round(n * 100) / 100;

/** คะแนนรวม 100 จากระดับรายข้อ · null ถ้ายังไม่ครบทุกข้อ */
export function totalOf(f: CtForm, levels: Record<string, number>): number | null {
  let sum = 0;
  for (const d of f.domains) for (const i of d.items) {
    const v = levels[i.key];
    if (typeof v !== "number") return null;
    sum += (v / 5) * i.weight;
  }
  return round2(sum);
}

/** คะแนนรายด้าน (เต็ม = ผลรวมน้ำหนักของด้าน) · ข้อที่ไม่มีระดับนับ 0 */
export function domainScores(f: CtForm, levels: Record<string, number>): { key: string; title: string; score: number; max: number }[] {
  return f.domains.map((d) => ({
    key: d.key, title: d.title,
    score: round2(d.items.reduce((s, i) => s + ((levels[i.key] ?? 0) / 5) * i.weight, 0)),
    max: d.items.reduce((s, i) => s + i.weight, 0),
  }));
}

export const LEVELS = [
  { min: 90, label: "ดีเยี่ยม" }, { min: 80, label: "ดีมาก" }, { min: 70, label: "ดี" }, { min: 60, label: "พอใช้" }, { min: 0, label: "ควรปรับปรุง" },
] as const;

export const levelOf = (score: number): string => LEVELS.find((l) => score >= l.min)?.label ?? "ควรปรับปรุง";

export const RECOMMENDATIONS = {
  renew: "ต่อสัญญาจ้าง",
  renew_develop: "ต่อสัญญาจ้างพร้อมพัฒนา",
  not_renew: "ไม่ต่อสัญญาจ้าง",
} as const;
export type Recommendation = keyof typeof RECOMMENDATIONS;
export const isRecommendation = (x: unknown): x is Recommendation => typeof x === "string" && x in RECOMMENDATIONS;

/** ข้อเสนอเริ่มต้นให้ ผอ. (ปรับได้): ≥70 ต่อสัญญา · 60–69.99 ต่อสัญญาพร้อมพัฒนา · <60 ไม่ต่อสัญญา */
export const suggestRecommendation = (avg: number): Recommendation => (avg >= 70 ? "renew" : avg >= 60 ? "renew_develop" : "not_renew");

export const ROUND_STATUS = { draft: "ร่าง (ครูยังไม่เห็น)", open: "เปิดประเมินตนเอง", closed: "ปิดรับการประเมินตนเอง" } as const;
export type RoundStatus = keyof typeof ROUND_STATUS;
export const isRoundStatus = (x: unknown): x is RoundStatus => typeof x === "string" && x in ROUND_STATUS;

export const SELF_STATUS = { draft: "ยังไม่ส่ง", submitted: "ส่งแล้ว", returned: "ส่งคืนให้แก้ไข" } as const;
export type SelfStatus = keyof typeof SELF_STATUS;

export type SelfData = { items?: Record<string, number>; notes?: Record<string, string>; summary?: string };

export type Evidence = {
  plans: { submitted: number; approved: number; returned: number };
  training_hours: number; plc_hours: number; achievements: number;
  supervision: { date: string; percent: number | null }[]; worklogs: number;
};
