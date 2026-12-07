// แปลงไฟล์ Excel ของระบบนิเทศเดิม (Google Sheets) เป็นรายการนำเข้า — ฟังก์ชันล้วน ทดสอบได้
// อ่านเฉพาะชีต Bookings, Evaluations, Submissions, TeachingPhotos — ไม่อ่านชีต Users/Sessions/AuditLogs (มีรหัสผ่าน/ข้อมูลเข้าสู่ระบบ)
import { formQuestions, scoreSummary, type Question } from "./supervision.ts";
import { legacyDate, normalizeArea, type LegacyRow } from "./work.ts";

export const SUP_SHEETS = ["Bookings", "Evaluations", "Submissions", "TeachingPhotos"] as const;

export type SupLegacyFile = { kind: "plan" | "media" | "other" | "photo"; url: string; name: string };
export type SupLegacyEval = {
  questions: Question[]; scores: Record<string, number>; sections: { topic: string; score: number; max: number; percent: number | null }[];
  raw_score: number; max_score: number; percent: number | null; rating: string | null;
  strengths: string | null; improvements: string | null; suggestions: string | null;
  supervisor_name: string | null; status: "published" | "draft"; published_at: string | null; legacy_format: boolean;
};
export type SupLegacyItem = {
  legacy_id: string; owner: string; teacher_code: string; year: number | null; term: number | null; obs_date: string;
  period: number | null; start_time: string | null; end_time: string | null;
  room_label: string; subject_label: string; learning_area: string | null; topic: string | null;
  status: "pending" | "confirmed" | "completed"; supervisor_name: string | null; admin_note: string | null;
  video_url: string | null; doc_note: string | null; files: SupLegacyFile[]; evaluation: SupLegacyEval | null; created_at: string | null;
  /** แหล่งที่มาของการนิเทศ: จากการจอง หรือผลประเมินรูปแบบเก่าที่ไม่มีการจอง */
  source: "booking" | "evaluation";
};
export type SupParseResult = {
  items: SupLegacyItem[];
  skipped: { cancelled: number; deleted: number; badRows: number };
  /** เอกสาร/อัลบั้มที่ไม่ระบุการจอง แต่จับคู่กับการนิเทศของครูคนเดียวกันที่วันใกล้ที่สุดได้ */
  guessed: { what: string; owner: string; date: string; to: string }[];
  /** จับคู่ไม่ได้ — ไม่นำเข้า */
  unlinked: { what: string; owner: string; date: string }[];
};

