// ระบบส่งงานและประเมิน วPA (ระยะที่ 5) — ค่าคงที่และการคำนวณที่ใช้ทั้งฝั่งเซิร์ฟเวอร์และเบราว์เซอร์
// กติกาเดียวกับฐานข้อมูล (0029_pa.sql): ส่วนที่ 1 = ผลรวมระดับ 15 ข้อ · ผ่าน = กรรมการทุกคน ≥ 70 และเฉลี่ย ≥ 70

export const PA_COLOR = "#1E3A8A";
export const PASS_SCORE = 70;

export const ROUNDS = ["PA1", "PA2", "PA3"] as const;
export type Round = (typeof ROUNDS)[number];
export const isRound = (r: unknown): r is Round => typeof r === "string" && (ROUNDS as readonly string[]).includes(r);

export const ROUND_INFO: Record<Round, { short: string; title: string; hint: string }> = {
  PA1: { short: "ข้อตกลง", title: "แบบข้อตกลงในการพัฒนางาน", hint: "ส่งต้นปีงบประมาณ" },
  PA2: { short: "รายงานผล", title: "รายงานผลการปฏิบัติงานและประเด็นท้าทาย", hint: "ให้คณะกรรมการประเมิน" },
  PA3: { short: "สรุปผล", title: "รายงานสรุปผลการประเมินการพัฒนางานตามข้อตกลง", hint: "ฉบับลงนามหลังประเมิน" },
};

export const SUB_STATUS = {
  submitted: { label: "รอตรวจ", tone: "amber" },
  acknowledged: { label: "รับทราบแล้ว", tone: "green" },
  returned: { label: "ส่งกลับแก้ไข", tone: "red" },
} as const;
export type SubStatus = keyof typeof SUB_STATUS;
export const isSubStatus = (s: unknown): s is SubStatus => typeof s === "string" && s in SUB_STATUS;

export const LEARNING_AREAS = [
  "ผู้บริหาร", "ปฐมวัย", "ภาษาไทย", "คณิตศาสตร์", "วิทยาศาสตร์และเทคโนโลยี", "สังคมศึกษา ศาสนา และวัฒนธรรม",
  "สุขศึกษาและพลศึกษา", "ศิลปะ", "การงานอาชีพ", "ภาษาต่างประเทศ",
];

// ---------------------------------------------------------------------
// แบบ PA2 (ก.ค.ศ.) — 15 ตัวชี้วัด 3 ด้าน
// ---------------------------------------------------------------------
export type RubricItem = { id: string; code: string; title: string };
export type RubricDomain = { id: string; title: string; items: RubricItem[] };

const it = (code: string, title: string): RubricItem => ({ id: code.replace(".", "_"), code, title });

export const PA2_RUBRIC: RubricDomain[] = [
  {
    id: "d1", title: "ด้านที่ 1 การจัดการเรียนรู้",
    items: [
      it("1.1", "สร้างและหรือพัฒนาหลักสูตร"),
      it("1.2", "ออกแบบการจัดการเรียนรู้"),
      it("1.3", "จัดกิจกรรมการเรียนรู้"),
      it("1.4", "สร้างและหรือพัฒนาสื่อ นวัตกรรม เทคโนโลยีและแหล่งเรียนรู้"),
      it("1.5", "วัดและประเมินผลการเรียนรู้"),
      it("1.6", "ศึกษา วิเคราะห์ และสังเคราะห์ เพื่อแก้ไขปัญหาหรือพัฒนาการเรียนรู้"),
      it("1.7", "จัดบรรยากาศที่ส่งเสริมและพัฒนาผู้เรียน"),
      it("1.8", "อบรมและพัฒนาคุณลักษณะที่ดีของผู้เรียน"),
    ],
  },
  {
    id: "d2", title: "ด้านที่ 2 การส่งเสริมและสนับสนุนการจัดการเรียนรู้",
    items: [
      it("2.1", "จัดทำข้อมูลสารสนเทศของผู้เรียนและรายวิชา"),
      it("2.2", "ดำเนินการตามระบบดูแลช่วยเหลือผู้เรียน"),
      it("2.3", "ปฏิบัติงานวิชาการ และงานอื่น ๆ ของสถานศึกษา"),
      it("2.4", "ประสานความร่วมมือกับผู้ปกครอง ภาคีเครือข่าย และหรือสถานประกอบการ"),
    ],
  },
  {
    id: "d3", title: "ด้านที่ 3 การพัฒนาตนเองและวิชาชีพ",
    items: [
      it("3.1", "พัฒนาตนเองอย่างเป็นระบบและต่อเนื่อง"),
      it("3.2", "มีส่วนร่วมในการแลกเปลี่ยนเรียนรู้ทางวิชาชีพ"),
      it("3.3", "นำความรู้ ความสามารถ ทักษะที่ได้จากการพัฒนาตนเองและวิชาชีพมาใช้ในการพัฒนาการจัดการเรียนรู้"),
    ],
  },
];
export const PA2_ITEM_IDS = PA2_RUBRIC.flatMap((d) => d.items.map((i) => i.id));

