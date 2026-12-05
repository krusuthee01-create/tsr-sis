"use client";

import { useState } from "react";
import { DownloadSimple } from "@phosphor-icons/react";
import { downloadXlsx } from "@/lib/excel";

/** ปุ่มส่งออก Excel จากตารางที่หน้าเซิร์ฟเวอร์เตรียมไว้ */
export function ExportButton({ filename, sheet, rows, widths, label = "ส่งออก Excel" }: {
  filename: string; sheet: string; rows: (string | number | null)[][]; widths?: number[]; label?: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" disabled={busy || rows.length <= 1}
      onClick={async () => { setBusy(true); try { await downloadXlsx(filename, [{ name: sheet, rows, widths }]); } finally { setBusy(false); } }}
      className="inline-flex min-h-11 items-center gap-2 rounded-xl border-[1.5px] border-green-700 bg-white px-3 text-sm font-bold text-green-800 hover:bg-green-50 disabled:opacity-50">
      <DownloadSimple size={20} weight="bold" /> {busy ? "กำลังสร้างไฟล์…" : label}
    </button>
  );
}
