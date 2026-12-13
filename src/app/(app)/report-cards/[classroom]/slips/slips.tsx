"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { withBase } from "@/lib/base-path";
import { slipHash } from "@/lib/report-card";

type Row = { name: string; number: number | null; student_code: string; code: string };

const PER_PAGE = 8;

export function Slips({ rows, room, school }: { rows: Row[]; room: string; school: string }) {
  const [base, setBase] = useState("");
  const [qr, setQr] = useState<Record<string, string>>({});
  useEffect(() => {
    const b = `${location.origin}${withBase("/results")}`;
    setBase(b);
    let live = true;
    // รหัสอยู่หลัง # จึงไม่ถูกส่งไปเซิร์ฟเวอร์เมื่อสแกน
    Promise.all(rows.map(async (r) => [r.student_code, await QRCode.toDataURL(b + slipHash(r.student_code, r.code), { width: 260, margin: 1, errorCorrectionLevel: "M" })] as const))
      .then((pairs) => { if (live) setQr(Object.fromEntries(pairs)); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [rows]);

  const pages: Row[][] = [];
  for (let i = 0; i < rows.length; i += PER_PAGE) pages.push(rows.slice(i, i + PER_PAGE));
  const host = base.replace(/^https?:\/\//, "");

  return (
    <div className="flex flex-col gap-6 print:gap-0">
      {pages.map((page, p) => (
        <section key={p} className="grid grid-cols-1 gap-0 bg-white sm:grid-cols-2 print:grid-cols-2 print:[break-after:page] print:last:[break-after:auto]"
          aria-label={`หน้า ${p + 1}`}>
          {page.map((r) => (
            <div key={r.student_code} className="flex gap-3 border border-dashed border-slate-400 p-3 print:h-[6.3cm] print:break-inside-avoid">
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="text-xs text-slate-600">{school} · ผลการเรียนออนไลน์</p>
                <p className="mt-0.5 font-semibold leading-snug">{r.name}</p>
                <p className="text-sm text-slate-600">ชั้น {room}{r.number ? ` เลขที่ ${r.number}` : ""}</p>
                <dl className="mt-2 grid grid-cols-[auto_1fr] items-baseline gap-x-2 text-sm">
                  <dt className="text-slate-600">เลขประจำตัว</dt>
                  <dd className="text-lg font-bold tabular-nums">{r.student_code}</dd>
                  <dt className="text-slate-600">รหัสดูผล</dt>
                  <dd className="text-lg font-bold tabular-nums tracking-[0.2em]" style={{ color: "#7A2448" }}>{r.code}</dd>
                </dl>
                <p className="mt-auto pt-1 text-[11px] leading-snug text-slate-600">
                  สแกน QR หรือเข้า {host || "…/sis/results"} แล้วกรอกเลขประจำตัวและรหัสดูผล · เก็บสลิปนี้ไว้ใช้ทุกภาคเรียน
                </p>
              </div>
              <div className="flex w-[3.4cm] shrink-0 items-center justify-center">
                {qr[r.student_code]
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={qr[r.student_code]} alt={`QR ดูผลการเรียนของ ${r.name}`} className="size-[3.2cm]" />
                  : <span className="size-[3.2cm] rounded bg-slate-100" aria-hidden />}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
