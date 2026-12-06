"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, FileArrowUp, Warning, XCircle } from "@phosphor-icons/react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { readWorkbook } from "@/lib/excel";
import { ASSESSMENT_LABELS, parsePp5Workbook, PP5_SHEETS, TERM_LABEL, type AssessmentKind, type Pp5File } from "@/lib/pp5-grades";
import { isKgWorkbook, KG_SHEETS, parseKgWorkbook, type KgFile } from "@/lib/kg-dev";
import { classroomName, gradeSort, isKindergarten } from "@/lib/domain";
import { Button, Card, Stepper } from "@/components/ui";
import { useToast } from "@/components/toast";

type Room = { id: number; year: number; grade: string; room: number };
type Summary = { matched: number; students: number; unmatched: (number | string)[]; other_room?: number[]; by_number?: number[]; subjects_new?: number; terms: number[];
  added: number; changed: number; removed?: number; unchanged: number; assessments?: number };
type AttSummary = { students: number; days: number; dates: number; new_days: number; existing_days: number; added?: number; terms: { term: number; school_days: number; present_pct: number }[] };
type MeasSummary = { rows: number; rounds: string[]; new: number; kept: number; added?: number };
type Item = { file: File; parsed?: Pp5File; kg?: KgFile; room?: Room; summary?: Summary & { unit_scores?: number }; att?: AttSummary; meas?: MeasSummary; error?: string; done?: boolean };
type Staff = { id: string; name: string };

function kgRows(k: KgFile) {
  return k.students.map((s) => ({ number: s.number, name: s.name, t1: s.t1, t2: s.t2 }));
}

/** ตรวจกับข้อมูลเดิม (dry run) หรือบันทึกจริง: ผลการเรียน แล้วตามด้วยเวลาเรียนและน้ำหนัก-ส่วนสูงของไฟล์ ปพ.5 */
async function send(it: Item, dryRun: boolean): Promise<{ data?: Summary; att?: AttSummary; meas?: MeasSummary; error?: { message: string } }> {
  const sb = supabaseBrowser();
  if (it.kg) {
    const { data, error } = await sb.rpc("import_kg", { p_classroom: it.room!.id, p_file_name: it.file.name, p_rows: kgRows(it.kg), p_dry_run: dryRun });
    return { data: data as Summary, error: error ?? undefined };
  }
  const p = it.parsed!;
  const g = await sb.rpc("import_pp5", { p_classroom: it.room!.id, p_term: p.term, p_file_name: it.file.name, ...payload(p), p_dry_run: dryRun });
  if (g.error) return { error: g.error };
  let att: AttSummary | undefined, meas: MeasSummary | undefined;
  if (p.attendance.length) {
    const a = await sb.rpc("import_pp5_attendance", { p_classroom: it.room!.id, p_rows: p.attendance.map((x) => ({ citizen_id: x.citizen_id, days: x.days })), p_dry_run: dryRun });
    if (a.error) return { error: { message: "เวลาเรียน: " + a.error.message } };
    att = a.data as AttSummary;
  }
  if (p.measures.length) {
    const m = await sb.rpc("import_pp5_measurements", { p_classroom: it.room!.id,
      p_rows: p.measures.map((x) => ({ citizen_id: x.citizen_id, date: x.date, w: x.weight, h: x.height })), p_dry_run: dryRun });
    if (m.error) return { error: { message: "น้ำหนัก-ส่วนสูง: " + m.error.message } };
    meas = m.data as MeasSummary;
  }
  return { data: g.data as Summary, att, meas };
}

const PREFIX = /^(นางสาว|นาง|นาย|น\.ส\.|ว่าที่\s*ร\.?\s*ต\.?\s*(หญิง)?|ว่าที่ร้อยตรี(หญิง)?|ดร\.|ครู)\s*/;
const nameKey = (n: string) => n.replace(PREFIX, "").replace(PREFIX, "").replace(/\s+/g, "");

