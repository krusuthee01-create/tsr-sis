// นำเข้าผลเลื่อนเงินเดือนจากระบบเดิม (Google Sheets: ชีต Teachers + Scores)
// อ่านเฉพาะคอลัมน์ที่ต้องใช้ตามชื่อหัวคอลัมน์ · ไม่อ่านคอลัมน์รหัสผ่าน เบอร์โทร หรือเลขประจำตัวประชาชนออกไปนอกฟังก์ชันนี้
import { nameKey, normalizeResult, rankFor, type SalaryResult } from "./salary.ts";

export type LegacyRow = {
  name: string; key: string; position: string; standing: string; rank: string | null;
  fiscal_year: number; round: number; old_salary: number; percent: number; new_salary: number;
  inc_amount: number; base_salary: number | null; result: SalaryResult;
};

export type LegacyParse = { rows: LegacyRow[]; issues: string[] };

function col(header: unknown[], ...names: string[]): number {
  const h = header.map((v) => String(v ?? "").trim().toLowerCase());
  for (const n of names) {
    const i = h.indexOf(n.toLowerCase());
    if (i >= 0) return i;
  }
  return -1;
}

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

/** เลขอ้างอิงครูในระบบเดิมใช้จับคู่ภายในไฟล์เท่านั้น (ไม่ส่งออก) */
const idOf = (v: unknown) => String(v ?? "").trim().replace(/\.0+$/, "");

export function parseLegacy(teachers: unknown[][] | null, scores: unknown[][] | null): LegacyParse {
  const issues: string[] = [];
  if (!teachers || !scores) return { rows: [], issues: ["ไม่พบชีต Teachers และ Scores ในไฟล์ (ต้องเป็นไฟล์จากระบบแจ้งผลเลื่อนเงินเดือนเดิม)"] };
  const th = teachers.findIndex((r) => r && col(r, "ID") >= 0 && col(r, "Name") >= 0);
  const sh = scores.findIndex((r) => r && col(r, "ID") >= 0 && col(r, "OldSalary") >= 0);
  if (th < 0 || sh < 0) return { rows: [], issues: ["หัวคอลัมน์ไม่ตรงกับระบบเดิม (ต้องมี ID, Name ในชีต Teachers และ ID, Year, Round, OldSalary ในชีต Scores)"] };

  const T = teachers[th];
  const tId = col(T, "ID"), tName = col(T, "Name"), tPos = col(T, "Position"), tStand = col(T, "Standing");
  const people = new Map<string, { name: string; position: string; standing: string }>();
  for (const r of teachers.slice(th + 1)) {
    if (!r) continue;
    const id = idOf(r[tId]);
    const name = String(r[tName] ?? "").trim();
    if (!id || !name) continue;
    people.set(id, { name, position: tPos >= 0 ? String(r[tPos] ?? "").trim() : "", standing: tStand >= 0 ? String(r[tStand] ?? "").trim() : "" });
  }

  const S = scores[sh];
  const c = {
    id: col(S, "ID"), year: col(S, "Year"), round: col(S, "Round"), old: col(S, "OldSalary"), pct: col(S, "Percent"),
    next: col(S, "NewSalary"), result: col(S, "Result"), base: col(S, "BaseSalary"), inc: col(S, "IncAmount"),
  };
  const rows: LegacyRow[] = [];
  let orphan = 0;
  const seen = new Set<string>();
  scores.slice(sh + 1).forEach((r, i) => {
    if (!r || !idOf(r[c.id])) return;
    const line = sh + i + 2;
    const p = people.get(idOf(r[c.id]));
    if (!p) { orphan++; return; }
    const fy = num(r[c.year]), rd = num(r[c.round]), old = num(r[c.old]), pct = num(r[c.pct]), next = num(r[c.next]);
    let inc = c.inc >= 0 ? num(r[c.inc]) : null;
    if (inc == null && old != null && next != null) inc = next - old;
    const result = normalizeResult(r[c.result]);
    if (!fy || !rd || ![1, 2].includes(rd) || !old || pct == null || !next || inc == null) {
      issues.push(`แถว ${line} (${p.name}): ข้อมูลตัวเลขไม่ครบ — ข้าม`);
      return;
    }
    if (!result) { issues.push(`แถว ${line} (${p.name}): ไม่รู้จักระดับผล "${String(r[c.result] ?? "")}" — ข้าม`); return; }
    if (Math.abs(next - old - inc) > 0.001) { issues.push(`แถว ${line} (${p.name}): เงินเดือนใหม่ ≠ เดิม + ที่ได้เลื่อน — ข้าม`); return; }
    const k = `${idOf(r[c.id])}|${fy}|${rd}`;
    if (seen.has(k)) { issues.push(`แถว ${line} (${p.name}): ซ้ำในรอบ ${fy} ครั้งที่ ${rd} — ใช้แถวแรก`); return; }
    seen.add(k);
    rows.push({
      name: p.name, key: nameKey(p.name), position: p.position, standing: p.standing, rank: rankFor(p.position, p.standing),
      fiscal_year: fy, round: rd, old_salary: old, percent: pct, new_salary: next, inc_amount: inc,
      base_salary: c.base >= 0 ? num(r[c.base]) : null, result,
    });
  });
  if (orphan) issues.push(`${orphan} แถวในชีต Scores ไม่มีครูคนนั้นในชีต Teachers — ข้าม`);
  return { rows, issues };
}
