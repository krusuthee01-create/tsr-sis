// แปลงไฟล์ Excel ของระบบ วPA เดิม (Google Sheets) เป็นรายการนำเข้า — ฟังก์ชันล้วน ทดสอบได้
// อ่านเฉพาะชีต Submissions, Evaluations, Settings และคอลัมน์ id/name/position ของ Teachers
// ไม่อ่านคอลัมน์ password ของ Teachers และแถว adminPassword ของ Settings เด็ดขาด
import { isRound, type Round } from "./pa.ts";
import { legacyDate } from "./legacy-import.ts";

export const PA_SHEETS = ["Submissions", "Evaluations", "Settings", "Teachers"] as const;

export type PaLegacySubmission = {
  legacy_id: string; owner: string; year: number; round: Round; title: string; learning_area: string | null;
  url: string; file_name: string | null; created_at: string | null; acknowledged: boolean;
};
export type PaLegacyEvaluation = {
  owner: string; year: number; at: string | null;
  members: { slot: number; name: string; total: number }[];
  legacy_result: string | null; legacy_avg: number | null;
};
export type PaLegacySettings = {
  year: number; is_open: boolean;
  pa1_mode: string; pa1_start: string | null; pa1_end: string | null;
  pa2_mode: string; pa2_start: string | null; pa2_end: string | null;
  pa3_mode: string; pa3_start: string | null; pa3_end: string | null;
};
export type PaParseResult = {
  submissions: PaLegacySubmission[];
  evaluations: PaLegacyEvaluation[];
  settings: PaLegacySettings | null;
  /** ตำแหน่งของครูจากชีต Teachers (ชื่อ → ตำแหน่ง) ใช้ช่วยจับคู่ */
  positions: Record<string, string>;
  skipped: { badSubmissions: number; unlinkedEvaluations: number; incompleteEvaluations: number };
};

/** ข้อมูลที่ส่งให้ pa_import() หลังจับคู่ชื่อกับทะเบียนบุคลากรแล้ว */
export type PaImportPayload = {
  settings: PaLegacySettings | null;
  members: { year: number; staff_id: string; learning_area: string | null }[];
  submissions: (Omit<PaLegacySubmission, "owner"> & { staff_id: string })[];
  evaluations: { year: number; staff_id: string; at: string | null; members: { slot: number; staff_id: string | null; name: string; total: number }[] }[];
};

type Row = Record<string, unknown>;
const str = (v: unknown) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
const num = (v: unknown) => { const s = str(v); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };

/** วันเวลาจากเซลล์ (ตัวเลข Excel หรือ "YYYY-MM-DD HH:mm:ss") → ISO เวลาไทย */
export function legacyDateTime(v: unknown): string | null {
  if (typeof v === "number" && v > 0) {
    const ms = Date.UTC(1899, 11, 30) + Math.round(v * 86400000);
    const d = new Date(ms);
    let y = d.getUTCFullYear();
    if (y > 2400) y -= 543;
    const p = (n: number) => String(n).padStart(2, "0");
    return `${y}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:00+07:00`;
  }
  const s = str(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) { const y = Number(m[1]); return `${y > 2400 ? y - 543 : y}-${m[2]}-${m[3]}T${(m[4] ?? "0").padStart(2, "0")}:${m[5] ?? "00"}:00+07:00`; }
  const d = legacyDate(v);
  return d ? `${d}T00:00:00+07:00` : null;
}

const mode = (v: unknown) => { const s = str(v).toLowerCase(); return s === "closed" || s === "auto" ? s : "open"; };

