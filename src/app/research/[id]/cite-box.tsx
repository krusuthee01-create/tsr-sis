"use client";

import { useState } from "react";
import { Check, Copy, Quotes } from "@phosphor-icons/react";

/** รูปแบบการอ้างอิงงานวิจัย พร้อมปุ่มคัดลอก — ส่งเสริมให้อ้างอิงผู้วิจัยแทนการคัดลอก */
export function CiteBox({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <section aria-labelledby="cite-h" className="flex flex-col gap-2 rounded-[1.25rem] bg-white p-4 shadow-[0_2px_12px_rgba(15,118,110,0.07)]">
      <h2 id="cite-h" className="flex items-center gap-1.5 font-semibold"><Quotes size={20} weight="fill" className="text-[#0F766E]" /> การอ้างอิงงานวิจัยนี้</h2>
      <p className="rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-800">{text}</p>
      <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2500); } catch { prompt("คัดลอกข้อความอ้างอิง", text); } }}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-[1.5px] border-slate-300 font-semibold hover:bg-slate-50">
        {done ? <><Check size={18} weight="bold" className="text-green-700" /> คัดลอกแล้ว</> : <><Copy size={18} /> คัดลอกข้อความอ้างอิง</>}
      </button>
      <p className="text-xs text-muted">นำผลงานไปใช้ กรุณาอ้างอิงชื่อผู้วิจัยและโรงเรียนทุกครั้ง</p>
    </section>
  );
}
