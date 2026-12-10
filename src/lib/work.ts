// ส่งงานครู (แผนการจัดการเรียนรู้ / บันทึกหลังสอน) — ค่าคงที่และฟังก์ชันล้วน (ใช้ได้ทั้งเซิร์ฟเวอร์และเบราว์เซอร์ ทดสอบด้วย node ได้)

export const WORK_KINDS = {
  lesson_plan: { label: "แผนการจัดการเรียนรู้", short: "แผนฯ", unit: "แผน", color: "#1D4ED8" },
  post_teaching: { label: "บันทึกหลังสอน", short: "บันทึกฯ", unit: "ครั้ง", color: "#7C3AED" },
  teaching_media: { label: "สื่อการเรียนรู้", short: "สื่อฯ", unit: "ชิ้น", color: "#C2410C" },
  research: { label: "งานวิจัยในชั้นเรียน", short: "วิจัย", unit: "เรื่อง", color: "#0F766E" },
  training: { label: "รายงานการพัฒนาตนเอง", short: "พัฒนาตนเอง", unit: "รายการ", color: "#0E7490" },
} as const;
export type WorkKind = keyof typeof WORK_KINDS;
export const isWorkKind = (v: unknown): v is WorkKind => typeof v === "string" && v in WORK_KINDS;
/** งานที่ส่งในเมนู "ส่งแผน / บันทึก / สื่อ / วิจัย" (รายงานการพัฒนาตนเองมีเมนูของตัวเอง) */
export const SUBMIT_KINDS = ["lesson_plan", "post_teaching", "teaching_media", "research"] as const satisfies readonly WorkKind[];

export const WORK_STATUS = {
  draft: { label: "ยังไม่ส่ง (ร่าง)", tone: "gray" },
  pending: { label: "รอตรวจ", tone: "amber" },
  approved: { label: "อนุมัติแล้ว", tone: "green" },
  returned: { label: "ส่งคืนแก้ไข", tone: "red" },
} as const;
export type WorkStatus = keyof typeof WORK_STATUS;

/** กลุ่มสาระมาตรฐาน (ชื่อเดียวกับระบบเดิม เพื่อให้ข้อมูลเก่าและใหม่จัดกลุ่มรวมกันได้) */
export const LEARNING_AREAS = [
  "ภาษาไทย", "คณิตศาสตร์", "วิทยาศาสตร์และเทคโนโลยี", "สังคมศึกษา ศาสนา และวัฒนธรรม", "สุขศึกษาและพลศึกษา",
  "ศิลปะ", "การงานอาชีพ", "ภาษาต่างประเทศ", "ปฐมวัย", "กิจกรรมพัฒนาผู้เรียน",
] as const;

const AREA_ALIAS: Record<string, string> = {
  "วิทยาศาสตร์": "วิทยาศาสตร์และเทคโนโลยี", "คอมพิวเตอร์": "วิทยาศาสตร์และเทคโนโลยี", "เทคโนโลยี": "วิทยาศาสตร์และเทคโนโลยี",
  "สังคมศึกษา ศาสนาและวัฒนธรรม": "สังคมศึกษา ศาสนา และวัฒนธรรม", "สังคมศึกษา": "สังคมศึกษา ศาสนา และวัฒนธรรม", "สังคมศึกษาฯ": "สังคมศึกษา ศาสนา และวัฒนธรรม",
  "วิทยาการคำนวณ": "วิทยาศาสตร์และเทคโนโลยี", "ประวัติศาสตร์": "สังคมศึกษา ศาสนา และวัฒนธรรม",
  "สุขศึกษาฯ": "สุขศึกษาและพลศึกษา", "สุขศึกษา": "สุขศึกษาและพลศึกษา", "พลศึกษา": "สุขศึกษาและพลศึกษา",
  "ภาษาอังกฤษ": "ภาษาต่างประเทศ", "ภาษาจีน": "ภาษาต่างประเทศ", "อนุบาล": "ปฐมวัย",
};

/** แปลงชื่อกลุ่มสาระเป็นชื่อมาตรฐาน (ไม่รู้จักคืนค่าเดิมที่ตัดช่องว่าง) */
export function normalizeArea(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!s) return null;
  return AREA_ALIAS[s] ?? s;
}

