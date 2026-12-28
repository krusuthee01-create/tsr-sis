"use client";
// แชร์หน้าแดชบอร์ด: QR Code ของลิงก์ปัจจุบัน (รวมช่วงเวลาที่เลือก) + คัดลอกลิงก์ + พิมพ์/บันทึก PDF
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Printer } from "@phosphor-icons/react";

export function ShareBox() {
  const [src, setSrc] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    QRCode.toDataURL(location.href, { width: 320, margin: 1, errorCorrectionLevel: "M" }).then(setSrc).catch(() => setSrc(null));
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("คัดลอกลิงก์นี้", location.href);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      {src
        // eslint-disable-next-line @next/next/no-img-element -- QR สร้างในเครื่องเป็น data URL
        ? <img src={src} alt="QR Code ของหน้านี้" width={80} height={80} className="size-20 rounded-lg border border-line bg-white p-1" />
        : <span className="size-20 rounded-lg border border-line bg-white" aria-hidden />}
      <button type="button" onClick={copy} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-navy-700 px-4 font-semibold text-white hover:bg-navy-800">
        <Copy size={20} /> {copied ? "คัดลอกลิงก์แล้ว" : "คัดลอกลิงก์"}
      </button>
      <button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border-[1.5px] border-navy-700 bg-white px-4 font-semibold text-navy-700 hover:bg-navy-50">
        <Printer size={20} /> พิมพ์ / บันทึก PDF
      </button>
      <span role="status" className="sr-only">{copied ? "คัดลอกลิงก์แล้ว" : ""}</span>
    </div>
  );
}
