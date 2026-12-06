"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadSimple, X } from "@phosphor-icons/react";
import { Button, Card, Field } from "@/components/ui";
import { LEARNING_AREAS, MEDIA_TYPES, RESEARCH_TYPES, WORK_KINDS, gradeLabelOf, type WorkKind } from "@/lib/work";
import { saveWork, type WorkInput } from "./actions";
import { WORK_ACCEPT, checkWorkFile, uploadWorkFile } from "./upload";

export type SubjectOpt = { code: string; name: string; learning_area: string | null; grade: string | null };
const GRADES = ["อ.1", "อ.2", "อ.3", "ป.1", "ป.2", "ป.3", "ป.4", "ป.5", "ป.6", "ปฐมวัย"];

/** ฟอร์มส่งงาน (สร้างใหม่: กรอกรายละเอียด + แนบไฟล์ · แก้ไข: รายละเอียดเท่านั้น ไฟล์จัดการที่หน้างาน) */
export function WorkForm({ id, kind, initial, terms, subjects }: {
  id: string | null; kind: WorkKind; initial: WorkInput; terms: { key: string; label: string }[]; subjects: SubjectOpt[];
}) {
  const router = useRouter();
  const [f, setF] = useState<WorkInput>(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const set = (p: Partial<WorkInput>) => setF((x) => ({ ...x, ...p }));
  const autoGrade = useMemo(() => gradeLabelOf(f.title, f.subject_code), [f.title, f.subject_code]);
  const k = WORK_KINDS[kind];
  const media = kind === "teaching_media";
  const research = kind === "research";
  const input = "field-input w-full";

  function pickSubject(code: string) {
    const s = subjects.find((x) => x.code === code);
    if (!s) return set({ subject_code: code });
    set({ subject_code: s.code, learning_area: s.learning_area ?? f.learning_area, grade_label: s.grade ?? f.grade_label, title: f.title || `${s.name} ` });
  }

  function addFiles(list: FileList | null) {
    const picked = [...(list ?? [])];
    const bad = picked.map((x) => (research && !/\.pdf$/i.test(x.name) ? `${x.name}: งานวิจัยรองรับเฉพาะไฟล์ PDF` : checkWorkFile(x))).find(Boolean);
    if (bad) return setError(bad);
    setError(null);
    setFiles((x) => [...x, ...picked].slice(0, 10));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.title.trim()) return setError(media ? "กรุณาระบุชื่อสื่อ" : research ? "กรุณาระบุชื่องานวิจัย" : "กรุณาระบุรายวิชา/หน่วยการเรียนรู้");
    if (research && !f.learning_area) return setError("กรุณาเลือกกลุ่มสาระการเรียนรู้");
    if (research && !f.media_type) return setError("กรุณาเลือกประเภทงานวิจัย");
    const url = (f.media_url ?? "").trim();
    if (media) {
      if (!f.learning_area) return setError("กรุณาเลือกกลุ่มสาระการเรียนรู้");
      if (url && !/^https?:\/\/\S+$/i.test(url)) return setError("ลิงก์สื่อต้องขึ้นต้นด้วย https:// (คัดลอกจากแถบที่อยู่ของเว็บสื่อ)");
      if (!id && !url && !files.length) return setError("กรุณาใส่ลิงก์สื่อ หรือแนบไฟล์สื่ออย่างน้อย 1 ไฟล์");
    } else if (!id && !files.length) return setError("กรุณาแนบไฟล์อย่างน้อย 1 ไฟล์");
    setError(null);
    setBusy("กำลังบันทึก…");
    const res = await saveWork(id, { ...f, kind, grade_label: f.grade_label || autoGrade || "" });
    if (!res.ok) { setBusy(null); return setError(res.error); }
    try {
      for (let i = 0; i < files.length; i++) {
        setBusy(`กำลังอัปโหลดไฟล์ ${i + 1}/${files.length}…`);
        await uploadWorkFile(res.id, files[i]);
      }
    } catch (err) {
      // รายละเอียดบันทึกไว้แล้ว (เป็นร่าง) ไปหน้างานเพื่ออัปโหลดไฟล์ซ้ำได้
      setBusy(null);
      setError(`${(err as Error).message} — รายละเอียดบันทึกเป็นร่างไว้แล้ว กำลังเปิดหน้างานให้อัปโหลดใหม่`);
      setTimeout(() => router.push(`/work/${res.id}`), 2500);
      return;
    }
    router.push(id && !files.length && res.status !== "pending" ? `/work/${res.id}` : `/work/${res.id}?sent=1`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="ภาคเรียน" htmlFor="w-term" required>
            <select id="w-term" className={input} value={`${f.year}-${f.term}`} onChange={(e) => set({ year: Number(e.target.value.slice(0, 4)), term: Number(e.target.value.slice(5)) })}>
              {terms.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="กลุ่มสาระการเรียนรู้" htmlFor="w-area" required={media || research}>
            <select id="w-area" className={input} value={f.learning_area} onChange={(e) => set({ learning_area: e.target.value })}>
              <option value="">— เลือก —</option>
              {LEARNING_AREAS.map((a) => <option key={a}>{a}</option>)}
            </select>
          </Field>
          {research ? (
            <Field label="ประเภทงานวิจัย" htmlFor="w-rtype" required>
              <select id="w-rtype" className={input} value={f.media_type ?? ""} onChange={(e) => set({ media_type: e.target.value })}>
                <option value="">— เลือก —</option>
                {RESEARCH_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
          ) : media ? (
            <Field label="ประเภทสื่อ" htmlFor="w-mtype">
              <select id="w-mtype" className={input} value={f.media_type ?? ""} onChange={(e) => set({ media_type: e.target.value })}>
                <option value="">— เลือก —</option>
                {MEDIA_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
          ) : (
          <Field label="รหัสวิชา" htmlFor="w-code" hint={subjects.length ? "เลือกจากรายวิชาที่ท่านสอน หรือพิมพ์เอง" : "เช่น ค16101 (ปฐมวัยไม่ต้องกรอก)"}>
            <input id="w-code" className={input} list="w-subjects" value={f.subject_code} onChange={(e) => pickSubject(e.target.value)} maxLength={30} />
            <datalist id="w-subjects">{subjects.map((s) => <option key={s.code} value={s.code}>{s.name}{s.grade ? ` (${s.grade})` : ""}</option>)}</datalist>
          </Field>
          )}
          <Field label="ระดับชั้น" htmlFor="w-grade" hint={!f.grade_label && autoGrade ? `ระบบอ่านได้ว่า ${autoGrade}` : undefined}>
            <select id="w-grade" className={input} value={f.grade_label} onChange={(e) => set({ grade_label: e.target.value })}>
              <option value="">{autoGrade ? `อัตโนมัติ (${autoGrade})` : "— เลือก —"}</option>
              {GRADES.map((g) => <option key={g}>{g}</option>)}
            </select>
          </Field>
        </div>
        <Field label={research ? "ชื่องานวิจัย" : media ? "ชื่อสื่อ" : kind === "lesson_plan" ? "รายวิชา / หน่วยการเรียนรู้ / แผนที่" : "รายวิชา / สัปดาห์ / แผนที่"} htmlFor="w-title" required
          hint={research ? "ชื่อเรื่องเต็มตามเล่มวิจัย — แสดงในคลังวิจัยของโรงเรียน" : media ? "เช่น เกมจับคู่คำศัพท์ ป.1 — ชื่อนี้แสดงในคลังสื่อของโรงเรียน" : kind === "lesson_plan" ? "เช่น แผนที่ 1 หน่วยเศษส่วน" : "เช่น บันทึกหลังสอน สัปดาห์ที่ 3 (แผนที่ 5–6)"}>
          <input id="w-title" className={input} value={f.title} onChange={(e) => set({ title: e.target.value })} maxLength={300} required />
        </Field>
        {media && (
          <Field label="ลิงก์สื่อ" htmlFor="w-url" hint="เกม เว็บไซต์ YouTube Canva Wordwall หรือไฟล์ใน Google Drive ที่แชร์ให้ทุกคนดูได้ · ถ้าสื่อเป็นไฟล์ ให้แนบไฟล์ด้านล่างแทน">
            <input id="w-url" type="text" inputMode="url" autoComplete="off" spellCheck={false} className={input} value={f.media_url ?? ""} onChange={(e) => set({ media_url: e.target.value })} placeholder="https://" maxLength={2000} />
          </Field>
        )}
        {research && (
          <>
            <Field label="บทคัดย่อ" htmlFor="w-abstract" hint="แสดงต่อสาธารณะในคลังวิจัย (ไม่เกิน 6,000 ตัวอักษร) — ไฟล์ฉบับเต็มต้องขออนุญาตก่อนดาวน์โหลด">
              <textarea id="w-abstract" className={input} rows={6} value={f.abstract ?? ""} onChange={(e) => set({ abstract: e.target.value })} maxLength={6000} />
            </Field>
            <Field label="คำค้น (ถ้ามี)" htmlFor="w-tags" hint="คั่นด้วยเครื่องหมายจุลภาค เช่น แบบฝึกทักษะ, การอ่าน, ป.2">
              <input id="w-tags" className={input} value={f.tags ?? ""} onChange={(e) => set({ tags: e.target.value })} maxLength={300} />
            </Field>
          </>
        )}
        <Field label="หมายเหตุถึงผู้บริหาร (ถ้ามี)" htmlFor="w-note">
          <textarea id="w-note" className={input} rows={2} value={f.note} onChange={(e) => set({ note: e.target.value })} maxLength={1000} />
        </Field>
      </Card>

      {!id && (
        <Card className="flex flex-col gap-3">
          <p className="font-semibold">ไฟล์{k.label} {media ? <span className="font-normal text-muted">(ไม่ต้องแนบถ้าใส่ลิงก์แล้ว)</span> : <span className="text-red-600">*</span>}</p>
          <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-sky-300 bg-sky-50 p-4 text-center hover:bg-sky-100">
            <UploadSimple size={28} className="text-navy-700" />
            <span className="font-semibold text-navy-700">เลือกไฟล์</span>
            <span className="text-sm text-muted">{research ? "ไฟล์ PDF ฉบับเต็ม ไม่เกิน 30 MB" : "PDF (แนะนำ) รูปภาพ หรือ Word ไม่เกิน 30 MB ต่อไฟล์ · เลือกได้หลายไฟล์"}</span>
            <input type="file" accept={research ? ".pdf" : WORK_ACCEPT} multiple={!research} className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          </label>
          {files.length > 0 && (
            <ul className="flex flex-col gap-1">
              {files.map((x, i) => (
                <li key={i} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{x.name}</span>
                  <span className="text-muted">{(x.size / 1024 / 1024).toFixed(1)} MB</span>
                  <button type="button" aria-label={`เอา ${x.name} ออก`} onClick={() => setFiles((l) => l.filter((_, j) => j !== i))} className="rounded-lg p-1 hover:bg-slate-200"><X size={18} /></button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 font-medium text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" disabled={Boolean(busy)}>{busy ?? (id ? "บันทึกการแก้ไข" : `ส่ง${k.label}`)}</Button>
        <Button type="button" variant="ghost" size="lg" disabled={Boolean(busy)} onClick={() => router.back()}>ยกเลิก</Button>
      </div>
    </form>
  );
}