/** ระดับชั้นจากรหัสวิชา/ชื่อหน่วย/ชื่อไฟล์ เช่น "ค16101" → ป.6 · "อ.3 แผนที่ 1" → อ.3 (วิธีเดียวกับระบบเดิม) */
export function gradeLabelOf(...texts: (string | null | undefined)[]): string | null {
  const text = texts.filter(Boolean).join(" ");
  const p = text.match(/(?:ป\.?\s*|ประถมศึกษาปีที่\s*)([1-6])/);
  if (p) return `ป.${p[1]}`;
  const k = text.match(/(?:อ\.\s*|อนุบาล(?:ปีที่)?\s*)([1-3])/);
  if (k) return `อ.${k[1]}`;
  for (const t of texts) {
    const code = (t ?? "").replace(/[\s.]/g, "").match(/^[^\d]*[12]([1-6])\d{3}$/);
    if (code) return `ป.${code[1]}`;
  }
  return null;
}

/** ข้อความสำเร็จรูปของผู้ตรวจ */
export const QUICK_TEXT: Record<WorkKind, { label: string; field: "strength" | "development" | "suggestion"; text: string }[]> = {
  lesson_plan: [
    { label: "ข้อเสนอแนะมาตรฐาน", field: "suggestion", text: "เห็นควรอนุมัติให้ใช้ในการจัดกิจกรรมการเรียนการสอนได้ โดยเน้นการจัดกระบวนการเรียนรู้เชิงรุก (Active Learning) ที่ให้ผู้เรียนได้ปฏิบัติจริง" },
    { label: "จุดเด่น: กิจกรรมหลากหลาย", field: "strength", text: "กิจกรรมการเรียนรู้หลากหลาย สอดคล้องกับจุดประสงค์การเรียนรู้ ผู้เรียนได้ลงมือปฏิบัติจริง" },
    { label: "ควรพัฒนา: การวัดประเมินผล", field: "development", text: "ควรระบุเครื่องมือและเกณฑ์การวัดและประเมินผลให้ชัดเจน สอดคล้องกับจุดประสงค์การเรียนรู้" },
  ],
  teaching_media: [
    { label: "เห็นควรอนุมัติ", field: "suggestion", text: "เห็นควรอนุมัติให้ใช้เป็นสื่อประกอบการจัดการเรียนรู้ และเผยแพร่ในคลังสื่อการเรียนรู้ของโรงเรียน" },
    { label: "จุดเด่น: น่าสนใจ ใช้ง่าย", field: "strength", text: "สื่อมีความน่าสนใจ ใช้งานง่าย สอดคล้องกับเนื้อหาและวัยของผู้เรียน ส่งเสริมให้ผู้เรียนมีส่วนร่วม" },
    { label: "ควรพัฒนา: คำชี้แจงการใช้", field: "development", text: "ควรเพิ่มคำชี้แจงวิธีใช้สื่อและจุดประสงค์การเรียนรู้ให้ชัดเจน" },
  ],
  research: [
    { label: "เห็นควรอนุมัติ เผยแพร่", field: "suggestion", text: "เห็นควรอนุมัติให้ใช้งานวิจัยในชั้นเรียน และเผยแพร่ในคลังวิจัยของโรงเรียน เพื่อเป็นแนวทางพัฒนาการจัดการเรียนรู้" },
    { label: "จุดเด่น: แก้ปัญหาตรงจุด", field: "strength", text: "สภาพปัญหาชัดเจน วิธีการแก้ปัญหาสอดคล้องกับปัญหาของผู้เรียน และมีหลักฐานผลการพัฒนาที่ชัดเจน" },
    { label: "ควรพัฒนา: การวิเคราะห์ผล", field: "development", text: "ควรนำเสนอการวิเคราะห์ข้อมูลและอภิปรายผลให้ชัดเจน พร้อมข้อเสนอแนะในการนำไปใช้" },
  ],
  training: [
    { label: "ทราบ/อนุมัติ", field: "suggestion", text: "ทราบ เห็นควรนำความรู้ที่ได้รับไปประยุกต์ใช้ในการจัดการเรียนรู้และขยายผลให้เพื่อนครู" },
    { label: "ขยายผลใน PLC", field: "suggestion", text: "ขอให้นำความรู้ไปขยายผลในกิจกรรม PLC ของกลุ่มสาระ และรายงานผลการนำไปใช้" },
  ],
  post_teaching: [
    { label: "ทราบ/เห็นควรนำไปใช้", field: "suggestion", text: "ทราบ/เห็นควรนำไปใช้ในการจัดกิจกรรมการเรียนรู้ต่อไป" },
    { label: "จัดกิจกรรมได้ดี", field: "suggestion", text: "จัดกิจกรรมการเรียนรู้ได้สอดคล้องกับจุดประสงค์การเรียนรู้ ผู้เรียนมีความสนใจและมีส่วนร่วมดีมาก ควรรักษาระดับการจัดกิจกรรมนี้ไว้" },
  ],
};

