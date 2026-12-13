// ระบบแจ้งผลการเลื่อนเงินเดือน: การคำนวณและป้ายที่ใช้ร่วมกันทุกหน้า (ไม่มีโค้ดฝั่งเซิร์ฟเวอร์)
// วิธีคำนวณ: เงินที่ได้เลื่อน = ฐานในการคำนวณ × ร้อยละ แล้วปัดขึ้นเป็นหลักสิบบาท
// ฐานในการคำนวณ = ฐานช่วงบน ถ้าเงินเดือนเดิมอยู่ในช่วงบน (≥ ขั้นต่ำช่วงบน) ไม่เช่นนั้นใช้ฐานช่วงล่าง
// เงินเดือนใหม่ไม่เกินขั้นสูงของอันดับ ส่วนที่เกินจ่ายเป็นค่าตอบแทนพิเศษ

export const RANKS = ["ครูผู้ช่วย", "คศ.1", "คศ.2", "คศ.3", "คศ.4", "คศ.5"] as const;
export type Rank = (typeof RANKS)[number];

export const RESULTS = ["ดีเด่น", "ดีมาก", "ดี", "พอใช้", "ต้องปรับปรุง"] as const;
export type SalaryResult = (typeof RESULTS)[number];
export const RESULT_TONE: Record<string, "green" | "blue" | "amber" | "gray" | "red"> = {
  "ดีเด่น": "green", "ดีมาก": "blue", "ดี": "amber", "พอใช้": "gray", "ต้องปรับปรุง": "red",
};

/** ร้อยละสูงสุดต่อรอบตามหลักเกณฑ์ (ใช้เตือน ไม่บังคับ) */
export const MAX_PERCENT = 6;

export type SalaryBase = {
  rank: string; seq: number;
  lower_min: number; lower_max: number; lower_base: number;
  upper_min: number; upper_max: number; upper_base: number;
  source?: string | null;
};

/** อันดับ คศ. จากวิทยฐานะ/ตำแหน่งในทะเบียนครู */
export function rankFor(position?: string | null, academicRank?: string | null): Rank | null {
  const p = (position ?? "").trim();
  const a = (academicRank ?? "").replace(/\s+/g, "");
  if (/อัตราจ้าง|พนักงานราชการ|พี่เลี้ยง|ธุรการ|ลูกจ้าง/.test(p)) return null;
  if (p.includes("ผู้ช่วย") && !a) return "ครูผู้ช่วย";
  if (a.includes("เชี่ยวชาญพิเศษ")) return "คศ.5";
  if (a.includes("เชี่ยวชาญ")) return "คศ.4";
  if (a.includes("ชำนาญการพิเศษ")) return "คศ.3";
  if (a.includes("ชำนาญการ")) return "คศ.2";
  const m = /คศ\.?\s*([1-5])/.exec(`${a} ${p}`);
  if (m) return `คศ.${m[1]}` as Rank;
  if (p.includes("ผู้ช่วย")) return "ครูผู้ช่วย";
  if (p.startsWith("ครู") || p.includes("ผู้อำนวยการ")) return "คศ.1";
  return null;
}

/** ข้าราชการครูที่ควรอยู่ในรอบโดยอัตโนมัติ (ไม่รวมผู้อำนวยการ อัตราจ้าง พนักงานราชการ เจ้าหน้าที่) */
export function isCivilTeacher(position?: string | null): boolean {
  const p = (position ?? "").trim();
  if (!p || /อัตราจ้าง|พนักงานราชการ|พี่เลี้ยง|ธุรการ|ลูกจ้าง/.test(p)) return false;
  if (p.startsWith("ผู้อำนวยการ")) return false;
  return p.startsWith("ครู") || p.startsWith("รองผู้อำนวยการ");
}

export function pickBase(b: SalaryBase, old: number): { base: number; band: "upper" | "lower" } {
  return old >= b.upper_min ? { base: b.upper_base, band: "upper" } : { base: b.lower_base, band: "lower" };
}

/** ร้อยละเป็นจำนวนเต็มหน่วย 0.01 เพื่อเลี่ยงทศนิยมลอยตัว */
function p100(pct: number): number {
  return Math.round(pct * 100);
}

/** ฐาน × ร้อยละ ก่อนปัดเศษ (ทศนิยม 2 ตำแหน่ง) */
export function rawIncrement(base: number, pct: number): number {
  return Math.round((base * p100(pct)) / 100) / 100;
}

/** ปัดขึ้นเป็นหลักสิบบาท */
export function increment(base: number, pct: number): number {
  return Math.max(0, Math.ceil((base * p100(pct)) / 100000 - 1e-9) * 10);
}

