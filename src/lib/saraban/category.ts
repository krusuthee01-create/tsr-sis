// แนะนำกลุ่มงาน (หมวดแฟ้มจัดเก็บ) จากเรื่องของหนังสือ + หนังสือครั้งก่อนจากหน่วยงานเดียวกัน
// เป็นเพียงค่าแนะนำ ธุรการต้องยืนยันเองเสมอ
// ไฟล์นี้ต้อง import ได้จาก node --test ตรง ๆ จึงห้ามใช้ alias @/
import { CATEGORY_LABEL, type Category } from "./types.ts";

/** คำสำคัญของแต่ละกลุ่มงาน (ภาษาไทยไม่เว้นวรรค จึงจับด้วยการหาข้อความย่อย) */
export const CATEGORY_KEYWORDS: Record<Exclude<Category, "other">, readonly string[]> = {
  budget: [
    "งบประมาณ", "เบิกจ่าย", "การเงิน", "พัสดุ", "จัดซื้อ", "จัดจ้าง", "ค่าใช้จ่าย", "เงินอุดหนุน", "บัญชี", "ภาษี",
    "ครุภัณฑ์", "ระดมทรัพยากร", "รายได้สถานศึกษา", "อาหารกลางวัน", "อาหารเสริม", "ค่าตอบแทน", "ใบเสร็จ", "ตรวจสอบภายใน",
  ],
  personnel: [
    "บุคลากร", "ข้าราชการ", "ครูผู้ช่วย", "วิทยฐานะ", "เลื่อนเงินเดือน", "เงินเดือน", "การลา", "อัตรากำลัง", "บรรจุ",
    "แต่งตั้ง", "การย้าย", "โยกย้าย", "เครื่องราชอิสริยาภรณ์", "วินัย", "พนักงานราชการ", "ลูกจ้าง", "ว PA", "วPA",
    "ข้อตกลงในการพัฒนางาน", "ประเมินผลการปฏิบัติงาน", "พัฒนาครู", "ก.ค.ศ.", "อ.ก.ค.ศ.", "สวัสดิการ", "เกษียณอายุ",
  ],
  academic: [
    "หลักสูตร", "การเรียนการสอน", "การสอบ", "O-NET", "NT", "RT", "วัดผล", "ผลสัมฤทธิ์", "การอ่าน", "คณิตศาสตร์",
    "วิทยาศาสตร์", "ภาษาอังกฤษ", "ห้องสมุด", "นิเทศ", "แนะแนว", "ทุนการศึกษา", "กิจกรรมพัฒนาผู้เรียน", "ลูกเสือ",
    "ประกันคุณภาพ", "สื่อการเรียน", "แข่งขัน", "ทักษะ", "รับนักเรียน", "ปฐมวัย", "วิชาการ", "Active Learning",
  ],
  general: [
    "ประชาสัมพันธ์", "อาคาร", "สถานที่", "ความปลอดภัย", "ยาเสพติด", "กิจการนักเรียน", "ระบบดูแลช่วยเหลือ", "อนามัย",
    "สุขภาพ", "สาธารณภัย", "ภัยพิบัติ", "วันสำคัญ", "พิธี", "สารบรรณ", "ชุมชน", "เลือกตั้ง", "โรคติดต่อ", "ยานพาหนะ",
    "ไฟฟ้า", "จราจร", "คณะกรรมการสถานศึกษา", "ข้อมูลสารสนเทศ",
  ],
};

/** ลำดับเมื่อคะแนนเท่ากัน */
const PRIORITY: readonly Exclude<Category, "other">[] = ["budget", "personnel", "academic", "general"];

export type CategorySuggestion = { category: Category; reason: string };

/** คำสำคัญที่พบ แยกตามกลุ่มงาน (ไม่สนตัวพิมพ์เล็ก/ใหญ่ของภาษาอังกฤษ) */
export function matchKeywords(text: string): Partial<Record<Category, string[]>> {
  const t = text.toLowerCase();
  const out: Partial<Record<Category, string[]>> = {};
  for (const cat of PRIORITY) {
    const hits = CATEGORY_KEYWORDS[cat].filter((k) => {
      const key = k.toLowerCase();
      // ตัวย่อภาษาอังกฤษสั้น ๆ (NT, RT) ต้องไม่อยู่ติดตัวอักษรอังกฤษอื่น เช่น "PRINT"
      if (/^[a-z]{1,3}$/.test(key)) return new RegExp(`(^|[^a-z])${key}([^a-z]|$)`).test(t);
      return t.includes(key);
    });
    if (hits.length) out[cat] = hits;
  }
  return out;
}

/**
 * แนะนำกลุ่มงาน: คำสำคัญในเรื่องมาก่อน (นับจำนวนคำที่พบ) ถ้าไม่พบใช้กลุ่มงานของหนังสือครั้งก่อนจากหน่วยงานนี้
 * คืน null เมื่อไม่มีข้อมูลพอ (ให้ธุรการเลือกเอง)
 */
export function suggestCategory(subject: string, orgCategory?: Category | null): CategorySuggestion | null {
  const hits = matchKeywords(subject);
  let best: Exclude<Category, "other"> | null = null;
  for (const cat of PRIORITY) {
    const n = hits[cat]?.length ?? 0;
    if (n > 0 && (best === null || n > (hits[best]?.length ?? 0))) best = cat;
  }
  if (best) {
    const words = hits[best]!.slice(0, 3).map((w) => `"${w}"`).join(" / ");
    const fromOrg = orgCategory === best ? " และหนังสือครั้งก่อนจากหน่วยงานนี้อยู่หมวดนี้" : "";
    return { category: best, reason: `พบคำว่า ${words} ในเรื่อง${fromOrg}` };
  }
  if (orgCategory) {
    return { category: orgCategory, reason: `หนังสือครั้งก่อนจากหน่วยงานนี้อยู่หมวด${CATEGORY_LABEL[orgCategory]}` };
  }
  return null;
}
