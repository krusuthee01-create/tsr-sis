// บัตรรายงานผลการเรียน: คำนวณจากไฟล์ส่งออกของระบบแจ้งผลการเรียนเดิม (ชีต Students / Subjects / Scores)
// พอร์ตกติกาจากระบบเดิม:
//   ป.1–3 หลักสูตร 2568 — ระดับผลการเรียน (เริ่มต้น/พัฒนา/ชำนาญ/เชี่ยวชาญ) เทียบระดับที่คาดหวัง + ความสามารถ 8 ด้าน (ป.3 สรุป 4 ด้าน)
//   ป.4–6 หลักสูตร 2551 — เกรด 0–4 · ผลการเรียนเฉลี่ยถ่วงหน่วยกิต ตัดทศนิยม 2 ตำแหน่ง
//   อนุบาล — ความสามารถรายตัวบ่งชี้ ระดับ 1–3 (ควรเสริม/พอใช้/ดีมาก) ภาค 1 และ 2
// ไม่อ่านชีต Users / Sessions / Teachers / Logs (มีรหัสผ่านแบบ hash และข้อมูลการเข้าใช้)

export const LEVELS_2568 = ["เริ่มต้น", "พัฒนา", "ชำนาญ", "เชี่ยวชาญ"] as const;
export const KG_LEVELS = ["ควรเสริม", "พอใช้", "ดีมาก"] as const;

export type ReportRow = {
  code: string; name: string;
  credits: number | null;
  score: number | null; max: number; percent: number | null;
  /** เกรด "4"…"0" หรือ "ผ่าน"/"ไม่ผ่าน" หรือ "-" (ยังไม่มีผล) */
  grade: string;
  /** ระดับผลการเรียน (หลักสูตร 2568) */
  level: string;
  expected: string;
  /** สูงกว่าเกณฑ์ / ตามเกณฑ์ / ควรพัฒนา */
  development: string;
  passFail: boolean;
  pending?: boolean;
};
export type ReportGroup = { name: string; rows: ReportRow[] };
export type KgRow = { code: string; name: string; t1: number | null; t2: number | null };
export type KgGroup = { name: string; rows: KgRow[] };
export type KgTerm = { assessed: number; average: number | null; level: string };
export type Ability = { key: string; name: string; statement: string; expected: string; actual: string; development: string; behavior: string };

export type ReportData = {
  v: 1;
  mode: "kg" | "p13" | "p46";
  curriculum: string;
  groups: ReportGroup[];
  kg?: { groups: KgGroup[]; term1: KgTerm; term2: KgTerm };
  summary: {
    gpa: number | null; average: number | null; level: string;
    creditsRegistered: number; creditsEarned: number;
    assessed: number; expected: number; complete: boolean;
  };
  abilities?: { title: string; items: Ability[]; activityResult: string; desirableResult: string };
  /** รายวิชาที่ต้องติดตาม */
  flags: { name: string; grade: string }[];
};

export type LegacyStudent = { id: string; code: string; grade: string };
export type LegacySubject = { id: string; code: string; name: string; grade: string; category: string; type: string; credits: number | null; max: number; sort: number; active: boolean };
export type LegacyScore = { studentId: string; subjectId: string; year: number; term: number; score: number; grade: string; level: string; active: boolean };

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const truncate2 = (n: number) => Math.floor(Number((n * 100).toFixed(6))) / 100;
const num = (v: unknown): number | null => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function normalizeGrade(value: unknown): string {
  const raw = String(value ?? "").trim().replace(/\s+/g, "").replace(/[๐-๙]/g, (c) => String("๐๑๒๓๔๕๖๗๘๙".indexOf(c)));
  let m = raw.match(/^(?:ป\.?|ประถมศึกษาปีที่)([1-6])/);
  if (m) return "ป." + m[1];
  m = raw.match(/^(?:อ\.?|อนุบาล(?:ปีที่)?)([1-3])/);
  if (m) return "อ." + m[1];
  return String(value ?? "").trim();
}
export const isKg = (g: string) => g.startsWith("อ.");
export const isLowerPrimary = (g: string) => ["ป.1", "ป.2", "ป.3"].includes(g);
export const isUpperPrimary = (g: string) => ["ป.4", "ป.5", "ป.6"].includes(g);