/** ครูประจำวิชาในไฟล์ → จับคู่กับทะเบียนครู ให้งานวิชาการ/ผู้ดูแลระบบยืนยันก่อนบันทึก */
function TeacherAssign({ it, staff, canSave }: { it: Item; staff: Staff[]; canSave: boolean }) {
  const toast = useToast();
  const p = it.parsed!;
  const byKey = new Map(staff.map((s) => [nameKey(s.name), s.id]));
  const [pick, setPick] = useState<Record<string, string>>(() => Object.fromEntries(p.teachers.map((t) => [t.code, byKey.get(nameKey(t.name)) ?? ""])));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const name = (code: string) => p.subjects.find((s) => s.code === code)?.name ?? "";
  async function save() {
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc("assign_pp5_teachers", { p_classroom: it.room!.id, p_term: p.term,
      p_pairs: Object.entries(pick).filter(([, v]) => v).map(([code, staff_id]) => ({ code, staff_id })) });
    setBusy(false);
    if (error) return toast(error.message, "error");
    setSaved(true);
    toast(`บันทึกครูประจำวิชาแล้ว ${data} วิชา`);
  }
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-1.5 text-sm">
        {p.teachers.map((t) => (
          <li key={t.code} className="flex flex-wrap items-center gap-2">
            <span className="min-w-40 flex-1">{t.code} {name(t.code)} <span className="text-muted">· ในไฟล์: {t.name}</span></span>
            {canSave ? (
              <select aria-label={`ครูประจำวิชา ${t.code}`} className="field-input min-h-10 max-w-64" value={pick[t.code]} onChange={(e) => setPick({ ...pick, [t.code]: e.target.value })}>
                <option value="">— ไม่บันทึก —</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            ) : <span className={pick[t.code] ? "text-green-700" : "text-amber-700"}>{pick[t.code] ? "✓ พบในทะเบียนครู" : "ไม่พบในทะเบียนครู"}</span>}
          </li>
        ))}
      </ul>
      {canSave && !it.done && <p className="text-xs text-muted">ตรวจการจับคู่ไว้ก่อนได้ ปุ่มบันทึกจะใช้ได้หลังยืนยันนำเข้าผลการเรียน (ระบบต้องมีรายวิชาก่อน)</p>}
      {canSave
        ? <Button size="sm" variant="secondary" onClick={save} disabled={busy || saved || !it.done || !Object.values(pick).some(Boolean)} className="self-start">{saved ? "บันทึกแล้ว" : busy ? "กำลังบันทึก…" : `บันทึกครูประจำวิชา ภาคเรียนที่ ${p.term}`}</Button>
        : <p className="text-xs text-muted">งานวิชาการหรือผู้ดูแลระบบเป็นผู้ยืนยันครูประจำวิชา (นำเข้าไฟล์เดียวกันอีกครั้ง)</p>}
    </div>
  );
}

/** สรุปรายชีตว่านำเข้าอะไรบ้าง เพื่อตรวจว่าไม่ตกหล่น */
function Pp5Checklist({ it }: { it: Item }) {
  const p = it.parsed!, s = it.summary!;
  const kinds: AssessmentKind[] = ["trait", "rtw", "values", "competency", "activity"];
  const n = p.students.length;
  const count = (k: AssessmentKind, t: number) => p.students.filter((st) => st.assessments.some((a) => a.kind === k && a.term === t)).length;
  const rows: { sheet: string; found: string; action: string; warn?: boolean }[] = [
    { sheet: "วิชาที่ 1–20 (เกรด)", found: `${p.subjects.length} วิชา · ${p.students.reduce((a, x) => a + x.results.length, 0)} เกรด`, action: `เพิ่ม ${s.added} เปลี่ยน ${s.changed} ลบ ${s.removed ?? 0}` },
    { sheet: "วิชาที่ 1–20 (คะแนนรายหน่วย)", found: `${p.units.length} ชุดหัวคอลัมน์ · ${s.unit_scores ?? 0} คะแนน`, action: "นำเข้าพร้อมเกรด" },
    ...kinds.map((k) => {
      const c = count(k, p.term ?? 1);
      return { sheet: ASSESSMENT_LABELS[k], found: `${c}/${n} คน (ภาค ${p.term ?? 1})`, action: c ? "นำเข้า" : "ยังไม่ได้กรอก", warn: c > 0 && c < n };
    }),
    ...(it.att ? [{ sheet: "เวลาเรียน", found: `${it.att.dates} วันเรียน · ${it.att.students} คน`,
      action: `เติม ${it.att.new_days} วันที่ระบบยังไม่มี · คงเช็กชื่อเดิม ${it.att.existing_days} วัน · ${it.att.terms.map((t) => `ภาค ${t.term}: ${t.school_days} วัน มาเรียน ${t.present_pct}%`).join(" ")}` }] : []),
    ...(it.meas ? [{ sheet: "น้ำหนัก-ส่วนสูง", found: `${it.meas.rows} รายการ (${it.meas.rounds.join(", ")})`, action: `เพิ่ม ${it.meas.new} · ใช้ข้อมูลในระบบ ${it.meas.kept}` }] : []),
    { sheet: "รายวิชา (ครูประจำวิชา)", found: `${p.teachers.length} วิชา`, action: "ยืนยันด้านล่าง" },
  ];
  return (
    <details className="rounded-xl border border-line" open>
      <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">ตรวจรายชีต: นำเข้าอะไรบ้าง</summary>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="ตาราง (เลื่อนซ้าย-ขวาได้)">
        <table className="data-table text-sm">
          <thead><tr><th>ชีต</th><th>พบในไฟล์</th><th>จะทำ</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.sheet} className={r.warn ? "bg-amber-50" : ""}><td className="font-semibold">{r.sheet}</td><td>{r.found}</td><td>{r.action}{r.warn ? " · กรอกไม่ครบห้อง" : ""}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="px-3 pb-2 text-xs text-muted">ไม่นำเข้า: ข้อมูลนักเรียน บิดามารดา ผู้ปกครอง (มีจาก DMC แล้ว) · ปพ.6 คะแนน/เกรดรายชั้น ร้อยละ ปก ใบรับรอง โภชนาการ (ระบบคำนวณเอง)</p>
    </details>
  );
}

