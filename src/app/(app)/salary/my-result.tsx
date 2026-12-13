"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle, Eye, EyeSlash, Printer, SealCheck } from "@phosphor-icons/react";
import { Badge, Button, btnClass } from "@/components/ui";
import { useToast } from "@/components/toast";
import { RESULT_TONE, baht, pctText, roundLabel, thaiLongDate } from "@/lib/salary";
import { acknowledge } from "./actions";

export type MyRound = {
  round_id: string; fiscal_year: number; round: number; effective_date: string;
  rank: string | null; band: "upper" | "lower" | null; old_salary: number; base_salary: number | null; raw: number | null;
  percent: number; inc_amount: number; new_salary: number; special_pay: number; result: string; note: string | null;
  acknowledged_at: string | null;
};

const KEY = "tsr-salary-show";
const HIDDEN = "• • • • •";

/** ตัวเลขเงินเดือนซ่อนไว้ก่อน (เปิดในห้องพักครูได้โดยไม่มีคนเห็น) · จำการแสดงไว้เฉพาะแท็บนี้ */
function useReveal(): [boolean, () => void] {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try { setShow(sessionStorage.getItem(KEY) === "1"); } catch { /* ไม่มี sessionStorage */ }
  }, []);
  const toggle = () => setShow((v) => {
    try { sessionStorage.setItem(KEY, v ? "0" : "1"); } catch { /* ข้าม */ }
    return !v;
  });
  return [show, toggle];
}

function Money({ v, show, digits = 0 }: { v: number | null; show: boolean; digits?: number }) {
  return <span className="tabular-nums">{show ? baht(v, digits) : HIDDEN}</span>;
}

/** แถวสมการ: เครื่องหมายอยู่ช่องซ้าย ตัวเลขชิดขวา อ่านเป็นการคำนวณได้ทีละบรรทัด */
function Line({ op, label, children, strong }: { op?: string; label: React.ReactNode; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className={`grid grid-cols-[1.75rem_1fr_auto] items-baseline gap-x-2 py-1.5 ${strong ? "font-semibold text-ink" : "text-slate-700"}`}>
      <span aria-hidden className="text-center font-display text-lg leading-none text-[#134E4A]">{op ?? ""}</span>
      <span className="min-w-0">{label}</span>
      <span className={`text-right font-display ${strong ? "text-xl" : "text-base"}`}>{children}</span>
    </div>
  );
}

