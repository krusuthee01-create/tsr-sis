"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowSquareOut, CheckCircle, FileText, LinkSimple, PaperPlaneTilt, Trash, ArrowUUpLeft, UploadSimple, X } from "@phosphor-icons/react";
import { Badge, Button, Field } from "@/components/ui";
import { withBase } from "@/lib/base-path";
import { formatThaiDateTime } from "@/lib/thai-date";
import { LEARNING_AREAS, ROUND_INFO, ROUNDS, SUB_STATUS, type Round, type SubStatus } from "@/lib/pa";
import { deleteSubmission, reviewSubmission, submitLink, submitWithFile } from "./actions";
import { checkPaFile, PA_ACCEPT, uploadToDrive } from "./upload";

const Err = ({ msg }: { msg: string | null }) => (msg ? <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{msg}</p> : null);

/** ฟอร์มส่งงาน วPA — ไฟล์ และ/หรือ ลิงก์ อย่างน้อย 1 อย่าง */
export function SubmitForm({ year, open, defaultArea }: { year: number; open: Record<Round, { open: boolean; reason: string }>; defaultArea: string }) {
  const router = useRouter();
  const first = ROUNDS.find((r) => open[r].open) ?? "PA1";
  const [round, setRound] = useState<Round>(first);
  const [title, setTitle] = useState("");
  const [area, setArea] = useState(defaultArea);
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const st = open[round];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setDone(null);
    if (!title.trim()) return setError("กรุณาระบุชื่อเอกสาร");
    if (!file && !url.trim()) return setError("กรุณาแนบไฟล์หรือลิงก์อย่างน้อย 1 อย่าง");
    if (url.trim() && !/^https:\/\/\S+$/i.test(url.trim())) return setError("ลิงก์ต้องขึ้นต้นด้วย https://");
    if (file) { const bad = checkPaFile(file); if (bad) return setError(bad); }
    setBusy(true);
    const input = { year, round, title: title.trim(), learning_area: area, external_url: url.trim() };
    try {
      const r = file ? await submitWithFile(input, await uploadToDrive(file, { target: "submission", year, round })) : await submitLink(input);
      if (!r.ok) throw new Error(r.error);
      setDone(`ส่ง ${round} เรียบร้อยแล้ว`);
      setTitle(""); setUrl(""); setFile(null);
      router.refresh();
    } catch (err) {
      setError((err as Error).message || "ส่งงานไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold">รอบการส่งงาน <span className="text-red-600">*</span></legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {ROUNDS.map((r) => (
            <label key={r} className={`flex min-h-14 cursor-pointer items-start gap-2 rounded-xl border-[1.5px] p-2.5 ${round === r ? "border-indigo-700 bg-indigo-50" : "border-slate-300 bg-white"} ${open[r].open ? "" : "opacity-60"}`}>
              <input type="radio" name="round" value={r} checked={round === r} onChange={() => setRound(r)} className="mt-1 size-4 accent-indigo-700" />
              <span className="min-w-0">
                <span className="block font-bold">{r} · {ROUND_INFO[r].short}</span>
                <span className={`block text-xs ${open[r].open ? "text-green-700" : "text-red-700"}`}>{open[r].reason}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="ชื่อเอกสาร / รายละเอียด" htmlFor="pa-title" required hint={`เช่น ${ROUND_INFO[round].title} ปีงบประมาณ ${year}`}>
          <input id="pa-title" className="field-input" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="กลุ่มสาระการเรียนรู้ / งาน" htmlFor="pa-area">
          <select id="pa-area" className="field-input" value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">— ไม่ระบุ —</option>
            {[...new Set([...LEARNING_AREAS, ...(defaultArea ? [defaultArea] : [])])].map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="ไฟล์เอกสาร" htmlFor="pa-file" hint="PDF Word Excel PowerPoint หรือรูปภาพ ไม่เกิน 30 MB">
          <div className="flex min-h-12 items-center gap-2 rounded-xl border-[1.5px] border-slate-300 bg-white p-1.5 focus-within:border-indigo-700 focus-within:ring-2 focus-within:ring-indigo-200">
            <label htmlFor="pa-file" className="inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-50 px-3 font-semibold text-indigo-800 hover:bg-indigo-100">
              <UploadSimple size={18} aria-hidden /> เลือกไฟล์
            </label>
            <span className={`min-w-0 flex-1 truncate text-sm ${file ? "" : "text-muted"}`}>{file ? file.name : "ยังไม่ได้เลือกไฟล์"}</span>
            {file && (
              <button type="button" aria-label={`เอา ${file.name} ออก`} onClick={() => setFile(null)} className="flex size-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"><X size={18} /></button>
            )}
            <input id="pa-file" type="file" accept={PA_ACCEPT} className="sr-only"
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
          </div>
        </Field>
        <Field label="หรือ ลิงก์ (Canva, YouTube, Google Drive, Google Sites)" htmlFor="pa-url" hint="ไม่บังคับ หากแนบไฟล์แล้ว">
          <input id="pa-url" type="url" inputMode="url" className="field-input" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
        </Field>
      </div>
      <Err msg={error} />
      {done && <p role="status" className="flex items-center gap-2 rounded-xl bg-green-50 px-3 py-2 text-sm font-semibold text-green-800"><CheckCircle size={20} weight="fill" /> {done}</p>}
      <div>
        <Button type="submit" disabled={busy || !st.open} size="lg">
          <PaperPlaneTilt size={20} /> {busy ? "กำลังอัปโหลดและบันทึก…" : st.open ? `ส่ง ${round}` : `${round} ${st.reason}`}
        </Button>
      </div>
    </form>
  );
}

export type SubItem = {
  id: string; round: Round; title: string; learning_area: string | null; href: string; is_file: boolean; file_name: string | null;
  status: SubStatus; review_note: string | null; created_at: string; owner?: string; owner_sub?: string; legacy: boolean;
};

/** รายการส่งงาน — role owner: ลบได้ก่อนรับทราบ · admin: รับทราบ/ส่งกลับ/ลบ */
export function SubList({ items, role, empty }: { items: SubItem[]; role: "owner" | "admin" | "viewer"; empty?: React.ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [returning, setReturning] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function run(id: string, fn: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setBusy(id); setError(null);
    const r = await fn();
    setBusy(null);
    if (!r.ok) return setError(r.error);
    setReturning(null); setNote("");
    router.refresh();
  }

  if (!items.length) return <>{empty ?? <p className="text-sm text-muted">ยังไม่มีรายการ</p>}</>;
  return (
    <div className="flex flex-col gap-2">
      <Err msg={error} />
      <ul className="divide-y divide-slate-100">
        {items.map((s) => {
          const tone = SUB_STATUS[s.status].tone;
          return (
            <li key={s.id} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                <span className="rounded-lg bg-indigo-700 px-2 py-0.5 text-sm font-bold text-white">{s.round}</span>
                <div className="min-w-0 flex-1 basis-56">
                  {s.owner && <p className="font-semibold">{s.owner}{s.owner_sub && <span className="font-normal text-muted"> · {s.owner_sub}</span>}</p>}
                  <p className={s.owner ? "text-[0.9375rem]" : "font-semibold"}>{s.title}</p>
                  <p className="text-xs text-muted">
                    {formatThaiDateTime(s.created_at)}{s.learning_area ? ` · ${s.learning_area}` : ""}{s.legacy ? " · ระบบเดิม" : ""}
                  </p>
                </div>
                <Badge tone={tone}>{SUB_STATUS[s.status].label}</Badge>
              </div>
              {s.review_note && s.status === "returned" && <p className="rounded-lg bg-red-50 px-3 py-1.5 text-sm text-red-800">สิ่งที่ต้องแก้ไข: {s.review_note}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <a href={s.is_file ? withBase(s.href) : s.href} target="_blank" rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border-[1.5px] border-slate-300 bg-white px-3 text-sm font-semibold text-navy-800 hover:bg-slate-50">
                  {s.is_file ? <FileText size={18} /> : <LinkSimple size={18} />}
                  <span className="max-w-[14rem] truncate">{s.is_file ? s.file_name || "เปิดไฟล์" : "เปิดลิงก์"}</span>
                  <ArrowSquareOut size={14} aria-hidden />
                </a>
                {role === "admin" && s.status !== "acknowledged" && (
                  <Button size="sm" variant="success" disabled={busy === s.id} onClick={() => run(s.id, () => reviewSubmission(s.id, "acknowledged", ""))}>
                    <CheckCircle size={18} /> รับทราบ
                  </Button>
                )}
                {role === "admin" && s.status !== "returned" && (
                  <Button size="sm" variant="secondary" disabled={busy === s.id} onClick={() => { setReturning(returning === s.id ? null : s.id); setNote(""); }}>
                    <ArrowUUpLeft size={18} /> ส่งกลับแก้ไข
                  </Button>
                )}
                {role === "admin" && s.status === "acknowledged" && (
                  <Button size="sm" variant="ghost" disabled={busy === s.id} onClick={() => run(s.id, () => reviewSubmission(s.id, "submitted", ""))}>ยกเลิกรับทราบ</Button>
                )}
                {(role === "admin" || (role === "owner" && s.status !== "acknowledged")) && (
                  <Button size="sm" variant="ghost" className="text-red-700" disabled={busy === s.id}
                    onClick={() => window.confirm(`ลบรายการ ${s.round} “${s.title}”?`) && run(s.id, () => deleteSubmission(s.id))}>
                    <Trash size={18} /> ลบ
                  </Button>
                )}
              </div>
              {returning === s.id && (
                <div className="flex flex-col gap-2 rounded-xl bg-slate-50 p-3">
                  <Field label="สิ่งที่ต้องแก้ไข" htmlFor={`note-${s.id}`} required>
                    <textarea id={`note-${s.id}`} className="field-input min-h-20" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
                  </Field>
                  <div className="flex gap-2">
                    <Button size="sm" variant="danger" disabled={busy === s.id || !note.trim()} onClick={() => run(s.id, () => reviewSubmission(s.id, "returned", note))}>ส่งกลับ</Button>
                    <Button size="sm" variant="secondary" onClick={() => setReturning(null)}>ยกเลิก</Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

