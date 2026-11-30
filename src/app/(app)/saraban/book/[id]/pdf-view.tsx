"use client";

import { useEffect, useRef, useState } from "react";
import { withBase } from "@/lib/base-path";
import { openPdf, type PdfDoc } from "./placement-picker";

/**
 * แสดงไฟล์หนังสือ: วาดทุกหน้าด้วย pdf.js ทุกอุปกรณ์
 * (ไม่ใช้ iframe: เว็บจริงอยู่หลัง Caddy ที่ส่ง X-Frame-Options: DENY ทุกหน้า และ Chrome Android/iPhone แสดง PDF ใน iframe ไม่ได้)
 * ซูม/ดาวน์โหลดใช้ปุ่ม "เปิด PDF" (แท็บใหม่)
 */
export function PdfView({ fileId, title }: { fileId: string; title: string }) {
  return <PdfPages url={withBase(`/saraban/api/file/${fileId}`)} title={title} />;
}

function PdfPages({ url, title }: { url: string; title: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let opened: PdfDoc | null = null;
    setDoc(null);
    setFailed(null);
    (async () => {
      const res = await fetch(url);
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string; reason?: string } | null;
        throw new Error([j?.error, j?.reason].filter(Boolean).join(": ") || `โหลดไฟล์ไม่สำเร็จ (${res.status})`);
      }
      const d = await openPdf(new Uint8Array(await res.arrayBuffer()));
      opened = d;
      if (alive) setDoc(d); else d.destroy();
    })().catch((e) => { console.error("saraban pdf view", e); if (alive) setFailed(e instanceof Error ? e.message : "แสดงหน้าเอกสารไม่ได้"); });
    return () => { alive = false; opened?.destroy().catch(() => {}); };
  }, [url]);

  // วาดทุกหน้าให้พอดีความกว้าง (คมตาม devicePixelRatio สูงสุด 2)
  useEffect(() => {
    const box = wrap.current;
    if (!doc || !box) return;
    let alive = true;
    const tasks: { cancel: () => void }[] = [];
    box.replaceChildren();
    (async () => {
      const cssW = box.clientWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (let i = 1; i <= doc.numPages && alive; i++) {
        const page = await doc.getPage(i);
        if (!alive) return;
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: (cssW / base.width) * dpr });
        const c = document.createElement("canvas");
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        c.className = "w-full rounded-md border border-slate-300 bg-white shadow-sm";
        c.setAttribute("role", "img");
        c.setAttribute("aria-label", `${title} หน้า ${i}`);
        box.appendChild(c);
        const task = page.render({ canvasContext: c.getContext("2d")!, viewport: vp });
        tasks.push(task);
        await task.promise.catch(() => {});
      }
    })().catch(() => {}); // ออกจากหน้าระหว่างวาด: pdf.js ถูกปิดแล้ว (Transport destroyed) ไม่ต้องแจ้ง
    return () => { alive = false; tasks.forEach((t) => t.cancel()); };
  }, [doc, title]);

  if (failed) return <p className="rounded-xl bg-amber-50 px-3 py-6 text-center text-amber-900" role="alert">{failed}</p>;
  return (
    <div className="flex flex-col gap-3">
      {!doc && <p className="rounded-xl bg-slate-50 px-3 py-10 text-center text-muted">กำลังแสดงหน้าเอกสาร…</p>}
      <div ref={wrap} className="flex flex-col gap-3" />
    </div>
  );
}
