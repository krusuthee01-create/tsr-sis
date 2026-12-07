"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, FilePlus, Trash, X } from "@phosphor-icons/react";
import { Button, Field } from "@/components/ui";
import { withBase } from "@/lib/base-path";
import { FILE_KINDS, type SupFileKind } from "@/lib/supervision";
import { acknowledge, cancelBooking, decideBooking, deleteBooking, removeSupFile, reviewDocs, saveDocs, unpublishEvaluation } from "../actions";
import { DOC_ACCEPT, PHOTO_ACCEPT, checkSupFile, uploadSupFile } from "../upload";

type Res = { ok: true } | { ok: false; error: string };
const input = "field-input w-full";

function useRun() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run(label: string, fn: () => Promise<Res>, after?: () => void) {
    setBusy(label); setError(null);
    const r = await fn().catch(() => ({ ok: false as const, error: "เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่" }));
    setBusy(null);
    if (!r.ok) return setError(r.error);
    after?.();
    router.refresh();
  }
  return { busy, error, setError, run, router };
}
const Err = ({ msg }: { msg: string | null }) => (msg ? <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{msg}</p> : null);

/** ผู้ประสานงาน: อนุมัติ/มอบหมาย/เปลี่ยนผู้นิเทศ/ส่งกลับ */
export function DecidePanel({ id, status, current, supervisors, hasEvaluation }: {
  id: string; status: string; current: string | null; supervisors: { id: string; name: string }[]; hasEvaluation: boolean;
}) {
  const { busy, error, setError, run } = useRun();
  const [sup, setSup] = useState(current ?? "");
  const [note, setNote] = useState("");
  return (
    <div className="flex flex-col gap-3">
      <Field label={status === "confirmed" ? "ผู้นิเทศ (เปลี่ยนได้)" : "มอบหมายผู้นิเทศ"} htmlFor="d-sup"
        hint={supervisors.length ? undefined : "ยังไม่ได้ตั้งรายชื่อผู้นิเทศของปีการศึกษานี้ — ไปที่ นิเทศภายใน › ตั้งค่า"}>
        <select id="d-sup" className={input} value={sup} onChange={(e) => setSup(e.target.value)} disabled={hasEvaluation}>
          <option value="">— เลือกผู้นิเทศ —</option>
          {supervisors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
      <Field label="หมายเหตุ" htmlFor="d-note" hint="ถ้าส่งกลับ ต้องระบุสิ่งที่ให้ครูแก้ไข">
        <input id="d-note" className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
      </Field>
      <Err msg={error} />
      <div className="flex flex-wrap gap-2">
        <Button variant="success" disabled={Boolean(busy) || hasEvaluation || (status === "confirmed" && sup === current)}
          onClick={() => (sup ? run("save", () => decideBooking(id, true, sup, note)) : setError("กรุณาเลือกผู้นิเทศ"))}>
          {busy === "save" ? "กำลังบันทึก…" : status === "confirmed" ? "เปลี่ยนผู้นิเทศ" : "อนุมัติ + มอบหมาย"}
        </Button>
        {!hasEvaluation && (
          <Button variant="secondary" disabled={Boolean(busy)}
            onClick={() => (note.trim() ? run("return", () => decideBooking(id, false, null, note)) : setError("กรุณาระบุสิ่งที่ต้องแก้ไขในช่องหมายเหตุ"))}>
            ส่งกลับให้แก้ไข
          </Button>
        )}
      </div>
    </div>
  );
}

/** ยกเลิก (ครูเจ้าของก่อนวันนิเทศ / ผู้ประสานงาน) และลบถาวร (ผู้ประสานงาน) */
export function CancelDelete({ id, canCancel, canDelete }: { id: string; canCancel: boolean; canDelete: boolean }) {
  const { busy, error, run, router } = useRun();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {canCancel && (
          <Button variant="secondary" size="sm" disabled={Boolean(busy)} onClick={() => {
            const note = window.prompt("ยกเลิกการนิเทศรายการนี้? ระบุเหตุผล (ไม่บังคับ)", "");
            if (note !== null) run("cancel", () => cancelBooking(id, note));
          }}><X size={18} /> ยกเลิกการนิเทศ</Button>
        )}
        {canDelete && (
          <Button variant="ghost" size="sm" className="text-red-700" disabled={Boolean(busy)} onClick={() => {
            if (window.confirm("ลบรายการนี้ถาวร รวมไฟล์และผลประเมิน? (ย้อนกลับไม่ได้)")) run("delete", () => deleteBooking(id), () => router.push("/supervision?t=manage"));
          }}><Trash size={18} /> ลบถาวร</Button>
        )}
      </div>
      <Err msg={error} />
    </div>
  );
}