// เกณฑ์ระดับผลการเรียน (ตามชีต GradeRules ของระบบเดิม) — ช่วงต่อเนื่อง 75–79 ครอบคลุม 75.00–79.99
const RULES_2568: [number, string, string][] = [
  [80, "4", "เชี่ยวชาญ"], [75, "3.5", "ชำนาญ"], [70, "3", "ชำนาญ"], [65, "2.5", "พัฒนา"],
  [60, "2", "พัฒนา"], [55, "1.5", "เริ่มต้น"], [50, "1", "เริ่มต้น"], [0, "0", "ต้องพัฒนา"],
];
export function rule2568(percent: number) { return RULES_2568.find(([min]) => percent >= min) ?? RULES_2568[RULES_2568.length - 1]; }
export const gradeFor = (percent: number) => rule2568(percent)[1];
export const levelFor2568 = (percent: number) => rule2568(percent)[2];

export function isPassFailSubject(s: Pick<LegacySubject, "type" | "category" | "grade">, grade: string) {
  return grade.startsWith("ป.") && (["LEARNER_ACTIVITY", "SUPPLEMENT"].includes(s.type)
    || s.category.includes("กิจกรรมพัฒนาผู้เรียน") || s.category.includes("กิจกรรมเสริมหลักสูตร"));
}

const RANK: Record<string, number> = { "ต้องพัฒนา": 0, "เริ่มต้น": 1, "พัฒนา": 2, "ชำนาญ": 3, "เชี่ยวชาญ": 4 };
export function compareLevel(actual: string, expected: string) {
  if (RANK[actual] == null || RANK[expected] == null) return "";
  return RANK[actual] > RANK[expected] ? "สูงกว่าเกณฑ์" : RANK[actual] === RANK[expected] ? "ตามเกณฑ์" : "ควรพัฒนา";
}

function groupName(row: { category: string; type: string; name: string }, grade: string) {
  const c = row.category.trim();
  if (isLowerPrimary(grade)) {
    if (c.includes("ความสามารถพื้นฐานด้านการเรียนรู้")) return "ความสามารถพื้นฐานด้านการเรียนรู้";
    if (c.includes("ความสามารถด้านการประยุกต์ใช้ในชีวิตประจำวัน")) return "ความสามารถด้านการประยุกต์ใช้ในชีวิตประจำวัน";
    if (c.includes("กิจกรรมเสริมหลักสูตร") || row.type === "SUPPLEMENT") return "กิจกรรมเสริมหลักสูตร";
    if (c.includes("กิจกรรมพัฒนาผู้เรียน") || row.type === "LEARNER_ACTIVITY") return c.includes("รวม 40") ? "กิจกรรมพัฒนาผู้เรียน (รวม 40 ชม./ปี)" : "กิจกรรมพัฒนาผู้เรียน";
  } else {
    if (c.includes("รายวิชาพื้นฐาน") || row.type === "BASIC") return "รายวิชาพื้นฐาน";
    if (c.includes("รายวิชาเพิ่มเติม") || row.type === "ADDITIONAL") return "รายวิชาเพิ่มเติม";
    if (c.includes("กิจกรรมพัฒนาผู้เรียน") || row.type === "LEARNER_ACTIVITY") return "กิจกรรมพัฒนาผู้เรียน";
    if (c.includes("กิจกรรมเสริมหลักสูตร") || row.type === "SUPPLEMENT") return "กิจกรรมเสริมหลักสูตร";
  }
  return c || "รายวิชาอื่น ๆ";
}
const GROUP_ORDER_13 = ["ความสามารถพื้นฐาน", "ความสามารถด้านการประยุกต์", "กิจกรรมเสริมหลักสูตร", "กิจกรรมพัฒนาผู้เรียน"];
const GROUP_ORDER_46 = ["รายวิชาพื้นฐาน", "รายวิชาเพิ่มเติม", "กิจกรรมพัฒนาผู้เรียน", "กิจกรรมเสริมหลักสูตร"];
const NAMES_13 = ["ภาษาไทย", "คณิตศาสตร์", "ภาษาอังกฤษ", "ภาษาอังกฤษเพื่อการสื่อสาร", "ภาษาจีนเพื่อการสื่อสาร", "วิทยาศาสตร์และสิ่งแวดล้อม", "เทคโนโลยี", "สังคมศึกษาและหน้าที่พลเมือง", "ประวัติศาสตร์", "การป้องกันการทุจริต", "เศรษฐกิจและการเงิน", "สุขศึกษาและพลศึกษา", "ศิลปะและสุนทรียภาพ", "กิจกรรมวิถีพุทธเทพสุนทรินทร์", "กิจกรรมสุนทรียศิลป์ถิ่นรักพระลอ", "กิจกรรมแนะแนว", "กิจกรรมนักเรียน", "กิจกรรมเพื่อสังคมและสาธารณประโยชน์"];
const NAMES_46 = ["ภาษาไทย", "คณิตศาสตร์", "วิทยาศาสตร์และเทคโนโลยี", "สังคมศึกษา", "ประวัติศาสตร์", "สุขศึกษาและพลศึกษา", "ศิลปะ", "การงานอาชีพ", "ภาษาอังกฤษ", "ภาษาอังกฤษเพื่อการสื่อสาร", "ภาษาจีนเพื่อการสื่อสาร", "วิทยาศาสตร์พลังสิบ", "การป้องกันการทุจริต"];

