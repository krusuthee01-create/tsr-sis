// ระบบผลงาน: ป้าย สี และฟังก์ชันที่ใช้ร่วมกันทุกหน้า (ไม่มีโค้ดฝั่งเซิร์ฟเวอร์)

export const CATEGORIES: Record<string, { label: string; short: string; result: boolean }> = {
  competition: { label: "รางวัล / การแข่งขัน", short: "การแข่งขัน", result: true },
  honor: { label: "เกียรติบัตร / โล่เกียรติยศ", short: "เกียรติบัตร", result: false },
  innovation: { label: "นวัตกรรม / ผลงานสร้างสรรค์", short: "นวัตกรรม", result: true },
  best_practice: { label: "วิธีปฏิบัติที่เป็นเลิศ (Best Practice)", short: "Best Practice", result: true },
  publication: { label: "ผลงานตีพิมพ์ / บทความ", short: "ตีพิมพ์", result: false },
  speaker: { label: "วิทยากร / กรรมการ / ผู้ทรงคุณวุฒิ", short: "วิทยากร/กรรมการ", result: false },
  scholarship: { label: "ทุนการศึกษา", short: "ทุนการศึกษา", result: false },
  school_award: { label: "รางวัลสถานศึกษา", short: "รางวัลโรงเรียน", result: true },
  quality: { label: "ผลการประเมินคุณภาพสถานศึกษา", short: "ประเมินคุณภาพ", result: false },
  other: { label: "อื่น ๆ", short: "อื่น ๆ", result: true },
};
/** ประเภทที่เป็นผลงานของโรงเรียนโดยตรง (ติ๊ก "ผลงานโรงเรียน" ให้อัตโนมัติ) */
export const SCHOOL_CATEGORIES = new Set(["school_award", "quality"]);

export const LEVELS: Record<string, { label: string; rank: number }> = {
  school: { label: "โรงเรียน", rank: 1 },
  network: { label: "กลุ่มเครือข่าย / อำเภอ", rank: 2 },
  area: { label: "เขตพื้นที่การศึกษา", rank: 3 },
  province: { label: "จังหวัด", rank: 4 },
  region: { label: "ภาค", rank: 5 },
  national: { label: "ชาติ", rank: 6 },
  international: { label: "นานาชาติ", rank: 7 },
};

export const RESULTS: Record<string, string> = {
  winner: "ชนะเลิศ",
  runner_up_1: "รองชนะเลิศอันดับ 1",
  runner_up_2: "รองชนะเลิศอันดับ 2",
  gold: "เหรียญทอง",
  silver: "เหรียญเงิน",
  bronze: "เหรียญทองแดง",
  honorable: "ชมเชย",
  participant: "เข้าร่วม",
  other: "อื่น ๆ (ระบุ)",
};

export const PERSON_ROLES: Record<string, string> = {
  awardee: "ผู้ได้รับรางวัล",
  coach: "ครูผู้ฝึกสอน",
  supervisor: "ผู้ควบคุม / ผู้สนับสนุน",
  other: "อื่น ๆ",
};

export const STATUS: Record<string, { label: string; tone: "amber" | "green" | "red" }> = {
  submitted: { label: "รอตรวจสอบ", tone: "amber" },
  verified: { label: "ยืนยันแล้ว", tone: "green" },
  rejected: { label: "ส่งคืนแก้ไข", tone: "red" },
};

/** มาตรฐานการศึกษาขั้นพื้นฐาน (ใช้ติดป้ายหลักฐาน SAR) */
export const SAR_STANDARDS: Record<string, string> = {
  "1": "มาตรฐานที่ 1 คุณภาพของผู้เรียน",
  "1.1": "1.1 ผลสัมฤทธิ์ทางวิชาการของผู้เรียน",
  "1.2": "1.2 คุณลักษณะที่พึงประสงค์ของผู้เรียน",
  "2": "มาตรฐานที่ 2 กระบวนการบริหารและการจัดการ",
  "3": "มาตรฐานที่ 3 กระบวนการจัดการเรียนการสอนที่เน้นผู้เรียนเป็นสำคัญ",
};

/** ลำดับแสดงผล (คีย์ที่เป็นตัวเลขใน object ถูกเรียงก่อนเสมอ จึงต้องกำหนดลำดับเอง) */
export const SAR_ORDER = ["1", "1.1", "1.2", "2", "3"] as const;

export type PersonKind = "student" | "staff" | "external";
export type AchPerson = {
  kind: PersonKind; student_id: string | null; staff_id: string | null;
  name: string; class_label: string | null; role: string;
};

/** ข้อความผลที่ได้ เช่น "เหรียญทอง" หรือข้อความที่ระบุเอง */
export function resultText(result: string | null | undefined, note: string | null | undefined): string {
  if (!result) return note?.trim() || "";
  if (result === "other") return note?.trim() || "อื่น ๆ";
  return RESULTS[result] ?? "";
}

/** หัวเรื่องย่อ: "เหรียญทอง · ระดับจังหวัด" */
export function headline(a: { result: string | null; result_note: string | null; level: string | null }): string {
  return [resultText(a.result, a.result_note), a.level ? `ระดับ${LEVELS[a.level]?.label ?? ""}` : ""].filter(Boolean).join(" · ");
}

/** ลำดับความสำคัญสำหรับเรียงผลงาน: ระดับสูงก่อน แล้วผลดีก่อน */
const RESULT_RANK: Record<string, number> = { winner: 9, gold: 8, runner_up_1: 7, silver: 6, runner_up_2: 5, bronze: 4, honorable: 3, other: 2, participant: 1 };
export function weight(a: { level: string | null; result: string | null }): number {
  return (LEVELS[a.level ?? ""]?.rank ?? 0) * 10 + (RESULT_RANK[a.result ?? ""] ?? 0);
}

/**
 * ชื่อสำหรับเผยแพร่สาธารณะ (PDPA): นักเรียนแสดงชื่อจริงกับชั้นเรียนเท่านั้น
 * "ด.ช.สมมติ ทดสอบ" ชั้น ป.6/1 → "สมมติ (ป.6/1)" · ครู/บุคคลภายนอกแสดงชื่อเต็ม
 */
export function publicName(p: Pick<AchPerson, "kind" | "name" | "class_label">): string {
  if (p.kind !== "student") return p.name;
  const noPrefix = p.name.replace(/^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นาย|นางสาว|นาง|น\.ส\.)\s*/, "");
  const first = noPrefix.split(/\s+/)[0] ?? noPrefix;
  return p.class_label ? `${first} (${p.class_label})` : first;
}

/** ตรวจข้อมูลฟอร์มฝั่งหน้าจอ (ฝั่งเซิร์ฟเวอร์ตรวจซ้ำ) · คืนข้อความผิดพลาดแรก */
export function validate(f: { category: string; title: string; award_date: string; result?: string | null; result_note?: string | null; people: AchPerson[]; for_school: boolean }): string | null {
  if (!CATEGORIES[f.category]) return "กรุณาเลือกประเภทผลงาน";
  if (!f.title.trim()) return "กรุณาใส่ชื่อผลงาน / รางวัล";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.award_date)) return "กรุณาเลือกวันที่ได้รับ";
  if (f.result === "other" && !f.result_note?.trim()) return "กรุณาระบุผลที่ได้";
  if (!f.people.length && !f.for_school) return "กรุณาเพิ่มผู้ได้รับผลงานอย่างน้อย 1 คน หรือเลือก “ผลงานของโรงเรียน”";
  if (f.people.length > 100) return "ผู้เกี่ยวข้องได้ไม่เกิน 100 คน";
  return null;
}