/** Gemini Gem ช่วยวิเคราะห์แผน (ลิงก์เดียวกับระบบเดิม) */
export const AI_GEM_URL = "https://gemini.google.com/gem/1K4J-RzySrTQEGT7dTJTeMKdebIEPdZCx?usp=sharing";

/** ภาคเรียนปัจจุบันจากตาราง terms: ภาคที่ครอบคลุมวันนี้ → ภาคล่าสุดที่เริ่มแล้ว → ภาค 1 ของปีในตั้งค่า */
export function currentTermOf(terms: { year: number; term: number; start_date: string; end_date: string }[], today: string, fallbackYear: number): { year: number; term: number } {
  const inRange = terms.find((t) => t.start_date <= today && today <= t.end_date);
  if (inRange) return { year: inRange.year, term: inRange.term };
  const started = terms.filter((t) => t.start_date <= today).sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
  return started ? { year: started.year, term: started.term } : { year: fallbackYear, term: 1 };
}

const PREFIXES = ["ว่าที่ร้อยตรีหญิง", "ว่าที่ร้อยตรี", "นางสาว", "นาง", "นาย", "น.ส.", "ดร."];

/** ชื่อสำหรับจับคู่ (ตัดคำนำหน้าและช่องว่าง) เช่น "นางสาว สมใจ  ใจดี" → "สมใจใจดี" */
export function nameKey(raw: string | null | undefined): string {
  let s = (raw ?? "").trim();
  for (let again = true; again;) {
    again = false;
    for (const p of PREFIXES) if (s.startsWith(p)) { s = s.slice(p.length).trim(); again = true; }
  }
  return s.replace(/\s+/g, "");
}

/** สรุปการส่งงานของครูหนึ่งคน (หน้าติดตามรายเดือน) */
export function trackStatus(plans: number, records: number, media = 0): { label: string; tone: "green" | "amber" | "red" } {
  const missing = [plans ? "" : "แผนฯ", records ? "" : "บันทึกฯ", media ? "" : "สื่อฯ"].filter(Boolean);
  if (!missing.length) return { label: "ส่งครบแล้ว", tone: "green" };
  if (missing.length === 3) return { label: "ยังไม่ส่ง", tone: "red" };
  return { label: `ขาด${missing.join(" ")}`, tone: "amber" };
}

/** แปลงแถวจากชีตระบบเดิม (LessonPlans/PostRecords) เป็นข้อมูลนำเข้า — คืน null เมื่อแถวไม่สมบูรณ์ */
export type LegacyRow = Record<string, unknown>;
export type ImportItem = {
  legacy_id: string; kind: WorkKind; staff_id: string; year: number; term: number; learning_area: string | null;
  subject_code: string | null; title: string; grade_label: string | null; status: WorkStatus; review: Record<string, string>;
  reviewed_by_name: string | null; reviewed_at: string | null; submitted_at: string; file_url: string | null; file_name: string | null;
};

const str = (v: unknown) => (v == null ? "" : String(v).trim());