const str = (v: unknown) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
const text = (v: unknown) => { const t = v == null ? "" : String(v).trim(); return t && t !== "-" ? t : null; };
const day = (v: unknown) => legacyDate(v)?.slice(0, 10) ?? null;
const urls = (v: unknown) => (v == null ? [] : String(v).match(/https?:\/\/[^\s,"'\]]+/gi) ?? []);
const driveId = (u: string) => u.match(/\/d\/([\w-]{10,})/)?.[1] ?? u.match(/[?&]id=([\w-]{10,})/)?.[1] ?? null;
const isVideo = (u: string) => /^https:\/\/(www\.)?(youtube\.com|youtu\.be|m\.youtube\.com|drive\.google\.com)\//i.test(u);
const json = (v: unknown): unknown => { try { return JSON.parse(String(v ?? "")); } catch { return null; } };
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const daysBetween = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;

/** เวลาจากเซลล์ Excel (เศษของวัน) — รับเฉพาะ 07:00–17:59 (ค่าอื่นในระบบเดิมเป็นค่าผิด) */
export function legacyTime(v: unknown): string | null {
  let mins: number | null = null;
  if (typeof v === "number" && Number.isFinite(v)) mins = Math.round((((v % 1) + 1) % 1) * 1440);
  else { const m = str(v).match(/(\d{1,2}):(\d{2})/); if (m) mins = +m[1] * 60 + +m[2]; }
  if (mins === null || mins < 7 * 60 || mins >= 18 * 60) return null;
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

/** ผลประเมินเดิม → ชุดคำถาม (รหัส ด้าน.ข้อ) + คะแนน — รองรับทั้งแบบมี QuestionSnapshotJSON และแบบเก่า (มีแต่ ChecklistJSON) */
export function legacyEvaluation(row: LegacyRow): SupLegacyEval | null {
  const checklist = json(row.ChecklistJSON);
  if (!Array.isArray(checklist) || !checklist.length) return null;
  const snap = json(row.QuestionSnapshotJSON);
  const base = (Array.isArray(snap) && snap.length ? snap : checklist) as { id?: string; topic?: string; sub?: string }[];
  const topics: string[] = [];
  const items: { topic: string; subs: string[] }[] = [];
  for (const q of base) {
    const t = str(q.topic) || "ไม่ระบุด้าน";
    if (!topics.includes(t)) { topics.push(t); items.push({ topic: t, subs: [] }); }
    items[topics.indexOf(t)].subs.push(str(q.sub) || "-");
  }
  const questions = formQuestions(items);
  // จับคู่รหัสเดิม → รหัสใหม่ตามลำดับ (ลำดับใน snapshot/checklist เดิม)
  const order: string[] = [];
  const counter = new Map<string, number>();
  for (const q of base) {
    const t = str(q.topic) || "ไม่ระบุด้าน";
    const n = (counter.get(t) ?? 0) + 1; counter.set(t, n);
    order.push(`${topics.indexOf(t) + 1}.${n}`);
  }
  const byOld = new Map<string, string>();
  base.forEach((q, i) => { if (q.id) byOld.set(String(q.id), order[i]); });
  const scores: Record<string, number> = {};
  (checklist as { id?: string; score?: unknown }[]).forEach((c, i) => {
    const id = (c.id && byOld.get(String(c.id))) || (base === checklist || !c.id ? order[i] : undefined);
    const s = Math.round(Number(c.score));
    if (id && s >= 1 && s <= 5) scores[id] = s;
  });
  const sum = scoreSummary(questions, scores);
  const legacy = !(Array.isArray(snap) && snap.length);
  return {
    questions, scores, sections: sum.sections, raw_score: sum.raw, max_score: sum.max, percent: sum.percent,
    rating: text(row.Rating) ?? sum.rating, strengths: text(row.Strengths), improvements: text(row.Improvements), suggestions: text(row.Suggestions),
    supervisor_name: str(row.Evaluator) || null, status: str(row.Status).toUpperCase() === "DRAFT" ? "draft" : "published",
    published_at: legacyDate(row.PublishedAt) ?? legacyDate(row.Timestamp), legacy_format: legacy,
  };
}

/**
 * รวมทุกชีตเป็นรายการนิเทศ: การจอง (ไม่รวมที่ยกเลิก/ลบ) + ผลประเมินรูปแบบเก่าที่ไม่มีการจอง (สร้างเป็นรายการนิเทศแล้ว)
 * เอกสาร/อัลบั้มที่ไม่ระบุการจอง → ผูกกับการนิเทศของครูคนเดียวกันที่วันใกล้ที่สุด (ไม่เกิน 60 วัน)
 */
export function parseSupervision(sheet: (name: string) => LegacyRow[]): SupParseResult {
  const bookings = sheet("Bookings"), evals = sheet("Evaluations"), subs = sheet("Submissions"), photos = sheet("TeachingPhotos");
  const result: SupParseResult = { items: [], skipped: { cancelled: 0, deleted: 0, badRows: 0 }, guessed: [], unlinked: [] };

  // รหัสครู → ชื่อ และรหัสผู้นิเทศ → ชื่อ (จากข้อมูลในชีตเอง ไม่อ่านชีต Users)
  const teacherName = new Map<string, string>();
  for (const r of [...bookings, ...subs, ...photos]) if (str(r.TeacherID) && str(r.TeacherName)) teacherName.set(str(r.TeacherID), str(r.TeacherName));
  const supName = new Map<string, string>();
  for (const e of evals) if (str(e.SupervisorID) && str(e.Evaluator)) supName.set(str(e.SupervisorID), str(e.Evaluator));
  for (const s of subs) if (str(s.AssignedSupervisorID) && str(s.AssignedSupervisorName)) supName.set(str(s.AssignedSupervisorID), str(s.AssignedSupervisorName));

  const evalByBooking = new Map<string, LegacyRow>();
  for (const e of evals) if (str(e.BookingID)) evalByBooking.set(str(e.BookingID), e);

  const byId = new Map<string, SupLegacyItem>();
  for (const b of bookings) {
    const id = str(b.BookingID), st = str(b.Status).toUpperCase();
    if (!id) continue;
    if (st === "CANCELLED") { result.skipped.cancelled++; continue; }
    if (st === "DELETED" || str(b.DeletedAt)) { result.skipped.deleted++; continue; }
    const date = day(b.Date), owner = str(b.TeacherName) || teacherName.get(str(b.TeacherID)) || "";
    if (!date || !owner) { result.skipped.badRows++; continue; }
    const ev = evalByBooking.get(id);
    const evaluation = ev ? legacyEvaluation(ev) : null;
    const period = num(b.Period);
    const start = legacyTime(b.Time);
    const area = normalizeArea(text(b.Department)) ?? text(b.Department);
    const code = str(b.SubjectCode);
    const subjectName = str(ev?.Subject) || area || "";
    const year = num(b.AcademicYear), term = num(b.Term);
    const item: SupLegacyItem = {
      legacy_id: `sup:${id}`, owner, teacher_code: str(b.TeacherID), year: year && year > 2400 ? year : null, term: term === 1 || term === 2 ? term : null,
      obs_date: date, period: period !== null && period >= 0 && period <= 12 ? Math.round(period) : null,
      start_time: start, end_time: null, room_label: str(b.Room) || "ไม่ระบุ",
      subject_label: [code, subjectName].filter(Boolean).join(" ") || "ไม่ระบุ", learning_area: area, topic: text(b.Subject),
      status: st === "COMPLETED" || evaluation ? "completed" : st === "PENDING" ? "pending" : "confirmed",
      supervisor_name: supName.get(str(b.SupervisorID)) ?? evaluation?.supervisor_name ?? null,
      admin_note: text(b.AdminNote), video_url: null, doc_note: null, files: [], evaluation, created_at: legacyDate(b.Timestamp), source: "booking",
    };
    result.items.push(item); byId.set(id, item);
  }

  // ผลประเมินที่ไม่ผูกการจอง (รูปแบบเก่า) → สร้างรายการนิเทศที่นิเทศแล้ว
  for (const e of evals) {
    if (str(e.BookingID) && byId.has(str(e.BookingID))) continue;
    if (str(e.BookingID)) { result.skipped.badRows++; continue; }  // ผลของการจองที่ถูกลบ
    const evaluation = legacyEvaluation(e);
    const date = day(e.Timestamp), owner = teacherName.get(str(e.TeacherID)) ?? "";
    if (!evaluation || !date || !owner) { result.skipped.badRows++; continue; }
    result.items.push({
      legacy_id: `sup:${str(e.EvalID)}`, owner, teacher_code: str(e.TeacherID), year: null, term: null, obs_date: date,
      period: null, start_time: null, end_time: null, room_label: "ไม่ระบุ", subject_label: str(e.Subject) || "ไม่ระบุ", learning_area: null, topic: null,
      status: "completed", supervisor_name: evaluation.supervisor_name, admin_note: null, video_url: null, doc_note: null, files: [], evaluation,
      created_at: legacyDate(e.Timestamp), source: "evaluation",
    });
  }

  // ผูกเอกสาร/ภาพกับรายการ: ตามรหัสการจอง หรือรายการของครูคนเดียวกันที่วันใกล้ที่สุด
  const attach = (what: string, row: LegacyRow, apply: (it: SupLegacyItem) => void) => {
    const direct = byId.get(str(row.BookingID));
    if (direct) return apply(direct);
    const code = str(row.TeacherID), date = day(row.Timestamp) ?? "";
    const owner = str(row.TeacherName) || teacherName.get(code) || code;
    const cands = result.items.filter((it) => it.teacher_code === code && date)
      .map((it) => ({ it, d: daysBetween(it.obs_date, date) })).filter((c) => c.d <= 60).sort((a, b) => a.d - b.d);
    if (!cands.length) return void result.unlinked.push({ what, owner, date });
    result.guessed.push({ what, owner, date, to: `${cands[0].it.obs_date} ${cands[0].it.subject_label}` });
    apply(cands[0].it);
  };

  // ส่งเอกสาร: ใช้ฉบับล่าสุดของแต่ละการจอง
  for (const s of subs) {
    if (s.IsLatest === false || str(s.IsLatest).toUpperCase() === "FALSE") continue;
    attach("เอกสารประกอบการนิเทศ", s, (it) => {
      const add = (kind: SupLegacyFile["kind"], label: string, list: string[]) =>
        list.forEach((u, i) => { if (!it.files.some((f) => f.url === u)) it.files.push({ kind, url: u, name: list.length > 1 ? `${label} ${i + 1}` : label }); });
      add("plan", "แผนการจัดการเรียนรู้ (ระบบเดิม)", urls(s.PlanLink));
      add("media", "สื่อการสอน (ระบบเดิม)", urls(s.MediaLink));
      add("other", "เอกสารเพิ่มเติม (ระบบเดิม)", urls(s.OtherLinksJSON));
      const vids = urls(s.VideoLink);
      const v = vids.find(isVideo) ?? null;
      if (v && !it.video_url) it.video_url = v;
      add("media", "ลิงก์ประกอบการสอน", vids.filter((u) => u !== v));
      add("photo", "ภาพกิจกรรม (ระบบเดิม)", urls(s.PhotoLinksJSON));
      it.doc_note = it.doc_note ?? text(s.Note);
    });
  }

  for (const p of photos) {
    if (str(p.DeletedAt)) continue;
    const links = [p.Img1, p.Img2, p.Img3, p.Img4].flatMap(urls);
    const ids = json(p.FileIDsJSON);
    if (Array.isArray(ids)) for (const x of ids.map(String)) if (/^[\w-]{10,}$/.test(x) && !links.some((u) => driveId(u) === x)) links.push(`https://drive.google.com/file/d/${x}/view`);
    if (!links.length) continue;
    attach("อัลบั้มภาพกิจกรรม", p, (it) => {
      const seen = new Set(it.files.filter((f) => f.kind === "photo").map((f) => driveId(f.url) ?? f.url));
      for (const u of links) {
        const k = driveId(u) ?? u;
        if (seen.has(k)) continue;
        seen.add(k);
        it.files.push({ kind: "photo", url: u, name: `ภาพกิจกรรม ${it.files.filter((f) => f.kind === "photo").length + 1}` });
      }
    });
  }

  result.items.sort((a, b) => a.obs_date.localeCompare(b.obs_date) || a.owner.localeCompare(b.owner, "th"));
  return result;
}
