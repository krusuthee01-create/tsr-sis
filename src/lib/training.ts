// รายงานการพัฒนาตนเอง (ระยะที่ 3 จาก GAS) — ค่าคงที่และฟังก์ชันล้วน (ใช้ได้ทั้งเซิร์ฟเวอร์และเบราว์เซอร์ ทดสอบด้วย node ได้)
// รวม 2 ระบบเดิม: A "ระบบรายงานการอบรมออนไลน์" (ชีต Records) และ B "e-Training" (ชีต Trainings)
import { legacyDate, nameKey, normalizeArea, type LegacyRow } from "./work.ts";

/** ประเภทกิจกรรม (ชุดเดียวกับทั้ง 2 ระบบเดิม) */
export const TRAINING_TYPES = ["อบรม", "ประชุม", "ศึกษาดูงาน", "นวัตกรรม", "PLC", "อื่นๆ"] as const;
/** รูปแบบการเข้าร่วม */
export const TRAINING_FORMATS = ["ออนไซต์", "ออนไลน์", "ผสมผสาน"] as const;
/** สีประจำประเภทกิจกรรม (กราฟสัดส่วน) */
export const TYPE_COLORS: Record<string, string> = {
  อบรม: "#2563EB", ประชุม: "#059669", ศึกษาดูงาน: "#D97706", นวัตกรรม: "#7C3AED", PLC: "#DB2777", อื่นๆ: "#64748B",
};

export type TrainingDetails = {
  doc_no?: string; organizer?: string; format?: string; location?: string; takeaways?: string; benefits?: string; evidence_url?: string;
};

/** ปีงบประมาณ (พ.ศ.) ของวันที่ ISO: ต.ค.–ธ.ค. นับเป็นปีงบถัดไป เช่น 2025-10-01 → 2569 (ตรงกับคอลัมน์ fiscal_year ในฐานข้อมูล) */
export function fiscalYearOf(iso: string): number {
  const y = Number(iso.slice(0, 4)) + 543, m = Number(iso.slice(5, 7));
  return m >= 10 ? y + 1 : y;
}

/** ช่วงวันที่ของปีงบประมาณ (ค.ศ.) เช่น 2569 → 2025-10-01 ถึง 2026-09-30 */
export function fiscalRange(fy: number): { from: string; to: string } {
  const y = fy - 543;
  return { from: `${y - 1}-10-01`, to: `${y}-09-30` };
}

