// นำเข้าบันทึก PLC จากระบบเดิม (Google Sheet: ชีต PLC_RECORDS + PLC_MEMBERS)
// ไม่อ่านชีต USERS (มีรหัสผ่าน) · ไม่นำเข้าลายเซ็น (SIG_*) · รูป/แผน/PDF เดิมเก็บเป็นลิงก์ Google Drive
import { mapLegacy, plcHours, type LegacyRow } from "./plc.ts";
import { legacyDate, normalizeArea } from "./work.ts";

export const PLC_SHEETS = ["PLC_RECORDS", "PLC_MEMBERS"] as const;

const s = (v: unknown) => (v == null ? "" : String(v).trim());
const https = (v: unknown) => { const x = s(v); return /^https:\/\/\S+$/.test(x) ? x : null; };

/** เวลาจาก Excel: เศษของวัน (0.6667) หรือข้อความ 16:00 → "16:00" */
export function legacyTime(v: unknown): string | null {
  if (typeof v === "number" && v >= 0) {
    const mins = Math.round((v % 1) * 1440);
    if (mins <= 0 || mins >= 1440) return null;
    return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  }
  const m = s(v).match(/(\d{1,2})[:.](\d{2})/);
  return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
}

export type PlcImportItem = {
  legacy_id: string; legacy_type: string | null; act_date: string; start_time: string | null; end_time: string | null; hours: number | null;
  learning_area: string | null; group_name: string; title: string; topic_type: string; cycle_step: string | null; location: string | null;
  issue: string; cause: string; principle: string; activity: string; result: string; application: string; plan_check: Record<string, string>;
  model_name: string | null; subject_label: string | null; class_label: string | null; lesson_topic: string | null;
  plan_file: string | null; photos: string[]; video_url: string | null; legacy_pdf: string | null; created_at: string | null;
  /** ชื่อผู้บันทึกในไฟล์ (จับคู่ทะเบียนครูก่อนส่ง) */
  recorder: string | null;
  members: { name: string; role: string | null }[];
};
export type PlcParseResult = { items: PlcImportItem[]; skipped: number; members: number };

export function parseLegacyPlc(records: LegacyRow[], members: LegacyRow[]): PlcParseResult {
  // สมาชิกตามรหัสบันทึก · ระบบเดิมออกรหัสบันทึกซ้ำได้ — แยกชุดสมาชิกเมื่อเลข M เริ่มซ้ำ (ชุดที่ 1 ของบันทึกแรก ชุดที่ 2 ของบันทึกที่สอง)
  const byPlc = new Map<string, { seq: number; name: string; role: string | null }[][]>();
  let memberRows = 0;
  for (const m of members) {
    const id = s(m.PLC_ID), name = s(m.FULLNAME);
    if (!id || !name) continue;
    memberRows++;
    const seq = Number(s(m.MEMBER_ID).match(/-M(\d+)$/)?.[1] ?? 999);
    const gens = byPlc.get(id) ?? [[]];
    if (gens[gens.length - 1].some((x) => x.seq === seq && seq !== 999)) gens.push([]);
    gens[gens.length - 1].push({ seq, name, role: s(m.ROLE_NAME) || null });
    byPlc.set(id, gens);
  }
  const seen = new Map<string, number>();
  const items: PlcImportItem[] = [];
  let skipped = 0;
  for (const r of records) {
    const id = s(r.ID), date = legacyDate(r.ACT_DATE)?.slice(0, 10);
    if (!id || !date || !/^PLC-[123]$/.test(s(r.FORM_TYPE))) { if (id || date) skipped++; continue; }
    const nth = seen.get(id) ?? 0;
    seen.set(id, nth + 1);
    const gens = byPlc.get(id) ?? [[]];
    const mem = gens[Math.min(nth, gens.length - 1)];
    const mapped = mapLegacy(r);
    const start = legacyTime(r.START_TIME), end = legacyTime(r.END_TIME);
    const h = Number(r.HOURS);
    const topic = s(r.LESSON_TOPIC);
    items.push({
      ...mapped,
      legacy_id: nth ? `${id}-${nth + 1}` : id, legacy_type: s(r.FORM_TYPE), act_date: date, start_time: start, end_time: end && start && end > start ? end : null,
      hours: h > 0 && h <= 24 ? Math.round(h * 2) / 2 : plcHours(start, end),
      learning_area: normalizeArea(s(r.SUBJECT) || s(r.TEACH_SUBJECT)) || null,
      group_name: s(r.GROUP_NAME) || "-", title: topic || s(r.GROUP_NAME) || id, location: s(r.LOCATION) || null,
      model_name: s(r.TEACHER_NAME) || null, subject_label: s(r.TEACH_SUBJECT) || null, class_label: s(r.CLASSROOM) || null, lesson_topic: topic || null,
      plan_file: https(r.PLAN_FILE), photos: [r.IMG1, r.IMG2, r.IMG3, r.IMG4, r.IMG5, r.IMG6].map(https).filter((x): x is string => Boolean(x)),
      video_url: https(r.P3_YT_REFLECT) ?? https(r.P2_YT_OBSERVE), legacy_pdf: https(r.PDF_LINK),
      created_at: legacyDate(r.TIMESTAMP), recorder: s(r.CREATED_BY) || null,
      members: [...mem].sort((a, b) => a.seq - b.seq).map(({ name, role }) => ({ name, role })),
    });
  }
  return { items, skipped, members: memberRows };
}