export type Calc = {
  base: number; band: "upper" | "lower"; raw: number; inc: number;
  newSalary: number; specialPay: number; max: number;
};

export function calculate(b: SalaryBase, old: number, pct: number): Calc {
  const { base, band } = pickBase(b, old);
  const inc = increment(base, pct);
  const max = b.upper_max;
  let newSalary = old + inc;
  let specialPay = 0;
  if (old >= max) { newSalary = old; specialPay = inc; }
  else if (newSalary > max) { specialPay = newSalary - max; newSalary = max; }
  return { base, band, raw: rawIncrement(base, pct), inc, newSalary, specialPay, max };
}

export type RowLike = { old_salary: number; percent: number; inc_amount: number; new_salary: number; special_pay?: number | null; result?: string | null; rank?: string | null };

/** คำเตือนของแต่ละแถว (ไม่บังคับ — ผู้จัดทำตัดสินใจเอง) */
export function warnings(r: RowLike, b?: SalaryBase | null): string[] {
  const w: string[] = [];
  if (r.percent > MAX_PERCENT) w.push(`ร้อยละเกิน ${MAX_PERCENT}`);
  if (r.result === "ต้องปรับปรุง" && r.percent > 0) w.push("ผลต้องปรับปรุงแต่ได้เลื่อน");
  if (Math.abs(r.new_salary + (r.special_pay ?? 0) - r.old_salary - r.inc_amount) > 0.001) w.push("ตัวเลขไม่สมดุล");
  if (b) {
    if (r.old_salary < b.lower_min || r.old_salary > b.upper_max) w.push(`เงินเดือนเดิมอยู่นอกช่วงของ ${b.rank}`);
    const c = calculate(b, r.old_salary, r.percent);
    if (c.inc !== r.inc_amount) w.push(`คำนวณได้ ${baht(c.inc)} แต่บันทึก ${baht(r.inc_amount)}`);
  } else if (r.rank !== undefined) {
    w.push("ยังไม่ระบุอันดับ");
  }
  return w;
}

/** วงเงินที่ใช้เลื่อน = ผลรวมเงินเดือนเดิม × ร้อยละวงเงิน (ปกติ 3) */
export function pool(rows: { old_salary: number; inc_amount: number }[], poolPercent: number) {
  const total = rows.reduce((s, r) => s + r.old_salary, 0);
  const limit = Math.floor((total * p100(poolPercent)) / 10000 * 100) / 100;
  const used = rows.reduce((s, r) => s + r.inc_amount, 0);
  return { total, limit, used, left: Math.round((limit - used) * 100) / 100, usedPct: total ? Math.round((used / total) * 10000) / 100 : 0 };
}

export function baht(n: number | null | undefined, digits = 0): string {
  if (n == null || !Number.isFinite(Number(n))) return "-";
  return Number(n).toLocaleString("th-TH", { minimumFractionDigits: digits, maximumFractionDigits: 2 });
}

export function pctText(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return "-";
  return `${Number(n).toFixed(2)}%`;
}

const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

/** วันที่มีผลของรอบ: รอบ 1 = 1 เม.ย. ของปีงบประมาณ · รอบ 2 = 1 ต.ค. ของปีปฏิทินเดียวกัน (ก่อนขึ้นปีงบประมาณใหม่) */
export function effectiveDate(fiscalYear: number, round: number): string {
  const y = fiscalYear - 543;
  return round === 1 ? `${y}-04-01` : `${y}-10-01`;
}

export function roundLabel(fiscalYear: number, round: number, short = false): string {
  const d = round === 1 ? "1 เมษายน" : "1 ตุลาคม";
  return short ? `${fiscalYear} ครั้งที่ ${round}` : `ปีงบประมาณ ${fiscalYear} ครั้งที่ ${round} (${d} ${fiscalYear})`;
}

export function thaiLongDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y + 543}`;
}

/** ระดับผลจากระบบเดิม */
export function normalizeResult(v: unknown): SalaryResult | null {
  const s = String(v ?? "").replace(/\s+/g, "");
  if (s === "ปรับปรุง") return "ต้องปรับปรุง";
  return (RESULTS as readonly string[]).includes(s) ? (s as SalaryResult) : null;
}

const PREFIXES = ["ว่าที่ร้อยตรีหญิง", "ว่าที่ร้อยตรี", "ว่าที่ ร.ต.", "นางสาว", "น.ส.", "นาง", "นาย", "ดร."];
/** คีย์เทียบชื่อสำหรับนำเข้า: ตัดคำนำหน้าและช่องว่าง */
export function nameKey(name: string): string {
  let s = String(name ?? "").trim();
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of PREFIXES) if (s.startsWith(p)) { s = s.slice(p.length).trim(); changed = true; }
  }
  return s.replace(/\s+/g, "");
}