/** วันที่จากชีต: Date / ตัวเลข serial ของ Excel / "dd/MM/yyyy HH:mm:ss" / ISO — ปี พ.ศ. แปลงเป็น ค.ศ. · คืน ISO (+07:00) */
export function legacyDate(v: unknown): string | null {
  let y: number, mo: number, d: number, h = 0, mi = 0, s = 0;
  if (v instanceof Date && !isNaN(v.getTime())) {
    y = v.getFullYear(); mo = v.getMonth() + 1; d = v.getDate(); h = v.getHours(); mi = v.getMinutes(); s = v.getSeconds();
  } else if (typeof v === "number" && v > 20000 && v < 300000) {
    const ms = Math.round((v - 25569) * 86400000);
    const t = new Date(ms);
    y = t.getUTCFullYear(); mo = t.getUTCMonth() + 1; d = t.getUTCDate(); h = t.getUTCHours(); mi = t.getUTCMinutes(); s = t.getUTCSeconds();
  } else {
    const t = str(v);
    let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; h = +(m[4] ?? 0); mi = +(m[5] ?? 0); s = +(m[6] ?? 0); }
    else if ((m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/))) { y = +m[1]; mo = +m[2]; d = +m[3]; h = +(m[4] ?? 0); mi = +(m[5] ?? 0); s = +(m[6] ?? 0); }
    else return null;
  }
  if (y > 2400) y -= 543;
  if (!(y > 2000 && y < 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${y}-${p(mo)}-${p(d)}T${p(h)}:${p(mi)}:${p(s)}+07:00`;
}

export function legacyToImport(kind: WorkKind, row: LegacyRow, staffId: string): ImportItem | null {
  const id = str(row.ID);
  const submitted = legacyDate(row.Timestamp);
  const year = Math.round(Number(row.Year));
  const term = Math.round(Number(row.Semester));
  if (!id || !submitted || !(year > 2500 && year < 2700) || (term !== 1 && term !== 2)) return null;
  const st = str(row.Status);
  const status: WorkStatus = st === "อนุมัติ" ? "approved" : st === "ไม่อนุมัติ" ? "returned" : "pending";
  const review: Record<string, string> = {};
  const put = (k: string, v: unknown) => { const t = str(v).replace(/^"+|"+$/g, "").trim(); if (t && t !== "-") review[k] = t; };
  if (kind === "lesson_plan") {
    put("strength", row.Strength); put("development", row.Development); put("suggestion", row.Suggestion);
    for (let i = 1; i <= 8; i++) put(`eval${i}`, row[`Eval${i}`]);
  } else put("suggestion", row.AdminSuggestion);
  const code = str(row.SubjectCode) || null;
  const title = str(row.SubjectName) || str(row.FileName) || "-";
  const url = str(row.FileURL);
  return {
    legacy_id: id, kind, staff_id: staffId, year, term, learning_area: normalizeArea(str(row.SubjectGroup)), subject_code: code,
    title: title.slice(0, 300), grade_label: gradeLabelOf(title, str(row.FileName), code) ?? (normalizeArea(str(row.SubjectGroup)) === "ปฐมวัย" ? "ปฐมวัย" : null),
    status, review, reviewed_by_name: str(row.EvaluatedBy) || null, reviewed_at: status === "pending" ? null : legacyDate(row.EvaluatedAt),
    submitted_at: submitted, file_url: /^https:\/\/(drive|docs)\.google\.com\//.test(url) ? url : null, file_name: str(row.FileName) || null,
  };
}

/** ชื่อโฟลเดอร์หลักของงานครูใน Google Drive */
export const WORK_DRIVE_ROOT_NAME = "SIS - ส่งแผนและบันทึกหลังสอน";

/**
 * ลำดับโฟลเดอร์ใน Drive: โฟลเดอร์หลัก → ปีการศึกษา/ภาคเรียน → ประเภทงาน → ชื่อครู
 * path อ้างด้วยรหัส (ไม่ใช่ชื่อ) — ครูเปลี่ยนชื่อก็ยังใช้โฟลเดอร์เดิม
 */
export function workFolderSteps(year: number, term: number, kind: WorkKind, staffId: string, teacherName: string): { path: string; name: string }[] {
  if (!Number.isInteger(year) || year < 2400 || year > 2700 || ![1, 2, 3].includes(term)) throw new Error("ปีการศึกษา/ภาคเรียนไม่ถูกต้อง");
  if (!isWorkKind(kind) || !/^[0-9a-f-]{36}$/i.test(staffId)) throw new Error("ข้อมูลโฟลเดอร์ไม่ถูกต้อง");
  const name = teacherName.replace(/[\\/]/g, " ").trim() || "ไม่ระบุชื่อ";
  return [
    { path: "work", name: WORK_DRIVE_ROOT_NAME },
    { path: `work/${year}-${term}`, name: `ปีการศึกษา ${year} ภาคเรียนที่ ${term}` },
    { path: `work/${year}-${term}/${kind}`, name: WORK_KINDS[kind].label },
    { path: `work/${year}-${term}/${kind}/${staffId.toLowerCase()}`, name: name.slice(0, 120) },
  ];
}

// ---------------------------------------------------------------------
// คลังสื่อการเรียนรู้ (ระยะที่ 2 จาก GAS)
// ---------------------------------------------------------------------

/** ประเภทสื่อ (ชื่อเดียวกับระบบเดิม) */
export const MEDIA_TYPES = ["เกม/สื่ออินเตอร์แอคทีฟ", "วิดีโอ", "YouTube", "PDF", "ใบงาน/ใบความรู้", "งานนำเสนอ", "รูปภาพ/อินโฟกราฟิก", "อื่นๆ"] as const;

/** รหัสคลิป YouTube จากลิงก์ (watch / youtu.be / shorts / embed) */
export function youtubeId(url: string | null | undefined): string | null {
  return (url ?? "").match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|shorts\/|live\/|watch\?v=|watch\?.+&v=))([\w-]{11})/i)?.[1] ?? null;
}

/** รหัสไฟล์ Google Drive จากลิงก์ (ไฟล์ที่แชร์ไว้ — ใช้ทำภาพตัวอย่าง) */
export function driveFileId(url: string | null | undefined): string | null {
  const u = url ?? "";
  if (!/^https:\/\/(drive|docs)\.google\.com\//.test(u)) return null;
  return u.match(/\/(?:file|document|presentation|spreadsheets)\/d\/([\w-]{10,})/)?.[1] ?? u.match(/[?&]id=([\w-]{10,})/)?.[1] ?? null;
}

/** ภาพตัวอย่างของสื่อจากลิงก์ (YouTube / Google Drive) — null = ใช้กราฟิกตามกลุ่มสาระ */
export function mediaThumb(url: string | null | undefined): string | null {
  const yt = youtubeId(url);
  if (yt) return `https://img.youtube.com/vi/${yt}/hqdefault.jpg`;
  const d = driveFileId(url);
  return d ? `https://drive.google.com/thumbnail?id=${d}&sz=w600` : null;
}

/** ภาคเรียนจากวันที่ (ข้อมูลเก่าไม่มีภาคเรียน): พ.ค.–ต.ค. = ภาค 1 · พ.ย.–มี.ค. = ภาค 2 ของปีการศึกษาก่อนหน้าเมื่อเป็น ม.ค.–เม.ย. */
export function termOfDate(iso: string): { year: number; term: 1 | 2 } {
  const y = Number(iso.slice(0, 4)) + 543, m = Number(iso.slice(5, 7));
  if (m >= 5 && m <= 10) return { year: y, term: 1 };
  return m >= 11 ? { year: y, term: 2 } : { year: y - 1, term: 2 };
}

export type LegacyMediaItem = {
  legacy_id: string; staff_id: string; year: number; term: number; title: string; learning_area: string | null;
  media_type: string | null; media_url: string; views: number; submitted_at: string;
};

/** แถวจากชีต Media ของระบบคลังสื่อเดิม [id, title, category, type, link, creator, views, date] — คืน null เมื่อไม่สมบูรณ์ */
export function legacyMediaToImport(row: LegacyRow, staffId: string): LegacyMediaItem | null {
  const id = str(row.id), title = str(row.title);
  const url = str(row.link).match(/https?:\/\/\S+/i)?.[0] ?? "";
  const submitted = legacyDate(row.date);
  if (!id || !title || !url || !submitted) return null;
  const { year, term } = termOfDate(submitted);
  const area = normalizeArea(str(row.category));
  const type = str(row.type) || null;
  return {
    legacy_id: `media:${id}`, staff_id: staffId, year, term, title: title.slice(0, 300), learning_area: area,
    media_type: type, media_url: url.slice(0, 2000), views: Math.max(0, Math.round(Number(row.views) || 0)), submitted_at: submitted,
  };
}

// ---------------------------------------------------------------------
// คลังวิจัยในชั้นเรียน (ระยะที่ 3 จาก GAS)
// ---------------------------------------------------------------------

/** ประเภทงานวิจัย (ชื่อเดียวกับระบบเดิม) */
export const RESEARCH_TYPES = ["วิจัยหน้าเดียว", "วิจัย 5 บท"] as const;

/** วัตถุประสงค์ของผู้ขอดาวน์โหลด */
export const REQUEST_PURPOSES = ["ศึกษาค้นคว้า", "อ้างอิงในงานวิจัย/วิทยานิพนธ์", "พัฒนาการจัดการเรียนรู้", "ประกอบการประเมิน/นิเทศ", "อื่น ๆ"] as const;
/** สถานะของผู้ขอ */
export const REQUESTER_ROLES = ["ครู/บุคลากรทางการศึกษา", "ผู้บริหารสถานศึกษา", "ศึกษานิเทศก์", "นักศึกษา", "บุคคลทั่วไป"] as const;

export type LegacyResearchItem = {
  legacy_id: string; staff_id: string; year: number; term: number; title: string; learning_area: string | null; grade_label: string | null;
  research_type: string | null; url: string | null; views: number; downloads: number; tags: string | null; submitted_at: string;
};

/** ระดับชั้นของงานวิจัยเดิม: "ประถมศึกษาปีที่ 1" → ป.1 · "ป.3./1" → ป.3/1 · "อ.2/2" คงเดิม */
export function researchGrade(raw: unknown): string | null {
  const s = str(raw).replace(/\s+/g, "");
  if (!s) return null;
  const m = s.match(/^(?:ป\.?|ประถมศึกษาปีที่)\.?([1-6])\.?(?:\/(\d))?$/) ?? null;
  if (m) return `ป.${m[1]}${m[2] ? `/${m[2]}` : ""}`;
  const k = s.match(/^(?:อ\.?|อนุบาล(?:ปีที่)?)\.?([1-3])\.?(?:\/(\d))?$/);
  if (k) return `อ.${k[1]}${k[2] ? `/${k[2]}` : ""}`;
  return s.slice(0, 30);
}

/** แถวจากชีต Research ของระบบคลังวิจัยเดิม [ID, Title, Author, Grade, LearningGroup, Type, PdfLink, Views, Downloads, Tags, Timestamp] */
export function legacyResearchToImport(row: LegacyRow, staffId: string): LegacyResearchItem | null {
  const id = str(row.ID), title = str(row.Title);
  const submitted = legacyDate(row.Timestamp);
  if (!id || !title || !submitted) return null;
  const { year, term } = termOfDate(submitted);
  const url = str(row.PdfLink).match(/https?:\/\/\S+/i)?.[0] ?? null;
  const type = str(row.Type);
  return {
    legacy_id: `research:${id}`, staff_id: staffId, year, term, title: title.slice(0, 300), learning_area: normalizeArea(str(row.LearningGroup)),
    grade_label: researchGrade(row.Grade), research_type: type || null, url: url ? url.slice(0, 2000) : null,
    views: Math.max(0, Math.round(Number(row.Views) || 0)), downloads: Math.max(0, Math.round(Number(row.Downloads) || 0)),
    tags: str(row.Tags).slice(0, 300) || null, submitted_at: submitted,
  };
}

/** ลิงก์ดาวน์โหลดไฟล์ต้นฉบับของงานวิจัยเดิม (ไฟล์ใน Drive ที่แชร์ไว้ / Google Docs → PDF) — null = ไม่รู้จักลิงก์ */
export function legacyDownloadUrl(url: string | null | undefined): string | null {
  const u = url ?? "";
  const doc = u.match(/^https:\/\/docs\.google\.com\/(document|presentation|spreadsheets)\/d\/([\w-]{10,})/);
  if (doc) return `https://docs.google.com/${doc[1]}/d/${doc[2]}/export?format=pdf`;
  const id = driveFileId(u);
  return id ? `https://drive.google.com/uc?export=download&id=${id}` : null;
}