// ความสามารถ ป.1–3 (แบบความสามารถและพฤติกรรม ตามระบบเดิม)
const STATEMENTS: Record<string, [string, string, string][]> = {
  "ป.1": [
    ["READ", "การอ่านและการสื่อสาร", "เข้าใจความหมายของคำ ข้อความ ภาพ สัญลักษณ์ที่พบเห็น พร้อมทั้งสรุปสาระสำคัญ เพื่อนำไปใช้ในชีวิตประจำวัน และสื่อสารให้ผู้อื่นเข้าใจด้วยการพูดเป็นประโยคง่าย ๆ อย่างเหมาะสม"],
    ["WRITE", "การเขียน", "เขียนประโยคง่าย ๆ ที่เกี่ยวข้องกับชีวิตประจำวันและสิ่งรอบตัว โดยใช้คำพื้นฐานเพื่อถ่ายทอดความคิดและความรู้สึก"],
    ["MATH", "การคิดคำนวณ", "ใช้แนวคิดพื้นฐานทางคณิตศาสตร์เพื่อแก้ปัญหาในชีวิตประจำวันด้วยความเชื่อมั่น และสื่อสารด้วยภาษาและสัญลักษณ์ทางคณิตศาสตร์อย่างสมเหตุสมผล"],
    ["SCI", "วิทยาศาสตร์ สิ่งแวดล้อม และเทคโนโลยี", "เข้าใจแนวคิดพื้นฐานของปรากฏการณ์ทางธรรมชาติ สิ่งแวดล้อม และนำเทคโนโลยีไปใช้ในชีวิตประจำวันด้วยความรับผิดชอบ"],
    ["SOC", "สังคมและความเป็นพลเมือง", "ปฏิบัติตนในฐานะสมาชิกที่ดีของครอบครัวและโรงเรียนด้วยความรับผิดชอบ ทำงานร่วมกับผู้อื่น และมีส่วนร่วมในกิจกรรมทางวัฒนธรรมและประเพณีของโรงเรียน"],
    ["ECON", "เศรษฐกิจและการเงิน", "รู้ที่มาของรายรับ รายจ่ายของตนเองในชีวิตประจำวัน ใช้จ่ายอย่างพอเพียง และมีทัศนคติที่ดีต่อการทำงานและการช่วยเหลือครอบครัว"],
    ["HEALTH", "สุขภาพกายและจิต", "ดูแลรักษาสุขภาพกาย เลือกรับประทานอาหารและออกกำลังกายอย่างเหมาะสม ควบคุมอารมณ์ และรู้จักขอความช่วยเหลือเมื่อเกิดเหตุร้าย"],
    ["ART", "ศิลปะและวัฒนธรรม", "ปฏิบัติกิจกรรมทางศิลปะและวัฒนธรรมท้องถิ่นด้วยความกระตือรือร้น"],
  ],
  "ป.2": [
    ["READ", "การอ่านและการสื่อสาร", "เข้าใจความหมายของคำ ข้อความ ภาพ สัญลักษณ์ แผนภูมิ แผนภาพ แผนผัง และเรื่องสั้น ๆ พร้อมสรุปสาระสำคัญและสื่อสารให้ผู้อื่นเข้าใจด้วยการพูดและเขียนอย่างเหมาะสม"],
    ["WRITE", "การเขียน", "เขียนประโยคที่ซับซ้อนโดยใช้คำพื้นฐานที่หลากหลาย และจัดเรียงเนื้อหาให้สื่อความหมายได้ชัดเจนและถูกต้อง เพื่อถ่ายทอดข้อมูล ความคิด และความรู้สึก"],
    ["MATH", "การคิดคำนวณ", "ประยุกต์ใช้แนวคิดพื้นฐานทางคณิตศาสตร์เพื่อแก้ปัญหาที่ซับซ้อนด้วยความเชื่อมั่น และสื่อสารด้วยภาษาและสัญลักษณ์ทางคณิตศาสตร์อย่างสมเหตุสมผล"],
    ["SCI", "วิทยาศาสตร์ สิ่งแวดล้อม และเทคโนโลยี", "เข้าใจปรากฏการณ์ทางธรรมชาติและสิ่งแวดล้อม รู้จักใช้เครื่องมือพื้นฐานและประยุกต์ใช้เทคโนโลยีตามบริบทด้วยความรับผิดชอบ โดยคำนึงถึงผลกระทบ"],
    ["SOC", "สังคมและความเป็นพลเมือง", "ปฏิบัติตนเป็นสมาชิกที่ดีของโรงเรียนและชุมชนด้วยความรับผิดชอบ ทำงานร่วมกับผู้อื่น และมีส่วนร่วมในกิจกรรมทางวัฒนธรรมและประเพณีของชุมชน"],
    ["ECON", "เศรษฐกิจและการเงิน", "รู้ที่มาของรายรับ รายจ่าย วางแผนใช้จ่ายเงินให้สอดคล้องกับตนเองและครอบครัว เข้าใจกระบวนการทำงาน และเห็นความสำคัญของอาชีพสุจริต"],
    ["HEALTH", "สุขภาพกายและจิต", "ดูแลสุขภาพกาย ออกกำลังกายอย่างสม่ำเสมอ ควบคุมอารมณ์ รับรู้อารมณ์ผู้อื่น และรู้จักหลีกเลี่ยงภาวะเสี่ยงและป้องกันอันตราย"],
    ["ART", "ศิลปะและวัฒนธรรม", "ปฏิบัติกิจกรรมทางศิลปะและวัฒนธรรมในท้องถิ่นอย่างเห็นคุณค่า และแสดงความชื่นชมต่องานศิลปะอย่างสร้างสรรค์"],
  ],
  "ป.3": [
    ["READ", "การอ่านและการสื่อสาร", "เข้าใจความหมายของคำ ข้อความ ภาพ สัญลักษณ์ แผนภูมิ แผนภาพ แผนผัง และเรื่องสั้น พร้อมสรุปสาระสำคัญและสื่อสารให้ผู้อื่นเข้าใจด้วยวิธีการที่เหมาะสม"],
    ["WRITE", "การเขียน", "เขียนเล่าเรื่องโดยจัดเรียงเนื้อหาให้ชัดเจนและถูกต้อง เพื่อถ่ายทอดข้อมูล ความคิด และความรู้สึกให้เหมาะสมกับสถานการณ์และกาลเทศะ"],
    ["MATH", "การคิดคำนวณ", "ประยุกต์ใช้แนวคิดพื้นฐานทางคณิตศาสตร์เพื่อแก้ปัญหาที่ไม่คุ้นเคยหรือสถานการณ์ใหม่ และสื่อสารด้วยภาษาและสัญลักษณ์ทางคณิตศาสตร์อย่างสมเหตุสมผล"],
    ["SCI", "วิทยาศาสตร์ สิ่งแวดล้อม และเทคโนโลยี", "เข้าใจปรากฏการณ์ทางธรรมชาติและสิ่งแวดล้อม ใช้เครื่องมือและเทคโนโลยีแก้ปัญหาและสร้างสรรค์สิ่งใหม่อย่างรับผิดชอบ โดยคำนึงถึงผลกระทบ"],
    ["SOC", "สังคมและความเป็นพลเมือง", "ปฏิบัติตนเป็นสมาชิกที่ดีของชุมชนและสังคมด้วยความรับผิดชอบ ทำงานร่วมกับผู้อื่น และมีส่วนร่วมในกิจกรรมทางวัฒนธรรมและประเพณีของสังคม"],
    ["ECON", "เศรษฐกิจและการเงิน", "รู้ที่มาของรายรับ รายจ่าย วางแผนใช้จ่ายอย่างเห็นคุณค่า รู้วิธีสร้างรายได้เสริม เห็นความสำคัญของอาชีพสุจริต และมีทัศนคติที่ดีต่อการทำงาน"],
    ["HEALTH", "สุขภาพกายและจิต", "ปฏิบัติตนเป็นผู้มีสุขนิสัยที่ดี จัดการอารมณ์และความเครียด และนำตนเองออกจากภาวะเสี่ยงหรืออันตรายรอบด้านอย่างรู้เท่าทัน"],
    ["ART", "ศิลปะและวัฒนธรรม", "ปฏิบัติกิจกรรมทางศิลปะและวัฒนธรรมในท้องถิ่นอย่างเห็นคุณค่า ถ่ายทอดเรื่องราวผ่านงานศิลปะอย่างสร้างสรรค์ด้วยความภาคภูมิใจ"],
  ],
};
const MATCH: Record<string, RegExp> = {
  READ: /ภาษาไทย|ภาษาอังกฤษ|ภาษาจีน/, WRITE: /ภาษาไทย/, MATH: /คณิต/, SCI: /วิทยาศาสตร์|เทคโนโลยี/,
  SOC: /สังคม|ประวัติศาสตร์|ทุจริต/, ECON: /เศรษฐกิจ|การเงิน/, HEALTH: /สุขศึกษา|พลศึกษา/, ART: /ศิลปะ|สุนทรีย/,
};
function comparePrimary(actual: string, expected: string) {
  const r: Record<string, number> = { "เริ่มต้น": 1, "พัฒนา": 2, "ชำนาญ": 3, "เชี่ยวชาญ": 4 };
  if (!r[actual] || !r[expected]) return "-";
  return r[actual] > r[expected] ? "สูงกว่าเกณฑ์" : r[actual] === r[expected] ? "ตามเกณฑ์" : "เข้าใกล้เกณฑ์";
}
function behavior(name: string, statement: string, level: string) {
  if (level === "-") return "ยังไม่มีผลการเรียนเพียงพอสำหรับสรุปพฤติกรรม";
  const lead = level === "เริ่มต้น" ? "เริ่มแสดงความสามารถและควรได้รับการส่งเสริมอย่างต่อเนื่อง"
    : level === "พัฒนา" ? "แสดงความสามารถได้บางส่วนและกำลังพัฒนาอย่างต่อเนื่อง"
    : level === "ชำนาญ" ? "แสดงความสามารถได้ถูกต้องและเหมาะสม"
    : "แสดงความสามารถได้อย่างคล่องแคล่ว เชื่อมโยง และประยุกต์ใช้ได้ดี";
  return `${lead} ในด้าน${name} โดย${statement}`;
}
const passFailOf = (rows: ReportRow[]) => !rows.length ? "-" : rows.some((r) => r.grade === "ไม่ผ่าน") ? "ไม่ผ่าน" : rows.every((r) => r.grade === "ผ่าน") ? "ผ่าน" : "-";

