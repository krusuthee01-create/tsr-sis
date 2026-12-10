// ชุมชนแห่งการเรียนรู้ทางวิชาชีพ (PLC Logbook): ประเภทหัวข้อ คำถามนำ วงจร PLC และการแปลงข้อมูลระบบเดิม
// แบบบันทึก 7 ข้อตามแบบฟอร์มของโรงเรียน — ใช้ได้ทุกเรื่อง ไม่จำกัดเฉพาะการออกแบบแผนการจัดการเรียนรู้

export const PLC_ITEMS = [
  { key: "issue", no: 1, label: "ประเด็น" },
  { key: "cause", no: 2, label: "สาเหตุ" },
  { key: "principle", no: 3, label: "ความรู้/หลักการที่นำมาใช้" },
  { key: "activity", no: 4, label: "กิจกรรมที่ทำ" },
  { key: "result", no: 5, label: "ผลที่ได้จากกิจกรรม" },
  { key: "application", no: 6, label: "การนำผลที่ได้ไปใช้" },
] as const;
export type PlcItemKey = (typeof PLC_ITEMS)[number]["key"];

type Guide = { hint: string; examples?: string[] };
export type TopicType = {
  label: string;
  color: string;
  /** คำถามนำของแต่ละข้อ */
  guide: Record<PlcItemKey, Guide>;
  /** หลักการ/แนวคิดที่ใช้บ่อย (แตะเพื่อเติมในข้อ 3) */
  principles: string[];
  /** แสดงช่องครูต้นแบบ วิชา ชั้น เรื่องที่สอน แผนการสอน */
  lesson?: boolean;
  /** เลือกเชื่อมกับบันทึกการนิเทศภายในได้ */
  supervision?: boolean;
};

const COMMON_RESULT: Guide = { hint: "ผลที่เกิดกับนักเรียนและครู เทียบกับเป้าหมาย — ระบุเป็นตัวเลขหรือหลักฐานได้ยิ่งดี", examples: ["นักเรียนอ่านคำพื้นฐานได้เพิ่มจาก 12 เป็น 20 คน จาก 25 คน (ร้อยละ 80)"] };
const COMMON_APPLY: Guide = { hint: "จะนำผลไปใช้หรือขยายผลอย่างไร ครั้งต่อไปจะทำอะไร ใครรับผิดชอบ", examples: ["ขยายผลใช้บัตรคำกับชั้น ป.2 ภาคเรียนที่ 2 และนัด PLC ติดตามผลครั้งถัดไป"] };