export function parsePa(sheet: (name: string) => Row[]): PaParseResult {
  // Teachers: อ่านเฉพาะ id, name, position (ไม่แตะคอลัมน์ password)
  const teacherName = new Map<string, string>();
  const positions: Record<string, string> = {};
  for (const t of sheet("Teachers")) {
    const id = str(t.id), name = str(t.name), position = str(t.position);
    if (id && name) teacherName.set(id, name);
    if (name && position) positions[name] = position;
  }

  const skipped = { badSubmissions: 0, unlinkedEvaluations: 0, incompleteEvaluations: 0 };
  const submissions: PaLegacySubmission[] = [];
  const byId = new Map<string, PaLegacySubmission>();
  for (const r of sheet("Submissions")) {
    const id = str(r.id);
    const owner = str(r.name) || teacherName.get(str(r.teacherId)) || "";
    const year = num(r.year);
    const round = str(r.round).toUpperCase().replace(/\s+/g, "");
    const url = [str(r.fileUrl), str(r.externalLink)].find((u) => /^https:\/\//i.test(u)) ?? "";
    if (!id || !owner || !year || year < 2500 || year > 2700 || !isRound(round) || !url) { if (id || owner) skipped.badSubmissions++; continue; }
    const st = str(r.status);
    const s: PaLegacySubmission = {
      legacy_id: `pa:${id}`, owner, year, round, title: str(r.docType) || `เอกสาร ${round}`, learning_area: str(r.subject) || null,
      url, file_name: str(r.file) || null, created_at: legacyDateTime(r.date),
      acknowledged: st === "รับทราบ" || st === "ประเมินแล้ว",
    };
    submissions.push(s);
    byId.set(id, s);
  }

  const evaluations: PaLegacyEvaluation[] = [];
  const seen = new Set<string>();
  for (const e of sheet("Evaluations")) {
    const sub = byId.get(str(e.subId));
    const owner = sub?.owner || str(e.teacherName);
    const year = sub?.year ?? num(e.year);
    if (!owner || !year) { skipped.unlinkedEvaluations++; continue; }
    const members = [1, 2, 3].map((slot) => ({ slot, name: str(e[`comm${slot}Name`]), total: num(e[`comm${slot}Score`]) }))
      .filter((m): m is { slot: number; name: string; total: number } => Boolean(m.name) && m.total !== null && m.total >= 0 && m.total <= 100);
    if (members.length < 3) { skipped.incompleteEvaluations++; continue; }
    const key = `${owner}|${year}`;
    if (seen.has(key)) continue; // ผลซ้ำของคนเดียวกันในปีเดียวกัน ใช้รายการแรก
    seen.add(key);
    evaluations.push({ owner, year, at: legacyDateTime(e.timestamp), members, legacy_result: str(e.result) || null, legacy_avg: num(e.avgScore) });
  }

  // Settings: เก็บเป็นคีย์-ค่า ข้าม adminPassword
  const kv = new Map<string, unknown>();
  for (const r of sheet("Settings")) {
    const k = str(r.Key);
    if (!k || /password/i.test(k)) continue;
    kv.set(k, r.Value);
  }
  const cy = num(kv.get("currentYear"));
  const settings: PaLegacySettings | null = cy && cy >= 2500 && cy <= 2700 ? {
    year: cy, is_open: !["false", "0", "no"].includes(str(kv.get("isOpen")).toLowerCase()),
    pa1_mode: mode(kv.get("pa1Mode")), pa1_start: legacyDate(kv.get("pa1Start")), pa1_end: legacyDate(kv.get("pa1End")),
    pa2_mode: mode(kv.get("pa2Mode")), pa2_start: legacyDate(kv.get("pa2Start")), pa2_end: legacyDate(kv.get("pa2End")),
    pa3_mode: mode(kv.get("pa3Mode")), pa3_start: legacyDate(kv.get("pa3Start")), pa3_end: legacyDate(kv.get("pa3End")),
  } : null;

  return { submissions, evaluations, settings, positions, skipped };
}

/** แถวของชีตเป็นออบเจ็กต์ตามหัวคอลัมน์ — ทิ้งคอลัมน์รหัสผ่านตั้งแต่ตอนอ่าน */
export function paRows(rows: unknown[][] | null): Row[] {
  if (!rows?.length) return [];
  const head = (rows[0] as unknown[]).map((h) => str(h));
  const keep = head.map((h) => Boolean(h) && !/password|รหัสผ่าน/i.test(h));
  return rows.slice(1).map((r) => {
    const o: Row = {};
    head.forEach((h, i) => { if (keep[i]) o[h] = (r as unknown[])[i]; });
    return o;
  });
}
