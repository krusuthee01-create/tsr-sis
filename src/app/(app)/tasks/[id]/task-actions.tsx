"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { compressImage } from "@/lib/image-compress";
import { TASK_STATUS, type TaskStatus } from "@/lib/tasks";
import { cancelTask, commentTask, reportTask } from "../actions";

const box = "w-full rounded-xl border-[1.5px] border-slate-300 bg-white px-3 py-2 text-base";
const MAX_FILE = 5 * 1024 * 1024;
const ACCEPT = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

/** ผู้รับผิดชอบรายงานสถานะ ความคืบหน้า และแนบหลักฐาน (รูป/PDF ไม่เกิน 5 MB) */
export function ReportForm({ taskId, staffId, status, progress }: { taskId: string; staffId: string; status: TaskStatus; progress: number }) {
  const router = useRouter();
  const [st, setSt] = useState<TaskStatus>(status === "todo" ? "doing" : status);
  const [pct, setPct] = useState(progress);
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function submit() {
    setMsg(null);
    if (st === "blocked" && !note.trim()) return setMsg({ ok: false, text: "กรุณาระบุปัญหาที่ติดขัด เพื่อให้ ผอ. ช่วยได้" });
    const bad = files.find((f) => !ACCEPT.includes(f.type) || (f.type === "application/pdf" && f.size > MAX_FILE));
    if (bad) return setMsg({ ok: false, text: `ไฟล์ ${bad.name} ต้องเป็นรูป หรือ PDF ไม่เกิน 5 MB` });
    start(async () => {
      const paths: string[] = [];
      for (const f of files) {
        // รูปย่อเหลือ ~300 KB ก่อนอัปโหลด (รูปจากมือถือ 3–5 MB) เพื่อให้พื้นที่เก็บไฟล์พอใช้หลายปี
        const isImg = f.type.startsWith("image/");
        const body = isImg ? await compressImage(f, 300 * 1024).catch(() => f) : f;
        const name = isImg ? f.name.replace(/\.[^.]+$/, "") + ".jpg" : f.name;
        const safe = name.replace(/[^\w.\-ก-๙]+/g, "_").slice(-80);
        const path = `${staffId}/${taskId}/${Date.now()}-${safe}`;
        const { error } = await supabaseBrowser().storage.from("work-files").upload(path, body, { contentType: body === f ? f.type : "image/jpeg" });
        if (error) return setMsg({ ok: false, text: "อัปโหลดไฟล์ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่" });
        paths.push(path);
      }
      const r = await reportTask(taskId, st, st === "done" ? 100 : pct, note, paths);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setNote(""); setFiles([]);
      setMsg({ ok: true, text: st === "done" ? "บันทึกว่าเสร็จแล้ว ระบบแจ้ง ผอ. แล้ว" : st === "blocked" ? "แจ้ง ผอ. แล้ว" : "บันทึกความคืบหน้าแล้ว" });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="สถานะ">
        {(["doing", "blocked", "done"] as TaskStatus[]).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={st === s} onClick={() => setSt(s)}
            className="min-h-[3rem] rounded-xl border-2 font-bold"
            style={st === s ? { background: TASK_STATUS[s].bg, color: TASK_STATUS[s].fg, borderColor: TASK_STATUS[s].fg } : { borderColor: "#CBD5E1" }}>
            {s === "done" ? "✓ เสร็จแล้ว" : TASK_STATUS[s].label}
          </button>
        ))}
      </div>
      {st === "doing" && (
        <label className="flex items-center gap-3">
          <span className="text-sm font-semibold">ความคืบหน้า</span>
          <input type="range" min={0} max={90} step={10} value={Math.min(pct, 90)} onChange={(e) => setPct(Number(e.target.value))} className="flex-1" />
          <span className="w-12 text-right font-bold">{Math.min(pct, 90)}%</span>
        </label>
      )}
      <textarea aria-label="บันทึก" rows={3} className={box} value={note} onChange={(e) => setNote(e.target.value)}
        placeholder={st === "blocked" ? "ติดปัญหาอะไร ต้องการให้ช่วยเรื่องใด (จำเป็น)" : "บันทึกเพิ่มเติม (ถ้ามี)"} />
      <label className="text-sm">
        <span className="font-semibold">แนบหลักฐาน</span> <span className="text-muted">รูป (ระบบย่อให้อัตโนมัติ) หรือ PDF ไม่เกิน 5 MB</span>
        <input type="file" multiple accept={ACCEPT.join(",")} className="mt-1 block w-full text-sm" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
      </label>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`font-medium ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}
      <Button variant={st === "done" ? "success" : "primary"} onClick={submit} disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึก"}</Button>
    </div>
  );
}

export function CommentForm({ taskId }: { taskId: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <textarea aria-label="แสดงความเห็น" rows={2} className={box} placeholder="แสดงความเห็น / สอบถาม" value={note} onChange={(e) => setNote(e.target.value)} />
      {err && <p role="alert" className="text-sm font-medium text-red-700">{err}</p>}
      <div><Button size="sm" variant="secondary" disabled={pending || !note.trim()} onClick={() => start(async () => {
        const r = await commentTask(taskId, note);
        if (!r.ok) return setErr(r.error);
        setNote(""); setErr(null); router.refresh();
      })}>ส่งความเห็น</Button></div>
    </div>
  );
}

export function CancelButton({ taskId, cancelled }: { taskId: string; cancelled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div>
      <Button variant={cancelled ? "secondary" : "ghost"} disabled={pending} className={cancelled ? "" : "text-red-700"} onClick={() => {
        if (!cancelled && !confirm("ยกเลิกงานนี้? ผู้รับผิดชอบจะไม่ต้องทำต่อ (เปิดใหม่ได้ภายหลัง)")) return;
        start(async () => { await cancelTask(taskId, !cancelled); router.refresh(); });
      }}>{cancelled ? "เปิดงานนี้อีกครั้ง" : "ยกเลิกงานนี้"}</Button>
    </div>
  );
}