export type FileItem = { id: string; name: string; kind: string; external: boolean };

/** ไฟล์ของรายการ (ลิงก์เปิด + ปุ่มลบสำหรับเจ้าของ) */
export function FileList({ files, bookingId, canRemove }: { files: FileItem[]; bookingId: string; canRemove: boolean }) {
  const { busy, error, run } = useRun();
  if (!files.length) return null;
  return (
    <div className="flex flex-col gap-1">
      <ul className="flex flex-col gap-1">
        {files.map((f) => (
          <li key={f.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
            <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-xs font-bold text-slate-600">{FILE_KINDS[f.kind as SupFileKind] ?? f.kind}</span>
            <a href={withBase(`/supervision/api/file/${f.id}`)} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate font-semibold text-navy-700 underline">{f.name}</a>
            {canRemove && (
              <button type="button" aria-label={`ลบ ${f.name}`} disabled={Boolean(busy)} className="shrink-0 rounded-lg p-1.5 text-red-700 hover:bg-red-50"
                onClick={() => window.confirm(`ลบไฟล์ ${f.name}?`) && run(f.id, () => removeSupFile(f.id, bookingId))}>
                <Trash size={18} />
              </button>
            )}
          </li>
        ))}
      </ul>
      <Err msg={error} />
    </div>
  );
}

/** ครู: ส่งเอกสารประกอบการนิเทศ */
export function DocsForm({ id, initial, plans, counts }: {
  id: string; initial: { video_url: string; plan_work_id: string; doc_note: string };
  plans: { id: string; title: string }[]; counts: Record<string, number>;
}) {
  const { busy, error, setError, run, router } = useRun();
  const [f, setF] = useState(initial);
  const [kind, setKind] = useState<SupFileKind>(counts.plan ? "media" : "plan");
  const [progress, setProgress] = useState<string | null>(null);

  async function upload(list: FileList | null) {
    const picked = [...(list ?? [])];
    if (!picked.length) return;
    const bad = picked.map((x) => checkSupFile(x, kind)).find(Boolean);
    if (bad) return setError(bad);
    if (kind === "other" && (counts.other ?? 0) + picked.length > 5) return setError("เอกสารเพิ่มเติมแนบได้ไม่เกิน 5 ไฟล์");
    setError(null);
    try {
      for (let i = 0; i < picked.length; i++) {
        setProgress(`กำลังอัปโหลด ${i + 1}/${picked.length}…`);
        await uploadSupFile(id, kind, picked[i]);
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setProgress(null);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-xl border border-dashed border-slate-300 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="แนบไฟล์" htmlFor="doc-kind">
            <select id="doc-kind" className="field-input" value={kind} onChange={(e) => setKind(e.target.value as SupFileKind)}>
              <option value="plan">แผนการจัดการเรียนรู้</option>
              <option value="media">สื่อการสอน</option>
              <option value="other">เอกสารเพิ่มเติม (ไม่เกิน 5)</option>
            </select>
          </Field>
          <label className={`inline-flex min-h-[2.875rem] cursor-pointer items-center gap-2 rounded-xl bg-navy-700 px-4 font-semibold text-white ${progress ? "pointer-events-none opacity-60" : ""}`}>
            <FilePlus size={20} /> {progress ?? "เลือกไฟล์"}
            <input id="doc-file" type="file" className="sr-only" accept={DOC_ACCEPT} multiple onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
          </label>
        </div>
        <p className="text-xs text-muted">PDF Word PowerPoint หรือรูปภาพ ไฟล์ละไม่เกิน 30 MB — แนบแผนแล้วระบบส่งให้ผู้นิเทศตรวจทันที</p>
      </div>
      {plans.length > 0 && (
        <Field label="หรือเลือกแผนที่ส่งไว้ในเมนูส่งงาน" htmlFor="doc-plan" hint="ไม่ต้องอัปโหลดซ้ำ">
          <select id="doc-plan" className={input} value={f.plan_work_id} onChange={(e) => setF({ ...f, plan_work_id: e.target.value })}>
            <option value="">— ไม่เลือก —</option>
            {plans.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </Field>
      )}
      <Field label="ลิงก์คลิปการสอน" htmlFor="doc-video" hint="YouTube หรือ Google Drive (ไม่บังคับ)">
        <input id="doc-video" type="url" inputMode="url" className={input} placeholder="https://" value={f.video_url} onChange={(e) => setF({ ...f, video_url: e.target.value })} />
      </Field>
      <Field label="หมายเหตุถึงผู้นิเทศ" htmlFor="doc-note">
        <input id="doc-note" className={input} value={f.doc_note} onChange={(e) => setF({ ...f, doc_note: e.target.value })} maxLength={2000} />
      </Field>
      <Err msg={error} />
      <div>
        <Button variant="secondary" disabled={Boolean(busy) || Boolean(progress)} onClick={() => run("docs", () => saveDocs(id, f))}>
          {busy ? "กำลังบันทึก…" : "บันทึกลิงก์ / แผนที่เลือก"}
        </Button>
      </div>
    </div>
  );
}

/** ครู: ภาพกิจกรรม 1–4 ภาพ (ตั้งแต่วันนิเทศ) */
export function PhotoUpload({ id, count }: { id: string; count: number }) {
  const { error, setError, router } = useRun();
  const [progress, setProgress] = useState<string | null>(null);
  async function upload(list: FileList | null) {
    const picked = [...(list ?? [])].slice(0, 4 - count);
    if (!picked.length) return;
    const bad = picked.map((x) => checkSupFile(x, "photo")).find(Boolean);
    if (bad) return setError(bad);
    setError(null);
    try {
      for (let i = 0; i < picked.length; i++) {
        setProgress(`กำลังอัปโหลดภาพ ${i + 1}/${picked.length}…`);
        await uploadSupFile(id, "photo", picked[i]);
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setProgress(null);
    router.refresh();
  }
  if (count >= 4) return null;
  return (
    <div className="flex flex-col gap-2">
      <label className={`inline-flex min-h-[2.875rem] w-fit cursor-pointer items-center gap-2 rounded-xl bg-navy-700 px-4 font-semibold text-white ${progress ? "pointer-events-none opacity-60" : ""}`}>
        <Camera size={20} /> {progress ?? `เพิ่มภาพ (อีก ${4 - count} ภาพ)`}
        <input id="photo-file" type="file" className="sr-only" accept={PHOTO_ACCEPT} multiple onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
      </label>
      <p className="text-xs text-muted">JPG/PNG — ภาพจากมือถือระบบย่อขนาดให้</p>
      <Err msg={error} />
    </div>
  );
}

/** ผู้นิเทศ: ตรวจเอกสาร */
export function ReviewDocs({ id }: { id: string }) {
  const { busy, error, setError, run } = useRun();
  const [note, setNote] = useState("");
  return (
    <div className="flex flex-col gap-2">
      <Field label="ความเห็นต่อเอกสาร" htmlFor="rv-note" hint="ถ้าให้แก้ไข ต้องระบุสิ่งที่ต้องแก้">
        <textarea id="rv-note" rows={2} className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
      </Field>
      <Err msg={error} />
      <div className="flex flex-wrap gap-2">
        <Button variant="success" disabled={Boolean(busy)} onClick={() => run("pass", () => reviewDocs(id, true, note))}>เอกสารผ่าน</Button>
        <Button variant="secondary" disabled={Boolean(busy)} onClick={() => (note.trim() ? run("rev", () => reviewDocs(id, false, note)) : setError("กรุณาระบุสิ่งที่ต้องแก้ไข"))}>ให้แก้ไข</Button>
      </div>
    </div>
  );
}

/** ครู: รับทราบผลการนิเทศ */
export function AcknowledgeForm({ id }: { id: string }) {
  const { busy, error, run } = useRun();
  const [note, setNote] = useState("");
  return (
    <div className="flex flex-col gap-2">
      <Field label="ความเห็น / แนวทางพัฒนาของครู" htmlFor="ack-note" hint="ไม่บังคับ">
        <textarea id="ack-note" rows={2} className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
      </Field>
      <Err msg={error} />
      <div><Button variant="success" disabled={Boolean(busy)} onClick={() => run("ack", () => acknowledge(id, note))}>{busy ? "กำลังบันทึก…" : "รับทราบผลการนิเทศ"}</Button></div>
    </div>
  );
}

/** ผู้ประสานงาน: ยกเลิกการประกาศผล */
export function UnpublishButton({ id }: { id: string }) {
  const { busy, error, run } = useRun();
  return (
    <div className="flex flex-col gap-1">
      <Button variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => {
        const note = window.prompt("ยกเลิกการประกาศผลเพื่อให้ผู้นิเทศแก้ไข — ระบุเหตุผล", "");
        if (note && note.trim()) run("unpub", () => unpublishEvaluation(id, note));
      }}>ยกเลิกการประกาศผล</Button>
      <Err msg={error} />
    </div>
  );
}
