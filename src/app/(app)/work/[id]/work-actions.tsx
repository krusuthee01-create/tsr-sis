"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Robot, Trash, UploadSimple } from "@phosphor-icons/react";
import { Button, Card, SectionTitle } from "@/components/ui";
import { AI_GEM_URL, QUICK_TEXT, type WorkKind, type WorkStatus } from "@/lib/work";
import { deleteWork, removeWorkFile, reviewWork } from "../actions";
import { WORK_ACCEPT, checkWorkFile, shrinkPhoto, uploadWorkFile } from "../upload";

/** เจ้าของงาน: แนบไฟล์เพิ่ม/ไฟล์ที่แก้ไข · ลบงาน (deleteOnly = แสดงเฉพาะปุ่มลบ) */
export function OwnerActions({ id, status, deleteOnly, training }: { id: string; status: WorkStatus; deleteOnly?: boolean; training?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(list: FileList | null) {
    const files = [...(list ?? [])];
    const bad = files.map(checkWorkFile).find(Boolean);
    if (bad) return setError(bad);
    setError(null);
    try {
      for (let i = 0; i < files.length; i++) {
        setBusy(`กำลังอัปโหลด ${i + 1}/${files.length}…`);
        await uploadWorkFile(id, training ? await shrinkPhoto(files[i]) : files[i]);
      }
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!confirm("ลบงานนี้และไฟล์ทั้งหมด? (ไฟล์ใน Google Drive จะย้ายไปถังขยะ)")) return;
    setBusy("กำลังลบ…");
    const r = await deleteWork(id);
    if (!r.ok) { setBusy(null); return setError(r.error); }
    router.push(training ? "/training" : "/work");
    router.refresh();
  }

  if (deleteOnly) {
    return (
      <div className="flex flex-col gap-2">
        <Button type="button" variant="ghost" onClick={remove} disabled={Boolean(busy)} className="self-start text-red-700"><Trash size={18} /> {busy ?? "ลบงานนี้"}</Button>
        {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      </div>
    );
  }
  return (
    <div className="mt-3 flex flex-col gap-2">
      <label className={`inline-flex min-h-11 cursor-pointer items-center gap-2 self-start rounded-xl px-4 font-bold text-white ${busy ? "bg-slate-400" : "bg-navy-700 hover:bg-navy-800"}`}>
        <UploadSimple size={20} weight="bold" />
        {busy ?? (training ? "แนบภาพ / ไฟล์เพิ่ม" : status === "returned" ? "แนบไฟล์ที่แก้ไขแล้ว (ส่งตรวจอีกครั้ง)" : status === "draft" ? "แนบไฟล์และส่งงาน" : "แนบไฟล์เพิ่ม")}
        <input type="file" accept={WORK_ACCEPT} multiple className="sr-only" aria-label={training ? "แนบภาพหรือไฟล์" : undefined} disabled={Boolean(busy)} onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
      </label>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}

export function RemoveFileButton({ fileId, name }: { fileId: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" aria-label={`ลบไฟล์ ${name}`} disabled={busy} className="rounded-lg p-1.5 text-red-700 hover:bg-red-50 disabled:opacity-50"
      onClick={async () => {
        if (!confirm(`ลบไฟล์ ${name}?`)) return;
        setBusy(true);
        const r = await removeWorkFile(fileId);
        setBusy(false);
        if (!r.ok) alert(r.error); else router.refresh();
      }}>
      <Trash size={18} />
    </button>
  );
}

type Review = { strength: string; development: string; suggestion: string };

/** ผอ. ตรวจงาน: จุดเด่น / จุดที่ควรพัฒนา / ข้อเสนอแนะ → อนุมัติ หรือ ส่งคืนแก้ไข */
export function ReviewPanel({ id, kind, status, initial }: { id: string; kind: WorkKind; status: WorkStatus; initial: Review }) {
  const router = useRouter();
  const [r, setR] = useState<Review>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const plan = kind === "lesson_plan";
  const media = kind === "teaching_media";
  const research = kind === "research";
  const rich = plan || media || research; // มีจุดเด่น/จุดที่ควรพัฒนา
  const input = "field-input w-full";

  async function save(s: "approved" | "returned" | "pending") {
    setBusy(true);
    setMsg(null);
    const res = await reviewWork(id, s, rich ? r : { suggestion: r.suggestion });
    setBusy(false);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setMsg({ ok: true, text: s === "approved" ? (media ? "อนุมัติแล้ว สื่อขึ้นคลังสื่อการเรียนรู้ แจ้งครูเรียบร้อย" : research ? "อนุมัติแล้ว งานวิจัยขึ้นคลังวิจัย แจ้งครูเรียบร้อย" : "อนุมัติแล้ว แจ้งครูเรียบร้อย") : s === "returned" ? "ส่งคืนแก้ไขแล้ว แจ้งครูเรียบร้อย" : "เปลี่ยนเป็นรอตรวจแล้ว" });
    router.refresh();
  }

  return (
    <Card className="flex flex-col gap-3 border-2 border-sky-200">
      <SectionTitle action={plan ? (
        <a href={AI_GEM_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-violet-100 px-2 py-1 text-sm font-semibold text-violet-900 hover:bg-violet-200"><Robot size={16} /> ช่วยวิเคราะห์ด้วย AI</a>
      ) : undefined}>ผลการตรวจของผู้บริหาร</SectionTitle>
      <div className="flex flex-wrap gap-1.5">
        {QUICK_TEXT[kind].map((q) => (
          <button key={q.label} type="button" onClick={() => setR((x) => ({ ...x, [q.field]: x[q.field] ? `${x[q.field]}\n${q.text}` : q.text }))}
            className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-900 hover:bg-sky-200">+ {q.label}</button>
        ))}
      </div>
      {rich && (
        <>
          <label className="flex flex-col gap-1 text-sm font-semibold">1. จุดเด่นของ{media ? "สื่อ" : research ? "งานวิจัย" : "แผนการจัดการเรียนรู้"}
            <textarea className={input} rows={3} value={r.strength} onChange={(e) => setR({ ...r, strength: e.target.value })} maxLength={3000} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">2. จุดที่ควรพัฒนา
            <textarea className={input} rows={3} value={r.development} onChange={(e) => setR({ ...r, development: e.target.value })} maxLength={3000} />
          </label>
        </>
      )}
      <label className="flex flex-col gap-1 text-sm font-semibold">{rich ? "3. ข้อเสนอแนะเพิ่มเติม" : "ข้อเสนอแนะของผู้บริหาร"}
        <textarea className={input} rows={3} value={r.suggestion} onChange={(e) => setR({ ...r, suggestion: e.target.value })} maxLength={3000} />
      </label>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl p-2 text-sm font-semibold ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>{msg.text}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="success" disabled={busy} onClick={() => save("approved")}>{plan ? "อนุมัติให้ใช้สอนได้" : media ? "อนุมัติ ขึ้นคลังสื่อ" : research ? "อนุมัติ ขึ้นคลังวิจัย" : "อนุมัติ (รับทราบ)"}</Button>
        <Button type="button" variant="danger" disabled={busy} onClick={() => save("returned")}>ส่งคืนแก้ไข</Button>
        {status !== "pending" && <Button type="button" variant="ghost" disabled={busy} onClick={() => save("pending")}>กลับเป็นรอตรวจ</Button>}
      </div>
    </Card>
  );
}