export const LEVEL_LABELS: Record<number, string> = {
  1: "ต่ำกว่าระดับที่คาดหวังมาก",
  2: "ต่ำกว่าระดับที่คาดหวัง",
  3: "ตามระดับที่คาดหวัง",
  4: "สูงกว่าระดับที่คาดหวัง",
};

export const PART2_MAX = { method: 20, quant: 10, qual: 10 } as const;

export type ScoreInput = {
  workload_ok: boolean | null;
  items: Record<string, number>;
  method: number | null;
  quant: number | null;
  qual: number | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** คะแนนระหว่างกรอก: ส่วนที่ 1/2/รวม และสิ่งที่ยังขาด (ข้อความภาษาไทย) */
export function scoreOf(s: ScoreInput) {
  let part1 = 0, answered = 0;
  for (const id of PA2_ITEM_IDS) {
    const v = s.items[id];
    if (Number.isInteger(v) && v >= 1 && v <= 4) { part1 += v; answered++; }
  }
  const inRange = (v: number | null, max: number) => v !== null && Number.isFinite(v) && v >= 0 && v <= max;
  const part2 = r2((s.method ?? 0) + (s.quant ?? 0) + (s.qual ?? 0));
  const missing: string[] = [];
  if (s.workload_ok === null) missing.push("ภาระงานตามที่ ก.ค.ศ. กำหนด");
  if (answered < PA2_ITEM_IDS.length) missing.push(`ระดับรายข้อ (${answered}/${PA2_ITEM_IDS.length})`);
  if (!inRange(s.method, PART2_MAX.method)) missing.push("วิธีดำเนินการ (0–20)");
  if (!inRange(s.quant, PART2_MAX.quant)) missing.push("ผลลัพธ์เชิงปริมาณ (0–10)");
  if (!inRange(s.qual, PART2_MAX.qual)) missing.push("ผลลัพธ์เชิงคุณภาพ (0–10)");
  return { part1, part2, total: r2(part1 + part2), answered, missing };
}

/** ผลสรุปจากคะแนนรวมของกรรมการ (ต้องครบ 3 ท่าน) */
export function resultOf(totals: (number | null | undefined)[]): { avg: number; passed: boolean } | null {
  const t = totals.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  if (t.length < 3) return null;
  const avg = r2(t.reduce((a, b) => a + b, 0) / t.length);
  return { avg, passed: Math.min(...t) >= PASS_SCORE && avg >= PASS_SCORE };
}

// ---------------------------------------------------------------------
// วิทยฐานะ → ระดับการปฏิบัติที่คาดหวัง
// ---------------------------------------------------------------------
export function expectedLevel(academicRank: string | null | undefined, position?: string | null) {
  const s = `${academicRank ?? ""} ${position ?? ""}`;
  if (s.includes("เชี่ยวชาญพิเศษ")) return { rank: "วิทยฐานะครูเชี่ยวชาญพิเศษ", level: "สร้างการเปลี่ยนแปลง" };
  if (s.includes("เชี่ยวชาญ")) return { rank: "วิทยฐานะครูเชี่ยวชาญ", level: "คิดค้น ปรับเปลี่ยน" };
  if (s.includes("ชำนาญการพิเศษ")) return { rank: "วิทยฐานะครูชำนาญการพิเศษ", level: "ริเริ่ม พัฒนา" };
  if (s.includes("ชำนาญการ")) return { rank: "วิทยฐานะครูชำนาญการ", level: "แก้ไขปัญหา" };
  return { rank: "ตำแหน่งครู (ยังไม่มีวิทยฐานะ)", level: "ปรับประยุกต์" };
}

// ---------------------------------------------------------------------
// ปีงบประมาณ และกำหนดการเปิด–ปิดรับ
// ---------------------------------------------------------------------
/** ปีงบประมาณ พ.ศ. ของวันที่ ISO (เริ่ม 1 ต.ค.) */
export function fiscalYearOf(iso: string): number {
  const [y, m] = iso.split("-").map(Number);
  return y + 543 + (m >= 10 ? 1 : 0);
}

export type RoundMode = "open" | "closed" | "auto";
export type PaSettings = {
  year: number; is_current: boolean; is_open: boolean;
  pa1_mode: RoundMode; pa1_start: string | null; pa1_end: string | null;
  pa2_mode: RoundMode; pa2_start: string | null; pa2_end: string | null;
  pa3_mode: RoundMode; pa3_start: string | null; pa3_end: string | null;
};

export const MODE_LABELS: Record<RoundMode, string> = {
  open: "เปิดรับตลอด",
  closed: "ปิดรับ",
  auto: "เปิด–ปิดตามวันที่",
};

const TH_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const dTH = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${TH_SHORT[m - 1]} ${String(y + 543).slice(2)}`; };

/** สถานะรอบ — ตรงกับ pa_round_closed() ในฐานข้อมูล */
export function roundStatus(s: PaSettings | null | undefined, round: Round, today: string): { open: boolean; reason: string; range: string } {
  if (!s) return { open: false, reason: "ยังไม่ได้ตั้งค่ากำหนดการ", range: "" };
  const k = round.toLowerCase() as "pa1" | "pa2" | "pa3";
  const mode = s[`${k}_mode`], start = s[`${k}_start`], end = s[`${k}_end`];
  const range = start || end ? `${start ? dTH(start) : "ไม่ระบุ"} – ${end ? dTH(end) : "ไม่ระบุ"}` : "";
  if (!s.is_open) return { open: false, reason: "ปิดระบบรับงานชั่วคราว", range };
  if (mode === "closed") return { open: false, reason: "ปิดรับ", range };
  if (mode === "auto") {
    if (start && today < start) return { open: false, reason: `เปิดรับ ${dTH(start)}`, range };
    if (end && today > end) return { open: false, reason: `หมดเขต ${dTH(end)}`, range };
  }
  return { open: true, reason: range ? `เปิดรับ ${range}` : "เปิดรับ", range };
}

// ---------------------------------------------------------------------
// ความก้าวหน้าของครู 1 คน (stepper)
// ---------------------------------------------------------------------
export type StepState = "done" | "active" | "todo";
export function progressOf(rounds: Set<Round>, scored: number, result: { passed: boolean } | null) {
  const pa1: StepState = rounds.has("PA1") ? "done" : "active";
  const pa2: StepState = result ? "done" : rounds.has("PA2") ? "active" : rounds.has("PA1") ? "active" : "todo";
  const pa3: StepState = result && rounds.has("PA3") ? "done" : result ? "active" : "todo";
  const pa2Text = result ? "ประเมินแล้ว" : rounds.has("PA2") ? (scored ? `กรรมการประเมินแล้ว ${scored}/3` : "รอคณะกรรมการประเมิน") : "ยังไม่ส่งรายงาน";
  const pa3Text = result ? (result.passed ? "ผ่านเกณฑ์" : "ไม่ผ่านเกณฑ์") + (rounds.has("PA3") ? " · ส่งแล้ว" : " · พิมพ์ใบสรุปได้") : "รอผลการประเมิน";
  return [
    { round: "PA1" as Round, state: pa1, text: rounds.has("PA1") ? "ส่งแล้ว" : "ยังไม่ส่ง" },
    { round: "PA2" as Round, state: pa2, text: pa2Text },
    { round: "PA3" as Round, state: pa3, text: pa3Text },
  ];
}

export const SLOT_LABELS: Record<number, string> = {
  1: "ประธานกรรมการ (ผอ.)",
  2: "กรรมการคนที่ 2",
  3: "กรรมการคนที่ 3",
};

export const fmt2 = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) ? n.toFixed(2) : "–");
