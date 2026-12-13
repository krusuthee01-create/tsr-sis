"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Printer, SignOut, LockKey } from "@phosphor-icons/react";
import { btnClass, Field } from "@/components/ui";
import { REPORT_COLOR, ReportCard, type ReportEntry, type ReportStudent } from "@/components/report-card";
import { parseSlipHash } from "@/lib/report-card";
import { lookupResults } from "./actions";

const inputCls = "min-h-[3.25rem] w-full rounded-xl border-[1.5px] border-slate-300 bg-white px-4 text-lg tracking-wide focus:border-[#7A2448] focus:outline-none focus:ring-2 focus:ring-[#7A2448]/25";

export function ResultsView() {
  const [studentCode, setStudentCode] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ student: ReportStudent; reports: ReportEntry[] } | null>(null);
  const [active, setActive] = useState(0);
  const [pending, start] = useTransition();
  const auto = useRef(false);

  function submit(sc: string, pin: string) {
    setError(null);
    start(async () => {
      const r = await lookupResults(sc, pin);
      if (r.ok) { setResult({ student: r.student, reports: r.reports }); setActive(0); setCode(""); }
      else setError(r.error);
    });
  }

  // สแกน QR จากสลิป: รหัสอยู่หลัง # (ไม่ถูกส่งไปเซิร์ฟเวอร์) → กรอกให้และลบออกจากแถบที่อยู่ทันที
  useEffect(() => {
    if (auto.current) return;
    auto.current = true;
    const slip = parseSlipHash(window.location.hash);
    if (!slip) return;
    history.replaceState(null, "", window.location.pathname + window.location.search);
    setStudentCode(slip.studentCode);
    setCode(slip.code);
    submit(slip.studentCode, slip.code);
  }, []);

  if (result) {
    const report = result.reports[active];
    return (
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center gap-2">
          {result.reports.length > 1 && (
            <div role="tablist" aria-label="เลือกภาคเรียน" className="flex flex-wrap gap-1.5">
              {result.reports.map((r, i) => (
                <button key={`${r.year}-${r.term}`} type="button" role="tab" aria-selected={i === active} onClick={() => setActive(i)}
                  className={`min-h-11 rounded-xl px-3.5 text-sm font-semibold ${i === active ? "text-white" : "border-[1.5px] border-slate-300 bg-white text-slate-700"}`}
                  style={i === active ? { background: REPORT_COLOR } : undefined}>
                  {r.term}/{r.year}
                </button>
              ))}
            </div>
          )}
          <span className="flex-1" />
          <button type="button" onClick={() => window.print()} className={btnClass("secondary")}><Printer size={20} /> บันทึกเป็น PDF</button>
          <button type="button" onClick={() => { setResult(null); setStudentCode(""); }} className={btnClass("ghost")}><SignOut size={20} /> ออก</button>
        </div>
        <ReportCard student={result.student} report={report} />
        <p className="no-print text-center text-sm text-slate-500">
          มีข้อสงสัยเกี่ยวกับผลการเรียน ติดต่อครูประจำชั้นหรือฝ่ายวิชาการ
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md">
      <h1 className="font-display text-2xl font-semibold" style={{ color: REPORT_COLOR }}>ดูผลการเรียน</h1>
      <p className="mt-1 text-slate-600">กรอกเลขประจำตัวนักเรียนและรหัส 6 หลักจากสลิปที่ได้รับจากครูประจำชั้น หรือสแกน QR บนสลิป</p>
      <form className="mt-5 space-y-4 rounded-[var(--radius-card)] bg-white p-5 shadow-[0_2px_14px_rgba(60,20,40,0.08)]"
        onSubmit={(e) => { e.preventDefault(); submit(studentCode, code); }}>
        <Field label="เลขประจำตัวนักเรียน" htmlFor="sc">
          <input id="sc" inputMode="numeric" autoComplete="off" value={studentCode} onChange={(e) => setStudentCode(e.target.value.replace(/\s/g, ""))}
            maxLength={20} className={inputCls} required />
        </Field>
        <Field label="รหัสเข้าดูผล 6 หลัก" htmlFor="pin">
          <input id="pin" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            pattern="[0-9]{6}" className={`${inputCls} font-display tracking-[0.35em]`} required />
        </Field>
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 font-medium text-red-800">{error}</p>}
        <button type="submit" disabled={pending} className={`${btnClass("primary", "lg")} w-full`} style={{ background: pending ? undefined : REPORT_COLOR }}>
          <LockKey size={22} weight="duotone" /> {pending ? "กำลังตรวจสอบ…" : "ดูผลการเรียน"}
        </button>
      </form>
      <p className="mt-4 text-sm text-slate-500">ไม่มีสลิปหรือทำหาย ติดต่อครูประจำชั้นเพื่อขอรหัสใหม่ · ลองผิดได้ 5 ครั้ง แล้วต้องรอ 15 นาที</p>
    </div>
  );
}