export function MyResult({ latest, history }: { latest: MyRound; history: MyRound[] }) {
  const [show, toggle] = useReveal();
  const [ackAt, setAckAt] = useState(latest.acknowledged_at);
  const [pending, start] = useTransition();
  const toast = useToast();
  const r = latest;

  const ack = () => start(async () => {
    const res = await acknowledge(r.round_id);
    if (!res.ok) { toast(res.error, "error"); return; }
    setAckAt(res.at);
    toast("รับทราบผลแล้ว", "success");
  });

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[0_2px_12px_rgba(30,58,138,0.07)]">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 md:px-5">
          <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
            <h2 className="font-display text-lg font-semibold">{roundLabel(r.fiscal_year, r.round)}</h2>
            <p className="text-sm text-muted">มีผลตั้งแต่วันที่ {thaiLongDate(r.effective_date)}</p>
          </div>
          <Badge tone={RESULT_TONE[r.result] ?? "gray"} className="!text-sm">ผลการประเมิน {r.result}</Badge>
          <button type="button" onClick={toggle} aria-pressed={show}
            className={`${btnClass("secondary", "sm")} min-h-11`}>
            {show ? <EyeSlash size={20} weight="duotone" /> : <Eye size={20} weight="duotone" />}
            {show ? "ซ่อนตัวเลข" : "แสดงตัวเลข"}
          </button>
        </div>

        <div className="grid gap-x-8 gap-y-4 px-4 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:px-5 md:py-5">
          <div>
            <p className="text-sm text-muted">เงินเดือนใหม่</p>
            <p className="font-display text-[2.5rem] font-semibold leading-tight text-[#134E4A]">
              <Money v={r.new_salary} show={show} /> <span className="text-lg font-normal text-muted">บาท</span>
            </p>
            <p className="mt-1 text-sm text-slate-700">
              เดิม <Money v={r.old_salary} show={show} /> บาท · ได้เลื่อน <Money v={r.inc_amount} show={show} /> บาท ({show ? pctText(r.percent) : HIDDEN})
            </p>
            {r.special_pay > 0 && (
              <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                เงินเดือนถึงขั้นสูงของอันดับ ส่วนที่เกิน <Money v={r.special_pay} show={show} /> บาท ได้รับเป็นค่าตอบแทนพิเศษ
              </p>
            )}
            {r.note && <p className="mt-2 text-sm text-slate-700">หมายเหตุ: {r.note}</p>}
          </div>

          <div className="rounded-2xl bg-[#F0F7F6] px-3 py-2 md:px-4" aria-label="วิธีคำนวณ">
            <p className="pt-1 text-sm font-semibold text-[#134E4A]">วิธีคำนวณ</p>
            {r.base_salary != null ? (
              <>
                <Line label={<>ฐานในการคำนวณ {r.rank && <span className="text-sm text-muted">({r.rank}{r.band === "upper" ? " ช่วงบน" : r.band === "lower" ? " ช่วงล่าง" : ""})</span>}</>}>
                  <Money v={r.base_salary} show={show} />
                </Line>
                <Line op="×" label="ร้อยละที่ได้เลื่อน">{show ? pctText(r.percent) : HIDDEN}</Line>
                <Line op="=" label={<>ได้ <Money v={r.raw} show={show} digits={2} /> ปัดขึ้นเป็นหลักสิบบาท</>}>
                  <Money v={r.inc_amount} show={show} />
                </Line>
                <div className="my-1 border-t border-[#134E4A]/20" />
              </>
            ) : null}
            <Line label="เงินเดือนเดิม"><Money v={r.old_salary} show={show} /></Line>
            <Line op="+" label="เงินที่ได้เลื่อน"><Money v={r.inc_amount} show={show} /></Line>
            {r.special_pay > 0 && <Line op="−" label="ส่วนเกินขั้นสูง (ค่าตอบแทนพิเศษ)"><Money v={r.special_pay} show={show} /></Line>}
            <Line op="=" label="เงินเดือนใหม่" strong><Money v={r.new_salary} show={show} /></Line>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-line bg-slate-50/60 px-4 py-3 md:px-5">
          {ackAt ? (
            <p className="flex flex-1 items-center gap-2 text-sm font-semibold text-green-800">
              <CheckCircle size={22} weight="fill" /> รับทราบแล้ว เมื่อ {thaiLongDate(ackAt.slice(0, 10))}
            </p>
          ) : (
            <>
              <p className="basis-full text-sm text-slate-700 sm:basis-auto sm:flex-1">ตรวจผลแล้ว กดรับทราบเพื่อแจ้งงานบุคคลว่าท่านได้รับทราบผลแล้ว</p>
              <Button onClick={ack} disabled={pending}><SealCheck size={22} weight="duotone" /> {pending ? "กำลังบันทึก…" : "รับทราบผล"}</Button>
            </>
          )}
          <Link href={`/salary/print/${r.round_id}`} className={btnClass("secondary")}><Printer size={22} weight="duotone" /> หนังสือแจ้งผล</Link>
        </div>
      </section>

      {history.length > 1 && (
        <section className="rounded-[var(--radius-card)] bg-white p-4 shadow-[0_2px_12px_rgba(30,58,138,0.07)] md:p-5">
          <h2 className="mb-2 font-display text-lg font-semibold">ประวัติการเลื่อนเงินเดือน</h2>
          <div className="overflow-x-auto">
            <table className="data-table w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="text-left text-muted">
                  <th className="py-2 pr-2 font-semibold">รอบ</th>
                  <th className="py-2 pr-2 text-right font-semibold">เงินเดือนเดิม</th>
                  <th className="py-2 pr-2 text-right font-semibold">ร้อยละ</th>
                  <th className="py-2 pr-2 text-right font-semibold">ได้เลื่อน</th>
                  <th className="py-2 pr-2 text-right font-semibold">เงินเดือนใหม่</th>
                  <th className="py-2 font-semibold">ผล</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.round_id} className="border-t border-line">
                    <td className="py-2 pr-2">{roundLabel(h.fiscal_year, h.round, true)}</td>
                    <td className="py-2 pr-2 text-right"><Money v={h.old_salary} show={show} /></td>
                    <td className="py-2 pr-2 text-right tabular-nums">{show ? pctText(h.percent) : HIDDEN}</td>
                    <td className="py-2 pr-2 text-right"><Money v={h.inc_amount} show={show} /></td>
                    <td className="py-2 pr-2 text-right font-semibold"><Money v={h.new_salary} show={show} /></td>
                    <td className="py-2"><Badge tone={RESULT_TONE[h.result] ?? "gray"}>{h.result}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