export function buildAbilities(rows: (ReportRow & { type?: string; category?: string })[], grade: string): ReportData["abilities"] {
  const defs = STATEMENTS[grade];
  if (!defs) return undefined;
  const scoreRows = rows.filter((r) => !r.passFail && r.percent != null);
  const clean = (r: ReportRow) => r.name.replace(/^วิชา/, "");
  const levelOf = (items: ReportRow[]) => {
    if (!items.length) return "-";
    const avg = round2(items.reduce((s, r) => s + (r.percent ?? 0), 0) / items.length);
    const l = levelFor2568(avg);
    return l === "ต้องพัฒนา" ? "เริ่มต้น" : l;
  };
  let items: Ability[] = defs.map(([key, name, statement]) => {
    const actual = levelOf(scoreRows.filter((r) => MATCH[key].test(clean(r))));
    const expected = ["READ", "WRITE", "MATH"].includes(key) ? "ชำนาญ" : "พัฒนา";
    return { key, name, statement, expected, actual, development: actual === "-" ? "-" : comparePrimary(actual, expected), behavior: behavior(name, statement, actual) };
  });
  if (grade === "ป.3") {
    const statement = "นำความรู้ด้านวิทยาศาสตร์ สังคม เศรษฐกิจ สุขภาพ ศิลปะ และวัฒนธรรมไปประยุกต์ใช้ในชีวิตประจำวันอย่างรับผิดชอบ";
    const name = "ความสามารถในการประยุกต์ใช้ในชีวิตประจำวัน";
    const actual = levelOf(scoreRows.filter((r) => ["SCI", "SOC", "ECON", "HEALTH", "ART"].some((k) => MATCH[k].test(clean(r)))));
    items = items.slice(0, 3).concat([{ key: "APPLIED", name, statement, expected: "พัฒนา", actual, development: actual === "-" ? "-" : comparePrimary(actual, "พัฒนา"), behavior: behavior(name, statement, actual) }]);
  }
  const activityResult = passFailOf(rows.filter((r) => r.type === "LEARNER_ACTIVITY" || (r.category ?? "").includes("กิจกรรมพัฒนาผู้เรียน")));
  const assessed = items.filter((a) => a.actual !== "-");
  const desirableResult = assessed.length ? (assessed.some((a) => a.actual === "เริ่มต้น") ? "ไม่ผ่าน" : "ผ่าน") : "-";
  return {
    title: grade === "ป.3" ? "แบบการรายงานผลการเรียนระดับประถมศึกษาตอนต้น" : `แบบการรายงานผลการเรียนชั้นประถมศึกษาปีที่ ${grade.replace("ป.", "")}`,
    items, activityResult, desirableResult,
  };
}

