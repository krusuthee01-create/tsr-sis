"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, X } from "@phosphor-icons/react";
import { Button, Card, Field } from "@/components/ui";
import { LEARNING_AREAS } from "@/lib/work";
import { TRAINING_FORMATS, TRAINING_TYPES, fiscalYearOf } from "@/lib/training";
import { saveWork, type WorkInput } from "../work/actions";
import { WORK_ACCEPT, checkWorkFile, shrinkPhoto, uploadWorkFile } from "../work/upload";

export type TrainingInput = Required<Pick<WorkInput, "title" | "learning_area" | "note" | "media_type" | "start_date" | "end_date" | "hours" | "doc_no" | "organizer" | "format" | "location" | "takeaways" | "benefits" | "evidence_url">>;

const MAX_FILES = 6;

/** ฟอร์มรายงานการพัฒนาตนเอง (สร้างใหม่: กรอก + แนบภาพ/หนังสือคำสั่ง · แก้ไข: รายละเอียดเท่านั้น ไฟล์จัดการที่หน้ารายงาน) */
export function TrainingForm({ id, initial }: { id: string | null; initial: TrainingInput }) {
  const router = useRouter();
  const [f, setF] = useState<TrainingInput>(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const set = (p: Partial<TrainingInput>) => setF((x) => ({ ...x, ...p }));
  const input = "field-input w-full";
  const fy = /^\d{4}-\d{2}-\d{2}$/.test(f.start_date) ? fiscalYearOf(f.start_date) : null;

  function addFiles(list: FileList | null) {
    const picked = [...(list ?? [])];
    const bad = picked.map(checkWorkFile).find(Boolean);
    if (bad) return setError(bad);
    setError(null);
    setFiles((x) => [...x, ...picked].slice(0, MAX_FILES));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.media_type) return setError("กรุณาเลือกประเภทกิจกรรม");
    if (!f.title.trim()) return setError("กรุณาระบุหัวข้อการอบรม / ประชุม");
    if (!f.start_date) return setError("กรุณาระบุวันที่เริ่ม");
    if (f.end_date && f.end_date < f.start_date) return setError("วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม");
    const h = Number(f.hours);
    if (!(h > 0 && h <= 999)) return setError("กรุณาระบุจำนวนชั่วโมง (มากกว่า 0)");
    const ev = f.evidence_url.trim();
    if (ev && !/^https?:\/\/\S+$/i.test(ev)) return setError("ลิงก์หลักฐานต้องขึ้นต้นด้วย https://");
    setError(null);
    setBusy("กำลังบันทึก…");
    const res = await saveWork(id, {
      ...f, kind: "training", year: 0, term: 1, subject_code: "", grade_label: "", hours: String(h), end_date: f.end_date || f.start_date, evidence_url: ev,
    });
    if (!res.ok) { setBusy(null); return setError(res.error); }
    try {
      for (let i = 0; i < files.length; i++) {
        setBusy(`กำลังอัปโหลดไฟล์ ${i + 1}/${files.length}…`);
        // ภาพจากมือถือมักใหญ่หลาย MB — ย่อก่อนอัปโหลด
        await uploadWorkFile(res.id, await shrinkPhoto(files[i]));
      }
    } catch (err) {
      setBusy(null);
      setError(`${(err as Error).message} — รายงานบันทึกแล้ว กำลังเปิดหน้ารายงานให้แนบไฟล์ใหม่`);
      setTimeout(() => router.push(`/work/${res.id}`), 2500);
      return;
    }
    router.push(`/work/${res.id}?sent=1`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="ประเภทกิจกรรม" htmlFor="t-type" required>
            <select id="t-type" className={input} value={f.media_type} onChange={(e) => set({ media_type: e.target.value })}>
              <option value="">— เลือก —</option>
              {TRAINING_TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="รูปแบบ" htmlFor="t-format">
            <select id="t-format" className={input} value={f.format} onChange={(e) => set({ format: e.target.value })}>
              <option value="">— เลือก —</option>
              {TRAINING_FORMATS.map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
        </div>
        <Field label="หัวข้อการอบรม / ประชุม / กิจกรรม" htmlFor="t-title" required>
          <input id="t-title" className={input} value={f.title} onChange={(e) => set({ title: e.target.value })} maxLength={300} required />
        </Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="หน่วยงานที่จัด" htmlFor="t-org" hint="เช่น สพป.แพร่ เขต 1, สสวท.">
            <input id="t-org" className={input} value={f.organizer} onChange={(e) => set({ organizer: e.target.value })} maxLength={300} />
          </Field>
          <Field label="อ้างถึงหนังสือ / คำสั่งที่" htmlFor="t-doc" hint="เช่น ศธ 04109/ว1066 (ถ้ามี)">
            <input id="t-doc" className={input} value={f.doc_no} onChange={(e) => set({ doc_no: e.target.value })} maxLength={200} />
          </Field>
        </div>
        <Field label="สถานที่" htmlFor="t-loc" hint="ออนไลน์ระบุแพลตฟอร์ม เช่น Zoom, YouTube Live">
          <input id="t-loc" className={input} value={f.location} onChange={(e) => set({ location: e.target.value })} maxLength={300} />
        </Field>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <Field label="วันที่เริ่ม" htmlFor="t-start" required hint={fy ? `ปีงบประมาณ ${fy}` : undefined}>
            <input id="t-start" type="date" className={input} value={f.start_date} onChange={(e) => set({ start_date: e.target.value })} required />
          </Field>
          <Field label="วันที่สิ้นสุด" htmlFor="t-end" hint="วันเดียวไม่ต้องกรอก">
            <input id="t-end" type="date" className={input} value={f.end_date} min={f.start_date || undefined} onChange={(e) => set({ end_date: e.target.value })} />
          </Field>
          <Field label="จำนวนชั่วโมง" htmlFor="t-hours" required>
            <input id="t-hours" type="number" inputMode="decimal" min={0.5} max={999} step={0.5} className={input} value={f.hours} onChange={(e) => set({ hours: e.target.value })} required />
          </Field>
        </div>
        <Field label="กลุ่มสาระการเรียนรู้ / ฝ่าย" htmlFor="t-area">
          <select id="t-area" className={input} value={f.learning_area} onChange={(e) => set({ learning_area: e.target.value })}>
            <option value="">— ไม่ระบุ —</option>
            {LEARNING_AREAS.map((a) => <option key={a}>{a}</option>)}
            {f.learning_area && !(LEARNING_AREAS as readonly string[]).includes(f.learning_area) && <option>{f.learning_area}</option>}
          </select>
        </Field>
        <Field label="1. สิ่งที่ได้รับจากการเข้าร่วม (สรุปสาระสำคัญ)" htmlFor="t-take">
          <textarea id="t-take" className={input} rows={5} value={f.takeaways} onChange={(e) => set({ takeaways: e.target.value })} maxLength={8000} />
        </Field>
        <Field label="2. ประโยชน์ที่ได้รับ และการนำไปประยุกต์ใช้" htmlFor="t-ben">
          <textarea id="t-ben" className={input} rows={4} value={f.benefits} onChange={(e) => set({ benefits: e.target.value })} maxLength={8000} />
        </Field>
        <Field label="ลิงก์หลักฐานเพิ่มเติม (ถ้ามี)" htmlFor="t-ev" hint="เช่น เกียรติบัตรออนไลน์ โพสต์ข่าวกิจกรรม">
          <input id="t-ev" type="text" inputMode="url" autoComplete="off" spellCheck={false} className={input} value={f.evidence_url} onChange={(e) => set({ evidence_url: e.target.value })} placeholder="https://" maxLength={2000} />
        </Field>
        <Field label="หมายเหตุถึงผู้บริหาร (ถ้ามี)" htmlFor="t-note">
          <textarea id="t-note" className={input} rows={2} value={f.note} onChange={(e) => set({ note: e.target.value })} maxLength={1000} />
        </Field>
      </Card>

      {!id && (
        <Card className="flex flex-col gap-3">
          <p className="font-semibold">ภาพกิจกรรม / เกียรติบัตร / หนังสือคำสั่ง <span className="font-normal text-muted">(ไม่บังคับ ไม่เกิน {MAX_FILES} ไฟล์)</span></p>
          <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-cyan-300 bg-cyan-50 p-4 text-center hover:bg-cyan-100">
            <Camera size={28} className="text-cyan-800" />
            <span className="font-semibold text-cyan-800">เลือกภาพหรือไฟล์</span>
            <span className="text-sm text-muted">ภาพ JPG/PNG (ระบบย่อขนาดให้) PDF หรือ Word · ภาพ 4 ภาพแรกแสดงในแบบรายงาน</span>
            <input type="file" accept={WORK_ACCEPT} multiple className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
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
        <Button type="submit" size="lg" disabled={Boolean(busy)}>{busy ?? (id ? "บันทึกการแก้ไข" : "ส่งรายงาน")}</Button>
        <Button type="button" variant="ghost" size="lg" disabled={Boolean(busy)} onClick={() => router.back()}>ยกเลิก</Button>
      </div>
    </form>
  );
}