export const TOPIC_TYPES: Record<string, TopicType> = {
  learning: {
    label: "ปัญหาการเรียนรู้ของนักเรียน", color: "#2563EB",
    principles: ["การสอนซ่อมเสริม", "การเรียนรู้เชิงรุก (Active Learning)", "Phonics / การสอนแจกลูกสะกดคำ", "Bar Model", "การเรียนรู้แบบร่วมมือ", "การเสริมแรง"],
    guide: {
      issue: { hint: "ปัญหาที่พบคืออะไร เกิดกับนักเรียนกลุ่มไหน กี่คน มีข้อมูลยืนยันอย่างไร", examples: ["นักเรียน ป.1/2 จำนวน 8 จาก 25 คน อ่านสะกดคำที่มีตัวสะกดไม่ได้ (ผลทดสอบการอ่านเดือน มิ.ย.)"] },
      cause: { hint: "ถาม “ทำไม” ต่อกันจนถึงสาเหตุที่แก้ได้ — แยกสาเหตุจากนักเรียน ครู สื่อ และบ้าน" },
      principle: { hint: "แนวคิด ทฤษฎี หรืองานวิจัยที่กลุ่มเลือกใช้แก้ปัญหา และเหตุผลที่เลือก" },
      activity: { hint: "ขั้นตอนที่กลุ่มทำร่วมกันในครั้งนี้ และแผนที่ตกลงจะลงมือ (ใคร ทำอะไร เมื่อไร)" },
      result: COMMON_RESULT, application: COMMON_APPLY,
    },
  },
  behavior: {
    label: "พฤติกรรม/การดูแลช่วยเหลือนักเรียน", color: "#DB2777",
    principles: ["ระบบดูแลช่วยเหลือนักเรียน", "การเสริมแรงทางบวก", "การให้คำปรึกษาเบื้องต้น", "วินัยเชิงบวก", "การทำงานร่วมกับผู้ปกครอง"],
    guide: {
      issue: { hint: "พฤติกรรมที่พบ ความถี่ สถานการณ์ที่เกิด และผลกระทบต่อการเรียน (ไม่ระบุชื่อนักเรียนในบันทึก)" },
      cause: { hint: "ปัจจัยที่เป็นไปได้: ตัวนักเรียน ครอบครัว เพื่อน ห้องเรียน — มีข้อมูลจากการเยี่ยมบ้าน/SDQ หรือไม่" },
      principle: { hint: "แนวทางหรือเทคนิคการดูแลช่วยเหลือที่นำมาใช้" },
      activity: { hint: "สิ่งที่ตกลงร่วมกัน: วิธีปฏิบัติของครูทุกคน การติดต่อผู้ปกครอง การส่งต่อ" },
      result: COMMON_RESULT, application: COMMON_APPLY,
    },
  },
  lesson_plan: {
    label: "ออกแบบแผนการจัดการเรียนรู้", color: "#059669", lesson: true,
    principles: ["Backward Design", "การเรียนรู้เชิงรุก (Active Learning)", "5E", "Lesson Study", "การจัดการเรียนรู้แบบโครงงาน", "การวัดประเมินผลตามสภาพจริง"],
    guide: {
      issue: { hint: "แผนการจัดการเรียนรู้เรื่องใดที่นำมาพิจารณา และประเด็นที่ต้องการให้กลุ่มช่วยดู" },
      cause: { hint: "จุดที่ยังไม่สอดคล้องหรือเป็นปัญหาในแผน และเหตุผล" },
      principle: { hint: "หลักการออกแบบการเรียนรู้ที่ใช้ปรับแผน" },
      activity: { hint: "สรุปการพิจารณาแผนตามรายการตรวจ และสิ่งที่ปรับแก้ร่วมกัน" },
      result: COMMON_RESULT, application: COMMON_APPLY,
    },
  },
  technique: {
    label: "เทคนิค/สื่อการสอน", color: "#7C3AED",
    principles: ["การเรียนรู้เชิงรุก (Active Learning)", "เกมการเรียนรู้", "สื่อดิจิทัล", "การเรียนรู้แบบร่วมมือ", "Think-Pair-Share"],
    guide: {
      issue: { hint: "เทคนิคหรือสื่อที่ต้องการพัฒนา/ทดลองใช้ และใช้กับเนื้อหาหรือทักษะใด" },
      cause: { hint: "ทำไมต้องใช้เทคนิค/สื่อนี้ — ปัญหาเดิมที่วิธีเดิมแก้ไม่ได้" },
      principle: { hint: "แนวคิดเบื้องหลังเทคนิค/สื่อ และข้อควรระวังในการใช้" },
      activity: { hint: "การสาธิต ทดลองใช้ หรือแลกเปลี่ยนในกลุ่ม และขั้นตอนการใช้ในชั้นเรียน" },
      result: COMMON_RESULT, application: COMMON_APPLY,
    },
  },
  assessment: {
    label: "การวัดและประเมินผล", color: "#B45309",
    principles: ["การประเมินเพื่อพัฒนา (Formative Assessment)", "เกณฑ์การให้คะแนน (Rubric)", "การประเมินตามสภาพจริง", "การให้ข้อมูลย้อนกลับ"],
    guide: {
      issue: { hint: "ประเด็นการวัดผล: เครื่องมือ เกณฑ์ ผลสอบ หรือการตัดสินผล ที่ต้องการพัฒนา" },
      cause: { hint: "สาเหตุที่ผลการวัดไม่สะท้อนความสามารถจริง หรือเกณฑ์ไม่ชัดเจน" },
      principle: { hint: "หลักการวัดประเมินผลที่นำมาใช้" },
      activity: { hint: "การวิเคราะห์ผล/เครื่องมือร่วมกัน และสิ่งที่ปรับปรุง" },
      result: COMMON_RESULT, application: COMMON_APPLY,
    },
  },
  supervision: {
    label: "การนิเทศภายใน", color: "#0E7490", lesson: true, supervision: true,
    principles: ["การนิเทศแบบ Coaching", "Mentoring", "Lesson Study", "การนิเทศแบบกัลยาณมิตร", "การสังเกตชั้นเรียน (Open Class)"],
    guide: {
      issue: { hint: "ประเด็นที่ได้จากการนิเทศหรือการสังเกตการสอน" },
      cause: { hint: "สาเหตุที่พบจากการนิเทศ — ทั้งด้านครู ผู้เรียน สื่อ และบริบท" },
      principle: { hint: "แนวทางหรือเทคนิคการนิเทศที่ใช้ เช่น Coaching, Mentoring, Lesson Study" },
      activity: { hint: "การให้ข้อเสนอแนะ และการวางแผนร่วมกันระหว่างผู้นิเทศกับครู" },
      result: { hint: "การเปลี่ยนแปลงของครูและผู้เรียนหลังการนิเทศ" },
      application: { hint: "การปรับปรุงการสอนครั้งต่อไป และการติดตามผล" },
    },
  },
  innovation: {
    label: "นวัตกรรม/วิจัยในชั้นเรียน", color: "#4F46E5",
    principles: ["วิจัยในชั้นเรียน", "PDCA", "Design Thinking", "การพัฒนานวัตกรรม"],
    guide: {
      issue: { hint: "ปัญหาที่จะพัฒนานวัตกรรม/ทำวิจัย และกลุ่มเป้าหมาย" },
      cause: { hint: "สาเหตุของปัญหา และข้อมูลพื้นฐานก่อนพัฒนา" },
      principle: { hint: "แนวคิด ทฤษฎี และงานวิจัยที่เกี่ยวข้อง" },
      activity: { hint: "การออกแบบนวัตกรรม/เครื่องมือ ขั้นตอนการทดลองใช้ และการเก็บข้อมูล" },
      result: COMMON_RESULT, application: COMMON_APPLY,
    },
  },
  other: {
    label: "อื่น ๆ", color: "#475569",
    principles: ["การเรียนรู้เชิงรุก (Active Learning)", "PDCA", "การทำงานเป็นทีม"],
    guide: {
      issue: { hint: "ประเด็นที่กลุ่มนำมาแลกเปลี่ยนในครั้งนี้" },
      cause: { hint: "สาเหตุหรือที่มาของประเด็น" },
      principle: { hint: "ความรู้หรือหลักการที่นำมาใช้" },
      activity: { hint: "สิ่งที่กลุ่มทำร่วมกัน" },
      result: COMMON_RESULT, application: COMMON_APPLY,
    },
  },
};