type Built = ReportRow & { type: string; category: string; sort: number };

function toRow(sc: LegacyScore, s: LegacySubject, grade: string): Built {
  const passFail = isPassFailSubject(s, grade);
  const max = s.max || 100;
  return {
    code: s.code, name: s.name, credits: passFail ? null : s.credits,
    score: sc.score, max, percent: max > 0 ? round2(sc.score / max * 100) : null,
    grade: String(sc.grade ?? "").trim() || "-", level: String(sc.level ?? "").trim(),
    expected: "", development: "", passFail, type: s.type, category: s.category, sort: s.sort,
  };
}

/** สร้างบัตรรายงานของนักเรียน 1 คน (คะแนนของปีนั้นทั้งหมด) สำหรับภาคเรียน term */
export function buildReport(gradeRaw: string, term: number, subjects: LegacySubject[], scores: LegacyScore[]): ReportData {
  const grade = normalizeGrade(gradeRaw);
  const subjectsById = new Map(subjects.map((s) => [s.id, s]));
  const active = scores.filter((s) => s.active && subjectsById.has(s.subjectId));

  if (isKg(grade)) {
    const list = subjects.filter((s) => s.active && s.grade === grade && s.type === "KINDERGARTEN_COMPETENCY")
      .sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code));
    const at = new Map(active.filter((s) => s.term <= term).map((s) => [`${s.subjectId}|${s.term}`, s]));
    const val = (s: LegacyScore | undefined) => { const n = s ? num(s.score) ?? num(s.grade) : null; return n != null && n >= 1 && n <= 3 ? n : null; };
    const groups: KgGroup[] = [];
    const rows: KgRow[] = [];
    for (const s of list) {
      const row = { code: s.code, name: s.name, t1: val(at.get(`${s.id}|1`)), t2: val(at.get(`${s.id}|2`)) };
      rows.push(row);
      const name = s.category || "ความสามารถผู้เรียน";
      let g = groups.find((x) => x.name === name);
      if (!g) groups.push(g = { name, rows: [] });
      g.rows.push(row);
    }
    const termOf = (k: "t1" | "t2"): KgTerm => {
      const v = rows.map((r) => r[k]).filter((x): x is number => x != null);
      const average = v.length ? round2(v.reduce((a, b) => a + b, 0) / v.length) : null;
      return { assessed: v.length, average, level: average == null ? "-" : average >= 2.5 ? "ดีมาก" : average >= 1.5 ? "พอใช้" : "ควรเสริม" };
    };
    const term1 = termOf("t1"), term2 = termOf("t2");
    const current = term === 2 && term2.assessed ? term2 : term1;
    const flags = rows.filter((r) => (term === 2 ? r.t2 : r.t1) === 1).map((r) => ({ name: r.name, grade: "ควรเสริม" }));
    return {
      v: 1, mode: "kg", curriculum: "การประเมินความสามารถผู้เรียนระดับปฐมวัย", groups: [],
      kg: { groups, term1, term2 },
      summary: { gpa: null, average: current.average, level: current.level, creditsRegistered: 0, creditsEarned: 0, assessed: current.assessed, expected: rows.length, complete: current.assessed >= rows.length },
      flags,
    };
  }

  const termRows = active.filter((s) => s.term === term).map((s) => toRow(s, subjectsById.get(s.subjectId)!, grade));
  // ป.4–6: แสดงกิจกรรมครบทุกรายการ แม้ยังไม่ได้บันทึกผล
  const pending: Built[] = isUpperPrimary(grade)
    ? subjects.filter((s) => s.active && s.grade === grade && isPassFailSubject(s, grade) && !termRows.some((r) => r.code === s.code))
        .map((s) => ({ code: s.code, name: s.name, credits: null, score: null, max: s.max || 100, percent: null, grade: "-", level: "", expected: "", development: "", passFail: true, pending: true, type: s.type, category: s.category, sort: s.sort }))
    : [];
  const all = termRows.concat(pending);
  const lower = isLowerPrimary(grade);
  const order = lower ? GROUP_ORDER_13 : GROUP_ORDER_46;
  const names = lower ? NAMES_13 : NAMES_46;
  const gRank = (r: Built) => { const g = groupName(r, grade); const i = order.findIndex((o) => g.startsWith(o)); return i < 0 ? 99 : i; };
  const iRank = (r: Built) => { const i = names.indexOf(r.name.replace(/^วิชา/, "").replace(/\s+[1-6]$/, "")); return i >= 0 ? i + 1 : r.sort > 0 ? r.sort : 999; };
  all.sort((a, b) => gRank(a) - gRank(b) || iRank(a) - iRank(b) || a.name.localeCompare(b.name, "th"));

  const groups: ReportGroup[] = [];
  for (const r of all) {
    const name = groupName(r, grade);
    if (lower && !r.passFail) {
      r.expected = name.startsWith("ความสามารถพื้นฐานด้านการเรียนรู้") ? "ชำนาญ" : "พัฒนา";
      r.level = r.level || (r.percent != null ? levelFor2568(r.percent) : "");
      r.development = compareLevel(r.level, r.expected);
    }
    let g = groups.find((x) => x.name === name);
    if (!g) groups.push(g = { name, rows: [] });
    const { type: _t, category: _c, sort: _s, ...row } = r;
    void _t; void _c; void _s;
    g.rows.push(row);
  }

  // สรุป: ค่าเฉลี่ยร้อยละแบบเท่ากันทุกวิชา · ผลการเรียนเฉลี่ยถ่วงหน่วยกิต ตัดทศนิยม 2 ตำแหน่ง
  const scored = termRows.filter((r) => !r.passFail && r.score != null);
  const totalScore = scored.reduce((s, r) => s + (r.score ?? 0), 0);
  const totalMax = scored.reduce((s, r) => s + r.max, 0);
  const average = totalMax ? round2(totalScore / totalMax * 100) : null;
  let wSum = 0, wCredits = 0;
  for (const r of termRows) {
    const gp = num(r.grade), cr = r.credits ?? 0;
    if (gp != null && cr > 0) { wSum += gp * cr; wCredits += cr; }
  }
  const gpa = wCredits > 0 ? truncate2(wSum / wCredits) : null;
  const level = average == null ? "ยังไม่มีผลการเรียน" : lower ? levelFor2568(average) : gradeFor(average);
  const creditsRegistered = round2(termRows.reduce((s, r) => s + (r.credits ?? 0), 0));
  const creditsEarned = round2(termRows.reduce((s, r) => { const g = num(r.grade); return s + (g != null && g > 0 ? r.credits ?? 0 : 0); }, 0));
  const expected = subjects.filter((s) => s.active && s.grade === grade && !isPassFailSubject(s, grade)).length;
  const flags = termRows
    .filter((r) => r.grade === "0" || r.grade === "ร" || r.grade === "มส" || r.grade === "ไม่ผ่าน" || (lower && !r.passFail && r.level === "ต้องพัฒนา"))
    .map((r) => ({ name: r.name, grade: lower && !r.passFail ? r.level || r.grade : r.grade }));

  // ความสามารถ ป.1–3 ใช้ผลทั้งปีถึงภาคนี้
  const yearRows = lower ? active.filter((s) => s.term <= term).map((s) => toRow(s, subjectsById.get(s.subjectId)!, grade)) : [];
  return {
    v: 1, mode: lower ? "p13" : "p46", curriculum: lower ? "หลักสูตร พ.ศ. 2568" : "หลักสูตร พ.ศ. 2551",
    groups,
    summary: { gpa, average, level, creditsRegistered, creditsEarned, assessed: scored.length, expected, complete: expected === 0 || scored.length >= expected },
    abilities: lower ? buildAbilities(yearRows, grade) : undefined,
    flags,
  };
}

