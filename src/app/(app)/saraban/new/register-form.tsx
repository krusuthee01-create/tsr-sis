"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Crosshair, FilePdf, LockSimple, Paperclip, UploadSimple, WarningCircle, X } from "@phosphor-icons/react";
import { Button, Card, Field, SectionTitle } from "@/components/ui";
import { useToast } from "@/components/toast";
import { formatThaiDate, todayISO } from "@/lib/thai-date";
import { CATEGORIES, CATEGORY_LABEL, DOC_TYPE_LABEL, DOC_TYPES, URGENCY_LABEL, type Category, type DocType, type Urgency } from "@/lib/saraban/types";
import { suggestCategory } from "@/lib/saraban/category";
import { validateRegister, type RegisterInput } from "@/lib/saraban/register";
import { findDuplicates, orgCategory, orgSuggestions, registerBook, type DuplicateBook } from "../actions";
import type { PlaceBox } from "@/lib/saraban/book";
import { attachPdf, prepareReceiveStamp, readPdf, spotFromBox, type Picked, type PreparedEndorsement } from "../pdf-client";
import { Sheet } from "../book/[id]/endorse-panel";
import { ATTACH_ACCEPT, checkAttachments } from "@/lib/saraban/attachments";
import { uploadAttachments } from "../upload";
import { PlacementPicker } from "../book/[id]/placement-picker";
import { ThaiDateInput } from "@/components/thai-date-input";

type Errors = Partial<Record<keyof RegisterInput | "file", string>>;

const URGENCY_ACTIVE: Record<Urgency, string> = {
  0: "border-slate-600 bg-slate-600 text-white",
  1: "border-amber-500 bg-amber-500 text-white",
  2: "border-orange-600 bg-orange-600 text-white",
  3: "border-red-600 bg-red-600 text-white",
};