/** วงจร PLC (ไม่บังคับ) · ขั้นถัดไปดึงข้อ 1–3 ของขั้นก่อนมาเป็นจุดตั้งต้น */
export const CYCLE_STEPS: Record<string, { label: string; short: string }> = {
  problem: { label: "ขั้นที่ 1 ค้นหาปัญหา/กำหนดเป้าหมาย", short: "ค้นหาปัญหา" },
  action: { label: "ขั้นที่ 2 ออกแบบ/ลงมือปฏิบัติ", short: "ออกแบบ/ลงมือ" },
  reflect: { label: "ขั้นที่ 3 สะท้อนผล", short: "สะท้อนผล" },
};
export const NEXT_STEP: Record<string, string | undefined> = { problem: "action", action: "reflect" };

export const PLC_STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "ร่าง", cls: "bg-slate-100 text-slate-700" },
  submitted: { label: "ส่งแล้ว", cls: "bg-sky-100 text-sky-800" },
  certified: { label: "รับรองแล้ว", cls: "bg-emerald-100 text-emerald-800" },
};

export const MEMBER_ROLES = ["Model Teacher", "Administrator", "Mentor", "Buddy", "Expert", "ผู้บันทึก"] as const;

/** รายการตรวจแผนการจัดการเรียนรู้ (ประเภทออกแบบแผน) */
export const PLAN_CHECK = [
  "องค์ประกอบของแผนการจัดการเรียนรู้ครบถ้วน",
  "จุดประสงค์การเรียนรู้สอดคล้องกับกิจกรรมการเรียนรู้",
  "กิจกรรมการเรียนรู้สอดคล้องกับตัวชี้วัด",
  "ชิ้นงาน/ภาระงาน/การวัดประเมินผล สอดคล้องกับกิจกรรม",
  "มีวิธีการแก้ปัญหาที่วางแผนสู่การจัดกิจกรรมที่เหมาะสม",
] as const;

/** ความยาวขั้นต่ำที่ถือว่า “กรอกแล้ว” ในการตรวจความครบถ้วน */
export const MIN_ITEM_CHARS = 20;

/** ตรวจความครบถ้วนก่อนบันทึก: คืนรายการข้อที่ยังว่าง/สั้นเกินไป (ไม่บังคับ — ใช้เตือน) */
export function completeness(r: Partial<Record<PlcItemKey, string | null>>, photos = 0): { missing: string[]; short: string[] } {
  const missing: string[] = [], short: string[] = [];
  for (const it of PLC_ITEMS) {
    const v = (r[it.key] ?? "").trim();
    if (!v) missing.push(`${it.no}. ${it.label}`);
    else if (v.length < MIN_ITEM_CHARS) short.push(`${it.no}. ${it.label}`);
  }
  if (photos === 0) missing.push("7. รูปภาพประกอบ");
  return { missing, short };
}