// ---------------------------------------------------------------------
// อ่านไฟล์ส่งออกของระบบเดิม
// ---------------------------------------------------------------------
type Sheet = Record<string, unknown>[];
const s = (v: unknown) => String(v ?? "").trim();

export function readLegacy(sheets: { Students?: Sheet; Subjects?: Sheet; Scores?: Sheet }) {
  const missing = (["Students", "Subjects", "Scores"] as const).filter((k) => !sheets[k]?.length);
  if (missing.length) throw new Error(`ไม่พบชีต ${missing.join(", ")} — กรุณาใช้ไฟล์ส่งออกจากระบบแจ้งผลการเรียนเดิม`);
  const students: LegacyStudent[] = sheets.Students!.filter((r) => s(r.status) !== "DELETED")
    .map((r) => ({ id: s(r.studentId), code: s(r.studentCodeNormalized) || s(r.studentCode), grade: normalizeGrade(r.grade) }))
    .filter((r) => r.id && r.code);
  const subjects: LegacySubject[] = sheets.Subjects!.map((r) => ({
    id: s(r.subjectId), code: s(r.subjectCode), name: s(r.subjectName), grade: normalizeGrade(r.grade),
    category: s(r.category), type: s(r.subjectType), credits: num(r.credits), max: num(r.maxScore) ?? 100,
    sort: num(r.sortOrder) ?? 999, active: s(r.status) === "ACTIVE",
  })).filter((r) => r.id);
  const scores: LegacyScore[] = sheets.Scores!.map((r) => ({
    studentId: s(r.studentId), subjectId: s(r.subjectId), year: Number(r.academicYear), term: Number(r.term),
    score: Number(r.score), grade: s(r.grade), level: s(r.performanceLevel), active: s(r.status) === "ACTIVE",
  })).filter((r) => r.studentId && r.subjectId && Number.isFinite(r.year) && Number.isFinite(r.score));
  const periods = [...new Set(scores.filter((x) => x.active).map((x) => `${x.year}|${x.term}`))]
    .map((k) => { const [year, term] = k.split("|").map(Number); return { year, term }; })
    .filter((p) => p.term === 1 || p.term === 2)
    .sort((a, b) => b.year - a.year || b.term - a.term);
  return { students, subjects, scores, periods };
}