function fmtSize(n: number) {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

export function RegisterForm({ schoolName }: { schoolName: string }) {
  const router = useRouter();
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  // สิ่งที่ส่งมาด้วย (ถ้ามี): อัปโหลดหลังไฟล์หนังสือสำเร็จ
  const [extras, setExtras] = useState<File[]>([]);
  const extrasInput = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [f, setF] = useState({
    docNo: "", docDate: "", fromOrg: "", toText: `ผู้อำนวยการ${schoolName}`, subject: "",
    urgency: 0 as Urgency, secret: false, dueDate: "", receiveNo: "",
    docType: "external" as DocType, refText: "", detail: "",
  });
  const [errors, setErrors] = useState<Errors>({});
  // กลุ่มงาน: ระบบเลือกตามคำแนะนำให้ก่อน จนกว่าธุรการจะเลือกเอง
  const [pickedCat, setPickedCat] = useState<Category | null>(null);
  const [orgCat, setOrgCat] = useState<Category | null>(null);
  const [orgs, setOrgs] = useState<string[]>([]);
  const [dupes, setDupes] = useState<DuplicateBook[]>([]);
  const [step, setStep] = useState<string | null>(null);
  const busy = step !== null;
  const submitting = useRef(false); // กันกดซ้ำก่อน state อัปเดต
  // ตำแหน่งตรารับ: ค่าเริ่มต้นมุมขวาบนหน้าแรก · แตะเลือกใหม่ได้ (ไม่ทับครุฑ/หัวหนังสือ)
  const [stamp, setStamp] = useState<{ prepared: PreparedEndorsement; box: PlaceBox; custom: boolean } | null>(null);
  const [placing, setPlacing] = useState(false);
  const [draftBox, setDraftBox] = useState<PlaceBox | null>(null);

  async function openPlacement() {
    if (!picked || picked.encrypted) return;
    try {
      const s = stamp ?? { ...(await prepareReceiveStamp(picked, schoolName)), custom: false };
      setStamp(s);
      setDraftBox(s.box);
      setPlacing(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : "แสดงตัวอย่างตรารับไม่ได้", "error");
    }
  }

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  // รายชื่อหน่วยงานที่เคยส่ง (เติมช่อง "จาก" อัตโนมัติ)
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      orgSuggestions(f.fromOrg.trim()).then((r) => alive && setOrgs(r)).catch(() => {});
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [f.fromOrg]);

  // กลุ่มงานของหนังสือครั้งก่อนจากหน่วยงานนี้ (ใช้แนะนำ)
  useEffect(() => {
    let alive = true;
    const org = f.fromOrg.trim();
    if (!org) { setOrgCat(null); return; }
    const t = setTimeout(() => {
      orgCategory(org).then((r) => alive && setOrgCat(r)).catch(() => {});
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [f.fromOrg]);
  const suggestion = suggestCategory(f.subject, orgCat);
  const category: Category | null = pickedCat ?? suggestion?.category ?? null;

  // เตือนเลขที่หนังสือซ้ำ (ไม่ห้ามลงรับ)
  useEffect(() => {
    let alive = true;
    if (!f.docNo.trim()) { setDupes([]); return; }
    const t = setTimeout(() => {
      findDuplicates(f.docNo, f.fromOrg).then((r) => alive && setDupes(r)).catch(() => {});
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [f.docNo, f.fromOrg]);

  // กันปิดหน้าระหว่างอัปโหลด
  useEffect(() => {
    if (!busy) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [busy]);

  async function pick(file: File | undefined) {
    if (!file || busy) return;
    setReading(true);
    setErrors((e) => ({ ...e, file: undefined }));
    try {
      setPicked(await readPdf(file));
      setStamp(null);
    } catch (err) {
      setPicked(null);
      setErrors((e) => ({ ...e, file: err instanceof Error ? err.message : "เปิดไฟล์ไม่ได้" }));
    } finally {
      setReading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || submitting.current) return;
    submitting.current = true;
    try {
      await doSubmit();
    } finally {
      submitting.current = false;
    }
  }

  async function doSubmit() {
    const receiveNo = f.receiveNo.trim() ? Number(f.receiveNo) : null;
    const input: RegisterInput = {
      docNo: f.docNo, docDate: f.docDate, fromOrg: f.fromOrg, toText: f.toText, subject: f.subject,
      urgency: f.urgency, secret: f.secret, dueDate: f.dueDate, receiveNo,
      docType: f.docType, refText: f.refText, detail: f.detail, category,
    };
    const errs: Errors = validateRegister(input);
    if (!picked) errs.file = "กรุณาแนบไฟล์หนังสือ (PDF)";
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      toast("กรุณาตรวจข้อมูลที่ทำเครื่องหมายสีแดง", "error");
      return;
    }
    const pdf = picked!;

    setStep("กำลังออกเลขรับ…");
    const res = await registerBook(input);
    if (!res.ok) {
      setStep(null);
      if (receiveNo != null && res.error.includes("เลขรับ")) setErrors((x) => ({ ...x, receiveNo: res.error }));
      toast(res.error, "error");
      return;
    }
    const no = `${res.receiveNo}/${res.year}`;
    const go = () => router.push(`/saraban/book/${res.id}`);

    // ได้เลขรับแล้ว: อัปโหลดล้มเหลวก็ยังไปหน้าหนังสือ (มีปุ่ม "แนบไฟล์อีกครั้ง")
    const spot = stamp?.custom ? spotFromBox(stamp.box, stamp.prepared.pages[stamp.box.page]) : undefined;
    const r = await attachPdf(pdf, { schoolName, receiveNo: res.receiveNo, year: res.year, receivedAt: res.receivedAt, bookId: res.id },
      (t) => setStep(`ได้เลขรับ ${no} · ${t}`), spot);
    // สิ่งที่ส่งมาด้วย: ไม่ขึ้นกับไฟล์หนังสือ (เล่มมีแล้ว) ล้มเหลวไม่ทำให้การลงรับล้ม — เพิ่มอีกครั้งได้ในหน้าหนังสือ
    let extraFailed = 0;
    if (extras.length > 0) {
      const up = await uploadAttachments(res.id, extras, (d, n) => setStep(`ได้เลขรับ ${no} · กำลังอัปโหลดสิ่งที่ส่งมาด้วย ${d}/${n}`));
      extraFailed = up.failed.length;
    }
    const extraNote = extraFailed > 0 ? ` · แนบสิ่งที่ส่งมาด้วยไม่สำเร็จ ${extraFailed} ไฟล์` : "";
    if (!r.ok) {
      const what = r.stage === "upload" ? "อัปโหลดไฟล์ไม่สำเร็จ" : "ประทับตรารับไม่สำเร็จ";
      toast(`ลงรับแล้ว เลขรับ ${no} แต่${what} (${r.error}) กรุณากด "แนบไฟล์อีกครั้ง" ในหน้าหนังสือ${extraNote}`, "error");
      return go();
    }
    if (extraFailed > 0) toast(`ลงรับแล้ว เลขรับ ${no} แต่แนบสิ่งที่ส่งมาด้วยไม่สำเร็จ ${extraFailed} ไฟล์ กรุณาเพิ่มอีกครั้งในหน้าหนังสือ`, "error");
    else if (!r.stamped) toast(`ลงรับแล้ว เลขรับ ${no} — ไฟล์ PDF ถูกล็อกไว้ จึงประทับตรารับลงไฟล์ไม่ได้ (เก็บต้นฉบับไว้แล้ว)`, "info");
    else toast(`ลงรับแล้ว เลขรับ ${no}`);
    go();
  }

  const invalid = (k: keyof Errors) => (errors[k] ? true : undefined);

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Card>
        <SectionTitle>1. ไฟล์หนังสือ</SectionTitle>
        {picked ? (
          <div className="flex items-center gap-3 rounded-2xl border-[1.5px] border-line p-3">
            <FilePdf size={40} weight="duotone" className="shrink-0 text-red-600" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{picked.file.name}</p>
              <p className="text-sm text-muted">{picked.pages} หน้า · {fmtSize(picked.file.size)}
                {picked.encrypted && <span className="text-amber-800"> · ไฟล์ถูกล็อก ประทับตรารับลงไฟล์ไม่ได้</span>}</p>
            </div>
            <button type="button" aria-label="เอาไฟล์ออก" disabled={busy} onClick={() => { setPicked(null); setStamp(null); }}
              className="flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-40">
              <X size={20} />
            </button>
          </div>
        ) : (
          <label htmlFor="saraban-file"
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); pick(e.dataTransfer.files[0]); }}
            className={`flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-center ${dragOver ? "border-navy-700 bg-sky-50" : errors.file ? "border-red-400 bg-red-50" : "border-sky-300 bg-white hover:bg-sky-50"}`}>
            <UploadSimple size={36} weight="duotone" className="text-navy-700" />
            <span className="font-semibold">{reading ? "กำลังตรวจไฟล์…" : "ลากไฟล์ PDF มาวางที่นี่ หรือแตะเพื่อเลือกไฟล์"}</span>
            <span className="text-sm text-muted">ไฟล์ PDF ไม่เกิน 30 MB</span>
          </label>
        )}
        <input ref={fileInput} id="saraban-file" type="file" accept="application/pdf,.pdf" className="sr-only" disabled={busy}
          onChange={(e) => pick(e.target.files?.[0])} />
        {errors.file && <p className="mt-2 text-sm font-medium text-red-700" role="alert">{errors.file}</p>}
        {picked && !picked.encrypted && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
            <span className="text-sm">
              ตำแหน่งตรารับ: <strong>{stamp?.custom ? `หน้า ${stamp.box.page + 1} (เลือกเอง)` : "มุมขวาบน หน้า 1"}</strong>
            </span>
            <Button type="button" variant="secondary" disabled={busy} onClick={openPlacement}>
              <Crosshair size={18} weight="bold" /> เลือกตำแหน่ง
            </Button>
          </div>
        )}
        <div className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
          <p className="flex items-center gap-1.5 font-semibold"><Paperclip size={18} aria-hidden /> สิ่งที่ส่งมาด้วย (ถ้ามี)</p>
          {extras.length > 0 && (
            <ul className="flex flex-col gap-1">
              {extras.map((x, i) => (
                <li key={`${x.name}-${i}`} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-1">
                  <span className="min-w-0 flex-1 break-words text-[0.9375rem]">{x.name} <span className="text-sm text-muted">· {fmtSize(x.size)}</span></span>
                  <button type="button" aria-label={`เอา ${x.name} ออก`} disabled={busy} onClick={() => setExtras((xs) => xs.filter((_, k) => k !== i))}
                    className="flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-40"><X size={18} /></button>
                </li>
              ))}
            </ul>
          )}
          <label htmlFor="saraban-attachments" className="sr-only">เลือกไฟล์ที่ส่งมาด้วย</label>
          <input ref={extrasInput} id="saraban-attachments" type="file" multiple accept={ATTACH_ACCEPT} className="sr-only" disabled={busy}
            onChange={(e) => {
              const chosen = [...(e.target.files ?? [])];
              if (extrasInput.current) extrasInput.current.value = "";
              const next = [...extras, ...chosen];
              const check = checkAttachments(next.map((x) => ({ name: x.name, size: x.size })));
              if (!check.ok) return toast(check.error, "error");
              setExtras(next);
            }} />
          <Button type="button" variant="secondary" className="self-start" disabled={busy} onClick={() => extrasInput.current?.click()}>
            <Paperclip size={18} weight="bold" /> เพิ่มไฟล์ที่ส่งมาด้วย
          </Button>
          <p className="text-sm text-muted">เช่น คำสั่ง แบบฟอร์ม ภาพ · PDF รูปภาพ (JPG/PNG) Word หรือ Excel · ไม่เกิน 10 ไฟล์</p>
        </div>
      </Card>
      <Sheet open={placing} onClose={() => setPlacing(false)} title="แตะเลือกตำแหน่งตรารับ" wide>
        {stamp && draftBox && (
          <div className="flex flex-col gap-3">
            <PlacementPicker prepared={stamp.prepared} value={{ appendPage: false, box: draftBox }} what="ตรารับ" allowAppend={false}
              onChange={(p) => setDraftBox(p.box)} />
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" onClick={() => { setPlacing(false); setStamp(null); }}>
                ใช้มุมขวาบน
              </Button>
              <Button type="button" onClick={() => { setStamp({ ...stamp, box: draftBox, custom: true }); setPlacing(false); }}>ยืนยันตำแหน่ง</Button>
            </div>
          </div>
        )}
      </Sheet>

      <Card className="flex flex-col gap-4">
        <SectionTitle>2. รายละเอียดหนังสือ</SectionTitle>
        <Field label="ชนิดหนังสือ" htmlFor="docType">
          <select id="docType" className="field-input" value={f.docType} onChange={(e) => set("docType", e.target.value as DocType)}>
            {DOC_TYPES.map((t) => <option key={t} value={t}>{DOC_TYPE_LABEL[t]}</option>)}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Field label="เลขที่หนังสือ" htmlFor="docNo" error={errors.docNo} hint="เช่น ศธ 04147/ว 123">
              <input id="docNo" className="field-input" value={f.docNo} maxLength={100} aria-invalid={invalid("docNo")} onChange={(e) => set("docNo", e.target.value)} />
            </Field>
            {dupes.length > 0 && (
              <div className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
                <p className="flex items-center gap-1.5 font-semibold"><WarningCircle size={18} weight="fill" /> เลขที่หนังสือนี้ลงรับแล้วในปีนี้</p>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {dupes.slice(0, 3).map((d) => (
                    <li key={d.id}>
                      <Link href={`/saraban/book/${d.id}`} target="_blank" className="underline">รับที่ {d.receive_no}</Link> · {d.subject} ({formatThaiDate(todayISO(new Date(d.received_at)))})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <Field label="ลงวันที่" htmlFor="docDate" error={errors.docDate}>
            <ThaiDateInput id="docDate" value={f.docDate} invalid={!!invalid("docDate")} onChange={(d) => set("docDate", d)} />
          </Field>
        </div>
        <Field label="จาก (หน่วยงานที่ส่ง)" htmlFor="fromOrg" required error={errors.fromOrg} hint="พิมพ์บางส่วนแล้วเลือกจากหน่วยงานที่เคยส่ง">
          <input id="fromOrg" className="field-input" list="saraban-orgs" autoComplete="off" value={f.fromOrg} maxLength={300}
            aria-invalid={invalid("fromOrg")} onChange={(e) => set("fromOrg", e.target.value)} />
          <datalist id="saraban-orgs">{orgs.map((o) => <option key={o} value={o} />)}</datalist>
        </Field>
        <Field label="ถึง" htmlFor="toText" error={errors.toText}>
          <input id="toText" className="field-input" value={f.toText} maxLength={300} aria-invalid={invalid("toText")} onChange={(e) => set("toText", e.target.value)} />
        </Field>
        <Field label="เรื่อง" htmlFor="subject" required error={errors.subject}>
          <textarea id="subject" className="field-input" rows={2} value={f.subject} maxLength={1000} aria-invalid={invalid("subject")} onChange={(e) => set("subject", e.target.value)} />
        </Field>
        <Field label="อ้างถึง (ถ้ามี)" htmlFor="refText" error={errors.refText}>
          <input id="refText" className="field-input" value={f.refText} maxLength={500} aria-invalid={invalid("refText")} onChange={(e) => set("refText", e.target.value)} />
        </Field>
        <Field label="รายละเอียด / สาระสำคัญ (ถ้ามี)" htmlFor="detail" error={errors.detail}>
          <textarea id="detail" className="field-input" rows={2} value={f.detail} maxLength={3000} aria-invalid={invalid("detail")} onChange={(e) => set("detail", e.target.value)} />
        </Field>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-semibold">ชั้นความเร็ว</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([0, 1, 2, 3] as Urgency[]).map((u) => (
              <label key={u} className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-[1.5px] px-3 font-semibold ${f.urgency === u ? URGENCY_ACTIVE[u] : "border-slate-300 bg-white text-slate-700"}`}>
                <input type="radio" name="urgency" className="sr-only" checked={f.urgency === u} onChange={() => set("urgency", u)} />
                {URGENCY_LABEL[u]}
              </label>
            ))}
          </div>
          {errors.urgency && <p className="text-sm font-medium text-red-700" role="alert">{errors.urgency}</p>}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="กำหนดเสร็จ" htmlFor="dueDate" error={errors.dueDate} hint="ถ้ามี ระบบจะเตือนผู้รับเมื่อใกล้ครบกำหนด">
            <ThaiDateInput id="dueDate" value={f.dueDate} invalid={!!invalid("dueDate")} onChange={(d) => set("dueDate", d)} clearable placeholder="ไม่กำหนด" />
          </Field>
          <label className="flex min-h-12 cursor-pointer items-center gap-3 self-start rounded-xl border-[1.5px] border-line px-3 py-2 sm:mt-7">
            <input type="checkbox" className="size-5" checked={f.secret} onChange={(e) => set("secret", e.target.checked)} />
            <span>
              <span className="flex items-center gap-1.5 font-semibold"><LockSimple size={18} weight="fill" className="text-red-700" /> หนังสือลับ</span>
              <span className="block text-sm text-muted">เห็นเฉพาะ ผอ. ธุรการ และผู้ได้รับมอบหมาย</span>
            </span>
          </label>
        </div>

        <details className="rounded-xl border-[1.5px] border-line px-3 py-2" open={!!errors.receiveNo || undefined}>
          <summary className="flex min-h-10 cursor-pointer items-center text-sm font-semibold">กำหนดเลขรับเอง (ปกติไม่ต้องกรอก ระบบออกเลขถัดไปให้)</summary>
          <div className="pt-2">
            <Field label="เลขรับ" htmlFor="receiveNo" error={errors.receiveNo}>
              <input id="receiveNo" type="number" inputMode="numeric" min={1} className="field-input" value={f.receiveNo}
                aria-invalid={invalid("receiveNo")} onChange={(e) => set("receiveNo", e.target.value)} />
            </Field>
          </div>
        </details>
      </Card>

      <Card className={`flex flex-col gap-3 border-2 ${errors.category ? "border-red-600" : "border-navy-700"}`}>
        <fieldset className="flex flex-col gap-3" aria-describedby="cat-help">
          <legend className="mb-1 text-lg font-bold">3. กลุ่มงาน (แฟ้มจัดเก็บ) <span className="text-red-700" aria-hidden>*</span><span className="sr-only">(จำเป็น)</span></legend>
          {suggestion && (
            <p className="rounded-xl bg-navy-50 px-3 py-2 text-sm text-navy-800">
              ระบบแนะนำ <b>{CATEGORY_LABEL[suggestion.category]}</b> — {suggestion.reason}
              {pickedCat && pickedCat !== suggestion.category && (
                <> · <button type="button" className="font-semibold underline" onClick={() => { setPickedCat(null); setErrors((e) => ({ ...e, category: undefined })); }}>ใช้คำแนะนำ</button></>
              )}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {CATEGORIES.map((c) => (
              <label key={c} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border-[1.5px] px-3 text-[0.9375rem] ${category === c ? "border-2 border-green-700 bg-green-50 font-bold text-green-900" : "border-slate-300 bg-white"}`}>
                <input type="radio" name="category" className="size-[1.125rem]" checked={category === c}
                  onChange={() => { setPickedCat(c); setErrors((e) => ({ ...e, category: undefined })); }} />
                {CATEGORY_LABEL[c]}
              </label>
            ))}
          </div>
          {errors.category && <p className="text-sm font-medium text-red-700" role="alert">{errors.category}</p>}
          <ul id="cat-help" className="list-disc pl-5 text-sm text-muted">
            <li>เมื่อผู้รับอ่านครบแล้ว 7 วัน (หรือเลยกำหนดส่ง) หนังสือเข้าแฟ้ม{category ? <b> {CATEGORY_LABEL[category]}</b> : "นี้"}เองโดยไม่ต้องเลือกซ้ำ</li>
            <li>แก้กลุ่มงานภายหลังได้ในหน้าหนังสือ หรือเลือกหลายเรื่องพร้อมกันในหน้ารายการ</li>
          </ul>
        </fieldset>
      </Card>

      <div className="sticky bottom-[calc(var(--nav-h)+1rem)] z-10">
        <Button type="submit" size="lg" className="w-full shadow-lg" disabled={busy || reading}>
          {busy ? <><span className="size-5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden /> {step}</> : "ลงรับ"}
        </Button>
      </div>
    </form>
  );
}
