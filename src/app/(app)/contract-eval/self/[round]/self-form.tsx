"use client";
// แบบประเมินตนเอง: ระดับ 1–5 รายข้อ คำอธิบาย ไฟล์หลักฐานรายข้อ สรุปท้าย · บันทึกร่างได้แม้ไม่ครบ ส่งเมื่อครบทุกข้อ
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, FloppyDisk, Paperclip, PaperPlaneTilt, Trash, WarningCircle } from "@phosphor-icons/react";
import { Button, Card } from "@/components/ui";
import { withBase } from "@/lib/base-path";
import { LEVEL_SCALE, SELF_STATUS, itemKeys, levelOf, totalOf, type CtForm, type SelfData, type SelfStatus } from "@/lib/contract-eval";
import { addFile, deleteFile, saveSelf } from "../../actions";
import { CT_ACCEPT, checkCtFile, uploadCtFile } from "../../upload";

export type CtFile = { id: string; file_name: string; item_key: string | null; size: number | null };

export function LevelPicker({ name, value, onChange, disabled }: { name: string; value: number | undefined; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label={name} className="grid grid-cols-5 gap-1">
      {[...LEVEL_SCALE].reverse().map((l) => {
        const on = value === l.value;
        return (
          <button key={l.value} type="button" role="radio" aria-checked={on} disabled={disabled} title={l.label}
            onClick={() => onChange(l.value)}
            className={`flex min-h-11 flex-col items-center justify-center rounded-lg border-[1.5px] px-1 text-center leading-tight ${on ? "border-teal-700 bg-teal-700 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-teal-400"} disabled:cursor-default ${disabled && !on ? "opacity-60" : ""}`}>
            <span className="text-base font-bold">{l.value}</span>
            <span className="hidden text-[11px] sm:block">{l.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function FileList({ files, onDelete }: { files: CtFile[]; onDelete?: (f: CtFile) => void }) {
  if (!files.length) return null;
  return (
    <ul className="flex flex-col gap-1">
      {files.map((f) => (
        <li key={f.id} className="flex min-h-10 items-center gap-2 text-sm">
          <Paperclip size={16} className="shrink-0 text-muted" aria-hidden />
          <a href={withBase(`/contract-eval/api/file/${f.id}`)} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate font-semibold text-teal-800 underline">{f.file_name}</a>
          {onDelete && <button type="button" className="inline-flex size-10 items-center justify-center rounded-lg text-red-700 hover:bg-red-50" aria-label={`ลบไฟล์ ${f.file_name}`} onClick={() => onDelete(f)}><Trash size={16} /></button>}
        </li>
      ))}
    </ul>
  );
}

export function SelfForm({ roundId, form, initial, status: statusProp, submittedAt, returnNote, readOnly: readOnlyProp, roundOpen, files }: {
  roundId: string; form: CtForm; initial: SelfData; status: SelfStatus; submittedAt: string | null; returnNote: string | null;
  readOnly: boolean; roundOpen: boolean; files: CtFile[];
}) {
  const router = useRouter();
  // ส่งสำเร็จแล้วล็อกฟอร์มทันที ไม่ต้องรอหน้ารีเฟรช
  const [justSubmitted, setJustSubmitted] = useState(false);
  const status: SelfStatus = justSubmitted ? "submitted" : statusProp;
  const readOnly = readOnlyProp || justSubmitted;
  const [items, setItems] = useState<Record<string, number>>(initial.items ?? {});
  const [notes, setNotes] = useState<Record<string, string>>(initial.notes ?? {});
  const [summary, setSummary] = useState(initial.summary ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileFor, setFileFor] = useState<string>("");

  const total = totalOf(form, items);
  const missing = itemKeys(form).filter((k) => typeof items[k] !== "number").length;
  const payload = (): SelfData => ({ items, notes: Object.fromEntries(Object.entries(notes).filter(([, v]) => v.trim())), summary });

  async function save(submit: boolean) {
    if (submit && !confirm("ส่งการประเมินตนเอง? ส่งแล้วแก้ไขไม่ได้ เว้นแต่ผู้บริหารส่งคืน")) return;
    setBusy(submit ? "submit" : "save"); setError(null); setMsg(null);
    try {
      const r = await saveSelf(roundId, payload(), submit);
      if (!r.ok) setError(r.error);
      else { setMsg(submit ? "ส่งการประเมินตนเองแล้ว" : "บันทึกร่างแล้ว"); if (submit) setJustSubmitted(true); router.refresh(); }
    } catch { setError("บันทึกไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่"); }
    finally { setBusy(null); }
  }

  async function upload(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    if (fileInput.current) fileInput.current.value = "";
    if (!chosen.length) return;
    setError(null); setMsg(null);
    for (const f of chosen) { const bad = checkCtFile(f); if (bad) return setError(bad); }
    setBusy("upload");
    try {
      // บันทึกร่างก่อน เพื่อไม่ให้สิ่งที่พิมพ์ไว้หายเมื่อหน้ารีเฟรช
      const saved = await saveSelf(roundId, payload(), false);
      if (!saved.ok) return setError(saved.error);
      for (const f of chosen) {
        const driveId = await uploadCtFile(f, roundId);
        const r = await addFile(roundId, driveId, fileFor || null);
        if (!r.ok) return setError(`${f.name}: ${r.error}`);
      }
      setMsg(`แนบไฟล์แล้ว ${chosen.length} ไฟล์`);
      router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ"); }
    finally { setBusy(null); }
  }

  async function remove(f: CtFile) {
    if (!confirm(`ลบไฟล์ ${f.file_name}?`)) return;
    setBusy("delete"); setError(null);
    const r = await deleteFile(f.id).catch(() => ({ ok: false as const, error: "ลบไฟล์ไม่สำเร็จ" }));
    setBusy(null);
    if (!r.ok) setError(r.error); else router.refresh();
  }

  const attach = (key: string) => { setFileFor(key); fileInput.current?.click(); };
  const filesOf = (key: string) => files.filter((f) => (f.item_key || "") === key);

  return (
    <div className="flex flex-col gap-4">
      <input ref={fileInput} type="file" multiple accept={CT_ACCEPT} className="hidden" onChange={(e) => upload(e.target.files)} />
      {status === "returned" && returnNote && (
        <p role="alert" className="flex gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950"><WarningCircle size={22} className="shrink-0" />
          <span><b>ส่งคืนให้แก้ไข:</b> {returnNote}</span></p>
      )}
      {status === "submitted" && (
        <p className="flex items-center gap-2 rounded-2xl bg-green-50 p-3 text-sm font-semibold text-green-800"><CheckCircle size={22} weight="fill" />
          ส่งการประเมินตนเองแล้ว{submittedAt ? ` เมื่อ ${new Date(submittedAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" })}` : ""}</p>
      )}
      {!roundOpen && status !== "submitted" && <p className="rounded-2xl bg-slate-100 p-3 text-sm font-semibold">รอบนี้ปิดรับการประเมินตนเองแล้ว</p>}

      {form.domains.map((d, di) => (
        <Card key={d.key}>
          <h2 className="mb-3 text-lg font-semibold">ด้านที่ {di + 1} {d.title} <span className="text-sm font-normal text-muted">({d.items.reduce((s, i) => s + i.weight, 0)} คะแนน)</span></h2>
          <ol className="flex flex-col gap-4">
            {d.items.map((it, ii) => (
              <li key={it.key} className="flex flex-col gap-2 border-t border-slate-100 pt-3 first:border-0 first:pt-0">
                <p className="font-semibold">{di + 1}.{ii + 1} {it.title} <span className="text-xs font-normal text-muted">({it.weight} คะแนน)</span></p>
                <LevelPicker name={`ระดับ ข้อ ${di + 1}.${ii + 1}`} value={items[it.key]} disabled={readOnly}
                  onChange={(v) => setItems((x) => ({ ...x, [it.key]: v }))} />
                {readOnly ? (notes[it.key] ? <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-2 text-sm">{notes[it.key]}</p> : null) : (
                  <textarea aria-label={`คำอธิบาย ข้อ ${di + 1}.${ii + 1}`} className="field-input min-h-20 w-full" maxLength={2000}
                    placeholder="อธิบายผลการปฏิบัติงาน / หลักฐาน (ไม่บังคับ)" value={notes[it.key] ?? ""}
                    onChange={(e) => setNotes((x) => ({ ...x, [it.key]: e.target.value }))} />
                )}
                <FileList files={filesOf(it.key)} onDelete={readOnly ? undefined : remove} />
                {!readOnly && (
                  <div><button type="button" disabled={!!busy} onClick={() => attach(it.key)}
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50">
                    <Paperclip size={16} /> แนบไฟล์หลักฐาน</button></div>
                )}
              </li>
            ))}
          </ol>
        </Card>
      ))}

      <Card>
        <h2 className="mb-2 text-lg font-semibold">สรุปผลการปฏิบัติงานโดยรวม</h2>
        {readOnly ? <p className="whitespace-pre-wrap text-sm">{summary || "-"}</p> : (
          <textarea aria-label="สรุปผลการปฏิบัติงานโดยรวม" className="field-input min-h-28 w-full" maxLength={4000} value={summary} onChange={(e) => setSummary(e.target.value)}
            placeholder="จุดเด่น สิ่งที่พัฒนา และแผนพัฒนาตนเองในปีถัดไป" />
        )}
        <div className="mt-3">
          <p className="mb-1 text-sm font-semibold">ไฟล์ประกอบทั่วไป</p>
          <FileList files={filesOf("")} onDelete={readOnly ? undefined : remove} />
          {!readOnly && <button type="button" disabled={!!busy} onClick={() => attach("")}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50"><Paperclip size={16} /> แนบไฟล์</button>}
        </div>
      </Card>

      <div className="sticky bottom-[calc(var(--nav-h)+1rem)] z-10 flex flex-col gap-2 rounded-2xl border-[1.5px] border-teal-200 bg-white/95 p-3 shadow-lg backdrop-blur">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-sm">คะแนนประเมินตนเอง: <b className="font-display text-xl">{total === null ? "–" : total.toFixed(2)}</b> / 100{total !== null && <> · <b>{levelOf(total)}</b></>}</span>
          {missing > 0 && <span className="text-sm text-amber-800">ยังไม่ได้เลือกระดับ {missing} ข้อ</span>}
          <span className="text-xs text-muted">สถานะ: {SELF_STATUS[status]}</span>
        </div>
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
        {msg && <p role="status" className="flex items-center gap-1 text-sm font-semibold text-green-700"><CheckCircle size={18} weight="fill" />{msg}</p>}
        {busy === "upload" && <p role="status" className="text-sm text-muted">กำลังอัปโหลดไฟล์…</p>}
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={!!busy} onClick={() => save(false)}><FloppyDisk size={20} /> {busy === "save" ? "กำลังบันทึก…" : "บันทึกร่าง"}</Button>
            <Button disabled={!!busy || missing > 0} onClick={() => save(true)}><PaperPlaneTilt size={20} /> {busy === "submit" ? "กำลังส่ง…" : "ส่งการประเมิน"}</Button>
          </div>
        )}
      </div>
    </div>
  );
}