export type ImportRow = { student_code: string; grade_level: string; data: ReportData };

// ส่งทีละก้อนไม่เกิน ~400 KB (ข้อความไทย 3 ไบต์ต่ออักษร · server action รับได้ไม่เกิน 1 MB) และไม่เกิน 100 คน
export const MAX_BYTES = 400_000;
export const MAX_ROWS = 100;

export function chunkRows<T>(rows: T[], maxBytes = MAX_BYTES, maxRows = MAX_ROWS): T[][] {
  const enc = new TextEncoder();
  const out: T[][] = [];
  let cur: T[] = [], size = 0;
  for (const r of rows) {
    const n = enc.encode(JSON.stringify(r)).length;
    if (cur.length && (size + n > maxBytes || cur.length >= maxRows)) { out.push(cur); cur = []; size = 0; }
    cur.push(r); size += n;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** สร้างบัตรรายงานทุกคนที่มีคะแนนในปี/ภาคนั้น */
export function buildAll(legacy: ReturnType<typeof readLegacy>, year: number, term: number): ImportRow[] {
  const byStudent = new Map<string, LegacyScore[]>();
  for (const sc of legacy.scores) {
    if (sc.year !== year || !sc.active) continue;
    byStudent.set(sc.studentId, [...(byStudent.get(sc.studentId) ?? []), sc]);
  }
  const out: ImportRow[] = [];
  for (const st of legacy.students) {
    const list = byStudent.get(st.id);
    if (!list) continue;
    if (!isKg(st.grade) && !list.some((x) => x.term === term)) continue;
    if (isKg(st.grade) && !list.some((x) => x.term <= term)) continue;
    out.push({ student_code: st.code, grade_level: st.grade, data: buildReport(st.grade, term, legacy.subjects, list) });
  }
  return out;
}

// ---------------------------------------------------------------------
// การแสดงผล
// ---------------------------------------------------------------------
export const termLabel = (year: number, term: number) => `ภาคเรียนที่ ${term} ปีการศึกษา ${year}`;
export const DEVELOPMENT_TONE: Record<string, "green" | "blue" | "amber" | "red"> = {
  "สูงกว่าเกณฑ์": "green", "ตามเกณฑ์": "blue", "เข้าใกล้เกณฑ์": "amber", "ควรพัฒนา": "amber",
};
/** รหัสสำหรับลิงก์ QR: ใส่ใน # เพื่อไม่ให้ส่งไปเซิร์ฟเวอร์หรือค้างในบันทึกเว็บ */
export const slipHash = (studentCode: string, code: string) => `#${studentCode}-${code}`;
export function parseSlipHash(hash: string): { studentCode: string; code: string } | null {
  const m = hash.replace(/^#/, "").match(/^([0-9A-Za-z]{1,20})-([0-9]{6})$/);
  return m ? { studentCode: m[1], code: m[2] } : null;
}