function payload(p: Pp5File) {
  return {
    p_subjects: p.subjects.map((s) => ({ code: s.code, name: s.name, hours: s.hours, area: s.area, grade: s.grade })),
    p_students: p.students.map((s) => ({ citizen_id: s.citizen_id, number: s.number, results: s.results, assessments: s.assessments })),
    p_units: p.units,
  };
}

/** นำเข้าไฟล์ ปพ.5: อ่านไฟล์บนเครื่อง → ตรวจกับข้อมูลเดิม (ยังไม่บันทึก) → ยืนยันนำเข้า */
export function Pp5Import({ classrooms, all, staff = [] }: { classrooms: Room[]; all: boolean; staff?: Staff[] }) {
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);

  async function choose(files: FileList | null) {
    if (!files?.length) return;
    const list: Item[] = [];
    setStep(2);
    for (const [i, file] of [...files].entries()) {
      setBusy(`กำลังอ่านไฟล์ ${i + 1}/${files.length}: ${file.name}`);
      const item: Item = { file };
      try {
        const sheet = await readWorkbook(file, [...PP5_SHEETS, ...KG_SHEETS]);
        const info = isKgWorkbook(sheet) ? (item.kg = parseKgWorkbook(sheet)) : (item.parsed = parsePp5Workbook(sheet));
        item.room = classrooms.find((c) => c.year === info.year && c.grade === info.grade && c.room === info.room);
        if (!item.room && item.kg && !info.grade) item.error = "ไฟล์นี้ไม่มีชื่อชั้นเรียน กรุณาเลือกห้องด้านล่าง";
        else if (!item.room) item.error = `ไม่พบห้อง ${info.grade ?? "?"}/${info.room ?? "?"} ปีการศึกษา ${info.year ?? "?"} ในระบบ${all ? "" : " หรือท่านไม่ใช่ครูที่ปรึกษาของห้องนี้"}`;
        else {
          const { data, att, meas, error } = await send(item, true);
          if (error) item.error = error.message; else Object.assign(item, { summary: data, att, meas });
        }
      } catch (e) {
        item.error = (e as Error).message || "อ่านไฟล์ไม่ได้";
      }
      list.push(item);
    }
    setItems(list);
    setBusy(null);
  }

  async function confirm() {
    const ready = items.filter((x) => x.summary && (x.parsed || x.kg) && x.room && !x.done);
    setStep(3);
    for (const [i, it] of ready.entries()) {
      setBusy(`กำลังนำเข้า ${i + 1}/${ready.length}: ${classroomName(it.room!)}`);
      const { error } = await send(it, false);
      setItems((xs) => xs.map((x) => (x === it ? { ...x, done: !error, error: error?.message } : x)));
      if (error) toast(`${classroomName(it.room!)}: ${error.message}`, "error");
    }
    setBusy(null);
    toast("นำเข้าผลการเรียนเรียบร้อย");
    router.refresh();
  }

  const ready = items.filter((x) => x.summary);
  const kgRooms = classrooms.filter((c) => isKindergarten(c.grade)).sort((a, b) => b.year - a.year || gradeSort(a.grade) - gradeSort(b.grade) || a.room - b.room);

  async function pickRoom(idx: number, id: number) {
    const it = { ...items[idx], room: classrooms.find((c) => c.id === id), error: undefined, summary: undefined };
    const { data, error } = await send(it, true);
    setItems((xs) => xs.map((x, i) => (i === idx ? { ...it, summary: error ? undefined : data, error: error?.message } : x)));
  }
  return (
    <div className="flex flex-col gap-3">
      <Stepper steps={["เลือกไฟล์", "ตรวจก่อนนำเข้า", "นำเข้า"]} current={step} />

      {step === 1 && (
        <Card className="flex flex-col gap-3">
          <ol className="list-decimal pl-5 text-[0.9375rem] text-muted">
            <li>ประถม: ไฟล์โปรแกรม ปพ.5-6 ของห้อง (.xlsb) · อนุบาล: สมุดบันทึกพัฒนาการ ดาวน์โหลดจาก Google Sheets ด้วยเมนู ไฟล์ › ดาวน์โหลด › Microsoft Excel (.xlsx)</li>
            <li>เลือกไฟล์ด้านล่าง {all ? "(เลือกได้หลายห้องพร้อมกัน)" : ""} ระบบอ่านไฟล์บนเครื่องนี้ ไม่ต้องรอส่งไฟล์</li>
            <li>ตรวจจำนวนรายการที่จะเพิ่ม/แก้ไข แล้วกดยืนยัน — นำเข้าซ้ำได้ ระบบใช้ไฟล์ล่าสุด</li>
          </ol>
          <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-violet-300 bg-violet-50 p-6 text-center font-semibold text-violet-800">
            <FileArrowUp size={44} weight="duotone" />
            แตะเพื่อเลือกไฟล์ ปพ.5 หรือสมุดบันทึกพัฒนาการ (อนุบาล)
            <input type="file" accept=".xlsb,.xlsx,.xlsm" multiple={all} className="sr-only" onChange={(e) => choose(e.target.files)} />
          </label>
        </Card>
      )}

      {busy && <Card className="animate-pulse text-center font-semibold text-violet-800">{busy}</Card>}

      {items.map((it, i) => (
        <Card key={i} className="flex flex-col gap-2">
          <div className="flex items-start gap-2">
            {it.done ? <CheckCircle size={26} weight="fill" className="shrink-0 text-green-600" /> : it.error ? <XCircle size={26} weight="fill" className="shrink-0 text-red-600" /> : <FileArrowUp size={26} weight="duotone" className="shrink-0 text-violet-700" />}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {it.kg ? "สมุดบันทึกพัฒนาการ · " : ""}{it.room ? classroomName(it.room) : "ไม่ทราบห้อง"}
                {it.parsed ? ` · ภาคเรียนที่ ${it.parsed.term ?? "-"}/${it.parsed.year ?? "-"}` : it.room ? ` · ปีการศึกษา ${it.room.year}` : ""}
              </p>
              <p className="truncate text-xs text-muted">{it.file.name}</p>
            </div>
            {it.done && <span className="rounded-full bg-green-100 px-3 py-1 text-sm font-bold text-green-800">นำเข้าแล้ว</span>}
          </div>
          {it.error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{it.error}</p>}
          {it.kg && !it.done && (!it.room || !it.kg.grade) && (
            <label className="flex flex-col gap-1 text-sm font-semibold">ห้องของไฟล์นี้
              <select className="field-input" value={it.room?.id ?? ""} onChange={(e) => pickRoom(i, Number(e.target.value))}>
                <option value="" disabled>เลือกห้อง</option>
                {kgRooms.map((c) => <option key={c.id} value={c.id}>{classroomName(c)} ปีการศึกษา {c.year}</option>)}
              </select>
            </label>
          )}
          {it.summary && (
            <>
              <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                <div className="rounded-xl bg-slate-100 p-2"><p className="text-xl font-bold">{it.summary.matched}/{it.summary.students}</p><p className="text-xs">{it.kg ? "เด็กที่พบ" : "นักเรียนที่พบ"}</p></div>
                <div className="rounded-xl bg-green-100 p-2 text-green-900"><p className="text-xl font-bold">{it.summary.added}</p><p className="text-xs">{it.kg ? "รายการเพิ่มใหม่" : "เกรดเพิ่มใหม่"}</p></div>
                <div className="rounded-xl bg-amber-100 p-2 text-amber-900"><p className="text-xl font-bold">{it.summary.changed}</p><p className="text-xs">{it.kg ? "รายการเปลี่ยน" : "เกรดเปลี่ยน"}</p></div>
                <div className="rounded-xl bg-red-100 p-2 text-red-900"><p className="text-xl font-bold">{it.summary.removed ?? 0}</p><p className="text-xs">ถูกลบออก</p></div>
              </div>
              {it.kg ? (
                <p className="text-sm text-muted">พัฒนาการ 4 ด้าน 33 ตัวบ่งชี้ · ข้อมูล: {it.summary.terms.length ? it.summary.terms.map((t) => TERM_LABEL[t]).join(", ") : "ยังไม่มีคะแนน"}</p>
              ) : <p className="text-sm text-muted">
                {it.parsed!.subjects.length} รายวิชา{it.summary.subjects_new ? ` (วิชาใหม่ ${it.summary.subjects_new})` : ""} ·
                ข้อมูล: {it.summary.terms.length ? it.summary.terms.map((t) => TERM_LABEL[t]).join(", ") : "ยังไม่มีเกรด"} ·
                คุณลักษณะ/อ่านคิดวิเคราะห์/กิจกรรม {it.summary.assessments} รายการ
              </p>}
              {it.parsed && <Pp5Checklist it={it} />}
              {it.parsed && it.parsed.teachers.length > 0 && it.room && (
                <details className="rounded-xl border border-line px-3 py-2">
                  <summary className="cursor-pointer text-sm font-semibold">ครูประจำวิชาในไฟล์ ({it.parsed.teachers.length} วิชา)</summary>
                  <div className="pt-2"><TeacherAssign it={it} staff={staff} canSave={all} /></div>
                </details>
              )}
              {it.summary.added + it.summary.changed + (it.summary.removed ?? 0) === 0 && !it.summary.assessments && !it.att?.new_days && !it.meas?.new && (
                <p className="rounded-xl bg-sky-50 p-2.5 text-sm text-sky-900">ไฟล์นี้ยังไม่มีคะแนนที่กรอกไว้ หรือข้อมูลตรงกับในระบบแล้ว</p>
              )}
              {[...it.summary.unmatched.length ? [`ไม่พบนักเรียนเลขที่ ${it.summary.unmatched.join(", ")} ในระบบ (ตรวจเลขประจำตัวประชาชนในไฟล์ หรือนำเข้า DMC ก่อน) — ข้ามคนเหล่านี้`] : [],
                ...it.summary.other_room?.length ? [`เลขที่ ${it.summary.other_room.join(", ")} ไม่ได้อยู่ห้องนี้ในระบบ (อาจย้ายห้อง) — ยังนำเข้าให้`] : [],
                ...it.summary.by_number?.length ? [`เลขที่ ${it.summary.by_number.join(", ")} ชื่อในไฟล์ไม่ตรงกับในระบบ จึงจับคู่ด้วยเลขที่ — กรุณาตรวจว่าถูกคน`] : [],
                ...(it.kg?.warnings ?? []),
                ...(it.parsed?.warnings ?? [])].map((w) => (
                <p key={w} className="flex items-start gap-1.5 rounded-xl bg-amber-50 p-2.5 text-sm text-amber-950"><Warning size={18} weight="fill" className="mt-0.5 shrink-0 text-amber-600" />{w}</p>
              ))}
            </>
          )}
        </Card>
      ))}

      {step === 2 && !busy && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={confirm} disabled={!ready.length}>ยืนยันนำเข้า {ready.length} ห้อง</Button>
          <Button variant="secondary" onClick={() => { setItems([]); setStep(1); }}>เลือกไฟล์ใหม่</Button>
        </div>
      )}
      {step === 3 && !busy && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => router.push("/grades")}>ดูผลการเรียน</Button>
          <Button variant="secondary" onClick={() => { setItems([]); setStep(1); }}>นำเข้าไฟล์อื่น</Button>
        </div>
      )}
    </div>
  );
}
