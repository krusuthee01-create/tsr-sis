// นิเทศภายใน (ระยะที่ 4) — ค่าคงที่และการคำนวณที่ใช้ทั้งฝั่งเซิร์ฟเวอร์และเบราว์เซอร์

export const SUP_COLOR = "#7C2D12";

export const BOOKING_STATUS = {
  pending: { label: "รออนุมัติ", tone: "amber" },
  returned: { label: "ส่งกลับแก้ไข", tone: "red" },
  confirmed: { label: "อนุมัติแล้ว", tone: "blue" },
  completed: { label: "นิเทศแล้ว", tone: "green" },
  cancelled: { label: "ยกเลิก", tone: "gray" },
} as const;
export type BookingStatus = keyof typeof BOOKING_STATUS;
export const isBookingStatus = (s: unknown): s is BookingStatus => typeof s === "string" && s in BOOKING_STATUS;

export const DOC_STATUS = {
  none: { label: "ยังไม่ส่งแผน", tone: "gray" },
  pending: { label: "เอกสารรอตรวจ", tone: "amber" },
  passed: { label: "เอกสารผ่าน", tone: "green" },
  revision: { label: "เอกสารให้แก้ไข", tone: "red" },
} as const;
export const docStatusOf = (s: string | null | undefined) => DOC_STATUS[(s && s in DOC_STATUS ? s : "none") as keyof typeof DOC_STATUS];

export const FILE_KINDS = {
  plan: "แผนการจัดการเรียนรู้",
  media: "สื่อการสอน",
  other: "เอกสารเพิ่มเติม",
  photo: "ภาพกิจกรรม",
} as const;
export type SupFileKind = keyof typeof FILE_KINDS;
export const isSupFileKind = (k: unknown): k is SupFileKind => typeof k === "string" && k in FILE_KINDS;

export type FormItem = { topic: string; subs: string[] };
export type Question = { id: string; topic: string; sub: string };
export type Section = { topic: string; score: number; max: number; percent: number | null };
export type Thresholds = { excellent: number; very_good: number; good: number };

/** ข้อคำถามจากหัวข้อ/ข้อย่อย — id "หัวข้อ.ข้อ" ตรงกับ sup_form_questions() ในฐานข้อมูล */
export function formQuestions(items: FormItem[]): Question[] {
  return items.flatMap((it, i) => it.subs.map((sub, j) => ({ id: `${i + 1}.${j + 1}`, topic: it.topic, sub })));
}

export function ratingOf(percent: number, t: Thresholds = { excellent: 90, very_good: 80, good: 70 }): string {
  return percent >= t.excellent ? "ดีเยี่ยม" : percent >= t.very_good ? "ดีมาก" : percent >= t.good ? "ดี" : "พอใช้";
}

/** คะแนนรวม/รายด้านจากคะแนนรายข้อ (1–5) — ใช้แสดงผลทันทีขณะกรอก */
export function scoreSummary(questions: Question[], scores: Record<string, number>, t?: Thresholds) {
  const sections: Section[] = [];
  let raw = 0, answered = 0;
  for (const q of questions) {
    let s = sections.find((x) => x.topic === q.topic);
    if (!s) sections.push((s = { topic: q.topic, score: 0, max: 0, percent: null }));
    const v = scores[q.id];
    if (Number.isInteger(v) && v >= 1 && v <= 5) { s.score += v; s.max += 5; raw += v; answered++; }
  }
  for (const s of sections) s.percent = s.max ? Math.round((s.score * 10000) / s.max) / 100 : null;
  const max = answered * 5;
  const percent = max ? Math.round((raw * 10000) / max) / 100 : null;
  return { sections, raw, max, answered, total: questions.length, percent, rating: percent === null ? null : ratingOf(percent, t) };
}

export const RATING_TONE: Record<string, "green" | "blue" | "amber" | "red"> = { ดีเยี่ยม: "green", ดีมาก: "blue", ดี: "amber", พอใช้: "red" };

/** เวลาแบบ 08:30 จาก "08:30:00" */
export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");

/** ข้อความคาบ/เวลา */
export function periodText(period: number | null, start: string | null, end: string | null) {
  if (!start || !end) return period ? `คาบ ${period}` : "ไม่ระบุเวลา";
  return `${period ? `คาบ ${period} · ` : "นอกคาบ · "}${hhmm(start)}–${hhmm(end)} น.`;
}

/** ชื่อห้องจาก grade + room เช่น ป.6/1 */
export const roomLabel = (grade: string, room: number) => `${grade}/${room}`;

/** ขั้นถัดไปของรายการ (ข้อความสั้นสำหรับครู/ผู้นิเทศ) */
export function nextStep(b: { status: string; doc_status: string | null; obs_date: string; evaluation_status?: string | null; acknowledged?: boolean }, today: string, role: "owner" | "supervisor" | "viewer"): string | null {
  if (b.status === "pending") return role === "owner" ? "รอผู้ประสานงานอนุมัติและมอบหมายผู้นิเทศ" : "รออนุมัติ";
  if (b.status === "returned") return role === "owner" ? "แก้ไขการจองตามหมายเหตุแล้วบันทึกใหม่" : "ส่งกลับให้ครูแก้ไข";
  if (b.status === "cancelled") return null;
  if (b.status === "completed") return role === "owner" && !b.acknowledged ? "ประกาศผลแล้ว — กด \"รับทราบผล\"" : null;
  // confirmed
  if (role === "owner") {
    if (!b.doc_status) return "ส่งแผนการสอน (และสื่อ/คลิปถ้ามี) ให้ผู้นิเทศ";
    if (b.doc_status === "revision") return "แก้ไขเอกสารตามที่ผู้นิเทศแนะนำ";
    if (b.obs_date <= today) return "อัปโหลดภาพกิจกรรม 1–4 ภาพ";
    return "รอวันนิเทศ";
  }
  if (role === "supervisor") {
    if (b.doc_status === "pending") return "ตรวจเอกสารประกอบการนิเทศ";
    if (b.obs_date <= today) return b.evaluation_status === "draft" ? "บันทึกผลไว้แล้ว (ร่าง) — ประกาศผล" : "บันทึกผลการนิเทศ";
    return "รอวันนิเทศ";
  }
  return null;
}
