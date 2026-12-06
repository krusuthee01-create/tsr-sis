"use client";

import { useState } from "react";
import { Copy } from "@phosphor-icons/react";

/** คัดลอกลิงก์ติดตามคำขอ (ไม่รวม ?new=1) */
export function CopyLink() {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="inline-flex min-h-11 items-center gap-2 self-start rounded-xl bg-amber-600 px-4 font-bold text-white hover:bg-amber-700"
      onClick={async () => {
        const url = `${location.origin}${location.pathname}`;
        try { await navigator.clipboard.writeText(url); setDone(true); } catch { prompt("คัดลอกลิงก์นี้เก็บไว้", url); }
      }}>
      <Copy size={20} /> {done ? "คัดลอกลิงก์แล้ว" : "คัดลอกลิงก์ติดตามคำขอ"}
    </button>
  );
}
