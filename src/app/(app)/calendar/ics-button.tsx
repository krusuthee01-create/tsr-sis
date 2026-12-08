"use client";

import { useRef, useState } from "react";
import { CalendarPlus, Copy, Check } from "@phosphor-icons/react";
import { Button } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { withBase } from "@/lib/base-path";

/** ลิงก์ปฏิทินส่วนตัว (ICS) — สมัครใน Google Calendar / iPhone แล้วอัปเดตเอง */
export function IcsButton() {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);

  async function load(rotate: boolean) {
    setBusy(true); setErr(null); setCopied(false);
    const { data, error } = await supabaseBrowser().rpc("ics_token", { p_rotate: rotate });
    setBusy(false);
    if (error || typeof data !== "string") return setErr("สร้างลิงก์ไม่สำเร็จ ลองใหม่อีกครั้ง");
    setUrl(`${location.origin}${withBase(`/calendar/ics/${data}`)}`);
  }
  async function revoke() {
    if (!confirm("ยกเลิกลิงก์นี้? ปฏิทินที่สมัครไว้จะไม่อัปเดตอีก")) return;
    setBusy(true);
    await supabaseBrowser().rpc("ics_token_revoke");
    setBusy(false); setUrl(null); ref.current?.close();
  }
  const webcal = url?.replace(/^https?:/, "webcal:");

  return (
    <>
      <Button variant="secondary" onClick={() => { setOpen(true); void load(false); }}><CalendarPlus size={20} weight="bold" /> ปฏิทินในมือถือ</Button>
      {open && (
        <dialog ref={(el) => { ref.current = el; if (el && !el.open) el.showModal(); }} onClose={() => setOpen(false)} aria-label="ปฏิทินในมือถือ"
          className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-3xl p-0 shadow-2xl backdrop:bg-slate-900/40">
          <div className="flex flex-col gap-3 p-5">
            <h2 className="text-xl font-semibold">ดูตารางงานในปฏิทินมือถือ</h2>
            <p className="text-sm text-muted">ลิงก์ส่วนตัวของท่าน (รายการที่ท่านเห็นได้) ปฏิทินจะอัปเดตเองทุก 1–12 ชั่วโมงตามแอป · <b>อย่าส่งต่อลิงก์ให้ผู้อื่น</b></p>
            {err && <p role="alert" className="font-medium text-red-700">{err}</p>}
            {url ? (
              <>
                <div className="flex gap-2">
                  <input readOnly aria-label="ลิงก์ปฏิทิน" value={url} className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm" onFocus={(e) => e.target.select()} />
                  <Button variant="secondary" aria-label="คัดลอกลิงก์" onClick={() => { void navigator.clipboard.writeText(url).then(() => setCopied(true)); }}>{copied ? <Check size={20} /> : <Copy size={20} />}</Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a className="inline-flex min-h-11 items-center rounded-xl bg-navy-700 px-4 font-semibold text-white" target="_blank" rel="noreferrer"
                    href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal!)}`}>เพิ่มใน Google Calendar</a>
                  <a className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-4 font-semibold" href={webcal}>iPhone / iPad</a>
                </div>
                <ol className="list-decimal pl-5 text-sm text-muted">
                  <li>Android: กด &ldquo;เพิ่มใน Google Calendar&rdquo; (เข้าสู่ระบบ Google เดียวกับในมือถือ)</li>
                  <li>iPhone: กด &ldquo;iPhone / iPad&rdquo; แล้วเลือก สมัครรับ</li>
                </ol>
              </>
            ) : busy && <p className="text-muted">กำลังสร้างลิงก์…</p>}
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" onClick={() => ref.current?.close()}>ปิด</Button>
              <div className="flex-1" />
              {url && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { if (confirm("สร้างลิงก์ใหม่? ลิงก์เดิมจะใช้ไม่ได้ทันที")) void load(true); }}>สร้างลิงก์ใหม่</Button>}
              {url && <Button variant="ghost" size="sm" className="text-red-700" disabled={busy} onClick={revoke}>ยกเลิกลิงก์</Button>}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