/** ชั่วโมงแสดงผล: 8 → "8" · 60.5 → "60.5" */
export const fmtHours = (h: number | string | null | undefined) => {
  const n = Number(h ?? 0);
  return Number.isInteger(n) ? n.toLocaleString("th-TH") : n.toLocaleString("th-TH", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
};

/** ความคล้ายของข้อความ 0–1 (Dice coefficient ของตัวอักษรคู่ ไม่สนช่องว่าง/เครื่องหมาย) */
export function similarity(a: string, b: string): number {
  const norm = (s: string) => s.toLowerCase().replace(/[\s"'“”().,:;\-–/]+/g, "");
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const grams = (s: string) => { const m = new Map<string, number>(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1); } return m; };
  const gx = grams(x), gy = grams(y);
  let hit = 0;
  for (const [g, n] of gx) hit += Math.min(n, gy.get(g) ?? 0);
  const total = Math.max(1, x.length - 1 + y.length - 1);
  return (2 * hit) / total;
}

/** แถวจากระบบเดิมที่แปลงแล้ว (ยังไม่ผูกครู) */
export type LegacyTraining = {
  source: "A" | "B"; legacy_id: string; owner: string; title: string; media_type: string | null; learning_area: string | null;
  start_date: string; end_date: string; hours: number; status: "approved" | "pending" | "returned"; details: TrainingDetails;
  submitted_at: string; files: { url: string; name: string }[];
};
/** ข้อมูลที่ส่งเข้า training_import */
export type TrainingImportItem = Omit<LegacyTraining, "source" | "owner"> & { staff_id: string };

const str = (v: unknown) => (v == null ? "" : String(v).trim());
const clean = (v: unknown) => { const t = str(v); return t && t !== "-" ? t : undefined; };
const url = (v: unknown) => str(v).match(/https?:\/\/\S+/i)?.[0];
const type = (v: unknown) => { const t = str(v); return (TRAINING_TYPES as readonly string[]).includes(t) ? t : t ? "อื่นๆ" : null; };
const hours = (v: unknown) => Math.min(999, Math.max(0.5, Math.round((Number(v) || 0) * 10) / 10 || 1));

/** ระบบ A — ชีต Records [RecordID, Timestamp, UserID, FullName, Department, DocNo, ActivityType, Organization, Topic, Format, Hours,
 *  Location, StartDate, EndDate, Takeaways, Benefits, ImageUrls, DocUrl, Status, PdfUrl, Term, Year] */
export function legacyA(row: LegacyRow): LegacyTraining | null {
  const id = str(row.RecordID), title = str(row.Topic), owner = str(row.FullName);
  const start = legacyDate(row.StartDate)?.slice(0, 10);
  if (!id || !title || !owner || !start) return null;
  const end = legacyDate(row.EndDate)?.slice(0, 10);
  const st = str(row.Status);
  const files: { url: string; name: string }[] = [];
  str(row.ImageUrls).split(",").map((u) => url(u)).filter(Boolean).forEach((u, i) => files.push({ url: u!, name: `ภาพกิจกรรม ${i + 1}` }));
  if (url(row.DocUrl)) files.push({ url: url(row.DocUrl)!, name: "หนังสือ/คำสั่งอ้างอิง" });
  if (url(row.PdfUrl)) files.push({ url: url(row.PdfUrl)!, name: "แบบรายงาน (PDF จากระบบเดิม)" });
  const dept = clean(row.Department);
  return {
    source: "A", legacy_id: `trainA:${id}`, owner, title: title.slice(0, 300), media_type: type(row.ActivityType),
    learning_area: dept ? normalizeArea(dept) : null, start_date: start, end_date: end && end >= start ? end : start, hours: hours(row.Hours),
    status: st === "อนุมัติ" ? "approved" : st === "ไม่อนุมัติ" ? "returned" : "pending",
    details: { doc_no: clean(row.DocNo), organizer: clean(row.Organization), format: clean(row.Format), location: clean(row.Location), takeaways: clean(row.Takeaways), benefits: clean(row.Benefits) },
    submitted_at: legacyDate(row.Timestamp) ?? `${start}T00:00:00+07:00`, files,
  };
}

/** ระบบ B — ชีต Trainings [id, dateStart, dateEnd, title, type, location(รูปแบบ), organizer, hours, status, evidence, year, knowledge,
 *  images(JSON รหัสไฟล์ Drive), reporter, bookNumber, locationDetail, benefits] */
export function legacyB(row: LegacyRow): LegacyTraining | null {
  const id = str(row.id), title = str(row.title), owner = str(row.reporter);
  const start = legacyDate(row.dateStart)?.slice(0, 10);
  if (!id || !title || !owner || owner === "ไม่ระบุชื่อ" || !start) return null;
  const end = legacyDate(row.dateEnd)?.slice(0, 10);
  let ids: unknown[] = [];
  try { const v = JSON.parse(str(row.images) || "[]"); if (Array.isArray(v)) ids = v; } catch { /* ข้อมูลภาพเสีย — ข้าม */ }
  const files = ids.map(String).filter((x) => /^[\w-]{10,}$/.test(x)).map((x, i) => ({ url: `https://drive.google.com/file/d/${x}/view`, name: `ภาพกิจกรรม ${i + 1}` }));
  // id ของระบบ B เป็นเวลาที่บันทึก (มิลลิวินาที)
  const ms = Number(id);
  const submitted = ms > 1.5e12 && ms < 2.5e12 ? new Date(ms).toISOString() : `${start}T00:00:00+07:00`;
  return {
    source: "B", legacy_id: `trainB:${id}`, owner, title: title.slice(0, 300), media_type: type(row.type), learning_area: null,
    start_date: start, end_date: end && end >= start ? end : start, hours: hours(row.hours),
    status: str(row.status) === "approved" ? "approved" : "pending",
    details: { doc_no: clean(row.bookNumber), organizer: clean(row.organizer), format: clean(row.location), location: clean(row.locationDetail), takeaways: clean(row.knowledge), benefits: clean(row.benefits), evidence_url: url(row.evidence) },
    submitted_at: submitted, files,
  };
}

/** แปลงตารางชีต (แถวแรกเป็นหัวตาราง) เป็นรายการ */
export function sheetRows(rows: unknown[][] | null): LegacyRow[] {
  if (!rows?.length) return [];
  const head = (rows[0] as unknown[]).map((h) => str(h));
  return rows.slice(1).map((r) => { const o: LegacyRow = {}; head.forEach((h, i) => { if (h) o[h] = (r as unknown[])[i]; }); return o; });
}

/** จับคู่ชื่อครูกับทะเบียน: ตรงกัน (ตัดคำนำหน้า/ช่องว่าง) หรือเดาจากชื่อที่คล้ายมาก (พิมพ์ผิด 1–2 ตัว) */
export function matchStaff(name: string, staff: { id: string; name: string }[]): { id: string | null; guess: boolean } {
  const k = nameKey(name);
  const exact = staff.find((s) => nameKey(s.name) === k);
  if (exact) return { id: exact.id, guess: false };
  const scored = staff.map((s) => ({ id: s.id, sc: similarity(nameKey(s.name), k) })).sort((a, b) => b.sc - a.sc);
  if (scored[0] && scored[0].sc >= 0.85 && (!scored[1] || scored[0].sc - scored[1].sc >= 0.1)) return { id: scored[0].id, guess: true };
  return { id: null, guess: false };
}

export type DedupeResult = {
  items: TrainingImportItem[];
  /** รายการระบบ B ที่ซ้ำกับระบบ A (รวมภาพ/ข้อมูลที่ขาดเข้ากับรายการ A แล้ว) */
  merged: { a: LegacyTraining; b: LegacyTraining }[];
  /** คนเดียวกัน วันเดียวกัน แต่หัวข้อต่างกัน — ผู้ดูแลเลือกว่าซ้ำหรือไม่ */
  maybe: { a: LegacyTraining; b: LegacyTraining; key: string }[];
};

/**
 * รวม 2 ระบบ: ใช้รายการระบบ A เป็นหลัก รายการระบบ B ที่เป็นครูคนเดียวกัน วันเริ่มเดียวกัน และหัวข้อคล้ายกัน (≥ 0.6) ถือว่าซ้ำ
 * — ไม่นำเข้าซ้ำ แต่เติมประเภท/ลิงก์หลักฐาน/ภาพที่รายการ A ไม่มี · sameAsA = key ของคู่ใน maybe ที่ผู้ดูแลยืนยันว่าซ้ำ
 */
export function dedupeTrainings(rows: LegacyTraining[], staffOf: (owner: string) => string | null, sameAsA: Set<string> = new Set()): DedupeResult {
  const toItem = (r: LegacyTraining, sid: string): TrainingImportItem => {
    const { source: _s, owner: _o, ...rest } = r; void _s; void _o;
    return { ...rest, staff_id: sid, details: { ...r.details }, files: [...r.files] };
  };
  const out = new Map<string, TrainingImportItem>();
  const aByKey = new Map<string, { row: LegacyTraining; item: TrainingImportItem }[]>();
  const merged: DedupeResult["merged"] = [], maybe: DedupeResult["maybe"] = [];
  for (const r of rows.filter((x) => x.source === "A")) {
    const sid = staffOf(r.owner);
    if (!sid) continue;
    const item = toItem(r, sid);
    out.set(r.legacy_id, item);
    const k = `${sid}|${r.start_date}`;
    aByKey.set(k, [...(aByKey.get(k) ?? []), { row: r, item }]);
  }
  for (const r of rows.filter((x) => x.source === "B")) {
    const sid = staffOf(r.owner);
    if (!sid) continue;
    const cands = aByKey.get(`${sid}|${r.start_date}`) ?? [];
    const best = cands.map((c) => ({ ...c, sc: similarity(c.row.title, r.title) })).sort((a, b) => b.sc - a.sc)[0];
    const key = best ? `${best.row.legacy_id}~${r.legacy_id}` : "";
    if (best && (best.sc >= 0.6 || sameAsA.has(key))) {
      const it = best.item;
      if (!it.media_type || (it.media_type === "อื่นๆ" && r.media_type && r.media_type !== "อื่นๆ")) it.media_type = r.media_type ?? it.media_type;
      for (const f of ["doc_no", "organizer", "format", "location", "takeaways", "benefits", "evidence_url"] as const) if (!it.details[f] && r.details[f]) it.details[f] = r.details[f];
      const n = it.files.filter((f) => f.name.startsWith("ภาพกิจกรรม")).length;
      if (!n) r.files.forEach((f, i) => it.files.push({ url: f.url, name: `ภาพกิจกรรม ${i + 1}` }));
      merged.push({ a: best.row, b: r });
      continue;
    }
    if (best) maybe.push({ a: best.row, b: r, key });
    out.set(r.legacy_id, toItem(r, sid));
  }
  for (const it of out.values()) if (!it.media_type) it.media_type = "อื่นๆ";
  return { items: [...out.values()], merged, maybe };
}