/** ชั่วโมงจากเวลาเริ่ม–สิ้นสุด ปัดครึ่งชั่วโมง */
export function plcHours(start?: string | null, end?: string | null): number | null {
  const m = (t?: string | null) => { const x = (t ?? "").match(/^(\d{1,2}):(\d{2})/); return x ? +x[1] * 60 + +x[2] : null; };
  const a = m(start), b = m(end);
  if (a == null || b == null || b <= a) return null;
  return Math.round(((b - a) / 60) * 2) / 2;
}

/** ระยะเวลาเป็น "x ชั่วโมง y นาที" ตามแบบบันทึก */
export function durationText(start?: string | null, end?: string | null, hours?: number | null): { h: number; m: number } | null {
  const m = (t?: string | null) => { const x = (t ?? "").match(/^(\d{1,2}):(\d{2})/); return x ? +x[1] * 60 + +x[2] : null; };
  const a = m(start), b = m(end);
  const mins = a != null && b != null && b > a ? b - a : hours ? Math.round(hours * 60) : null;
  return mins == null ? null : { h: Math.floor(mins / 60), m: mins % 60 };
}

/** ที่อยู่ภาพ: ไฟล์ในระบบใช้ signed URL · ลิงก์ Google Drive ระบบเดิมใช้ภาพย่อของ Drive */
export function plcImageSrc(p: string, signed: Record<string, string>, size = 1000): string {
  if (signed[p]) return signed[p];
  if (!/^https:\/\//.test(p)) return "";
  const id = /^https:\/\/(drive|docs)\.google\.com\//.test(p) ? (p.match(/\/d\/([\w-]{10,})/)?.[1] ?? p.match(/[?&]id=([\w-]{10,})/)?.[1]) : null;
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w${size}` : p;
}

/** รหัส YouTube จากลิงก์ (แสดงตัวอย่างวิดีโอ) */
export function youtubeId(url?: string | null): string | null {
  const m = (url ?? "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/);
  return m ? m[1] : null;
}

// ─────────────────────────── ระบบเดิม (PLC-1/2/3) → แบบบันทึก 7 ข้อ
export type LegacyRow = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v).trim());
const join = (parts: [string, unknown][]) => parts.filter(([, v]) => s(v)).map(([k, v]) => (k ? `${k}: ${s(v)}` : s(v))).join("\n");

/** แปลงบันทึกระบบเดิมเป็นข้อ 1–6 + ประเภท + ขั้นวงจร */
export function mapLegacy(r: LegacyRow): Pick<Record<PlcItemKey, string>, PlcItemKey> & { topic_type: string; cycle_step: string | null; plan_check: Record<string, string> } {
  const t = s(r.FORM_TYPE);
  if (t === "PLC-1") {
    return {
      topic_type: "learning", cycle_step: "problem", plan_check: {},
      issue: s(r.P1_PROBLEM), cause: s(r.P1_CAUSE), principle: s(r.P1_SOLUTION),
      activity: join([["เป้าหมายที่จะพัฒนา", r.P1_TARGET], ["ตัวชี้วัดความสำเร็จ", r.P1_KPI], ["วิธีประเมินผล", r.P1_EVAL], ["กลุ่มเป้าหมาย", r.P1_TARGET_GROUP]]),
      result: "", application: "",
    };
  }
  if (t === "PLC-2") {
    const vals = [r.P2_PLAN_ELEM, r.P2_OBJ, r.P2_KPI_ALIGN, r.P2_TASK, r.P2_SOL_ACT];
    const plan_check: Record<string, string> = {};
    vals.forEach((v, i) => { if (s(v)) plan_check[String(i)] = s(v); });
    return {
      topic_type: "lesson_plan", cycle_step: "action", plan_check,
      issue: s(r.LESSON_TOPIC) ? `พิจารณาแผนการจัดการเรียนรู้ เรื่อง ${s(r.LESSON_TOPIC)}` : "", cause: "", principle: "",
      activity: join(PLAN_CHECK.map((label, i) => [label, vals[i]] as [string, unknown])),
      result: "", application: "",
    };
  }
  return {
    topic_type: "learning", cycle_step: t === "PLC-3" ? "reflect" : null, plan_check: {},
    issue: s(r.P3_PROBLEM), cause: s(r.P3_CAUSE), principle: "",
    activity: s(r.P3_SOLUTION), result: s(r.P3_REFLECT), application: "",
  };
}
