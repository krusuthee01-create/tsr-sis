"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowCounterClockwise, CheckCircle, Megaphone, SealCheck } from "@phosphor-icons/react";
import { Badge, Button, Card } from "@/components/ui";
import { RECOMMENDATIONS, isRecommendation, levelOf, suggestRecommendation, type Recommendation } from "@/lib/contract-eval";
import { acknowledge, publish, returnSelf, unpublish } from "../../../actions";

export type ResultRow = {
  avg: number; level: string; recommendation: string; director_comment: string | null;
  published_at: string; acknowledged_at: string | null; teacher_note: string | null;
};
export type SlotRow = { slot: number; name: string; total: number | null; comment: string };
export type DomainAvg = { title: string; score: number; max: number };

const when = (ts: string) => new Date(ts).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

function useRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function run(fn: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(true); setError(null); setMsg(null);
    try {
      const r = await fn();
      if (!r.ok) setError(r.error ?? "ทำรายการไม่สำเร็จ"); else { setMsg(done); router.refresh(); }
    } catch { setError("ทำรายการไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่"); }
    finally { setBusy(false); }
  }
  const status = (
    <>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
      {msg && <p role="status" className="flex items-center gap-1 text-sm font-semibold text-green-700"><CheckCircle size={18} weight="fill" />{msg}</p>}
    </>
  );
  return { busy, run, status };
}

function Domains({ domains }: { domains: DomainAvg[] }) {
  if (!domains.length) return null;
  return (
    <ul className="flex flex-col gap-2">
      {domains.map((d) => (
        <li key={d.title}>
          <div className="flex justify-between gap-2 text-sm"><span>{d.title}</span><b>{d.score.toFixed(2)} / {d.max}</b></div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
            <div className="h-full rounded-full bg-teal-600" style={{ width: `${d.max ? Math.min(100, (d.score / d.max) * 100) : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function TeacherResult({ roundId, result, domains, canAcknowledge }: { roundId: string; result: ResultRow; domains: DomainAvg[]; canAcknowledge: boolean }) {
  const [note, setNote] = useState(result.teacher_note ?? "");
  const a = useRun();
  const rec = isRecommendation(result.recommendation) ? RECOMMENDATIONS[result.recommendation] : "-";
  return (
    <Card>
      <h2 className="mb-3 text-lg font-semibold">ผลการประเมิน</h2>
      <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-2">
        <p><span className="block text-sm text-muted">คะแนนเฉลี่ยของคณะกรรมการ</span><span className="font-display text-4xl font-bold text-teal-800">{result.avg.toFixed(2)}</span> <span className="text-muted">/ 100</span></p>
        <p><span className="block text-sm text-muted">ระดับ</span><span className="text-2xl font-bold">{result.level}</span></p>
        <p><span className="block text-sm text-muted">ข้อเสนอ</span><span className="text-lg font-bold">{rec}</span></p>
      </div>
      <Domains domains={domains} />
      {result.director_comment && (
        <div className="mt-4 rounded-2xl bg-slate-50 p-3">
          <p className="text-sm font-semibold">ความเห็นของผู้อำนวยการ</p>
          <p className="whitespace-pre-wrap text-sm">{result.director_comment}</p>
        </div>
      )}
      <p className="mt-2 text-xs text-muted">ประกาศเมื่อ {when(result.published_at)}</p>
      <div className="mt-4 border-t border-slate-100 pt-3">
        {result.acknowledged_at ? (
          <p className="flex items-center gap-2 font-semibold text-green-800"><SealCheck size={22} weight="fill" /> รับทราบแล้วเมื่อ {when(result.acknowledged_at)}
            {result.teacher_note && <span className="font-normal text-slate-700">· {result.teacher_note}</span>}</p>
        ) : canAcknowledge ? (
          <div className="flex flex-col gap-2">
            <textarea aria-label="หมายเหตุถึงผู้บริหาร" className="field-input min-h-16 w-full" maxLength={2000} placeholder="หมายเหตุ (ไม่บังคับ)" value={note} onChange={(e) => setNote(e.target.value)} />
            {a.status}
            <div><Button disabled={a.busy} onClick={() => a.run(() => acknowledge(roundId, note), "รับทราบผลการประเมินแล้ว")}><SealCheck size={20} /> รับทราบผลการประเมิน</Button></div>
          </div>
        ) : <Badge tone="amber">ครูยังไม่รับทราบ</Badge>}
      </div>
    </Card>
  );
}

export function AdminPanel({ roundId, staffId, slots, domains, result, selfSubmitted }: {
  roundId: string; staffId: string; slots: SlotRow[]; domains: DomainAvg[]; result: ResultRow | null; selfSubmitted: boolean;
}) {
  const scored = slots.filter((s) => s.total !== null);
  const complete = slots.length > 0 && scored.length === slots.length;
  const avg = scored.length ? Math.round((scored.reduce((t, s) => t + (s.total ?? 0), 0) / scored.length) * 100) / 100 : null;
  const [rec, setRec] = useState<Recommendation>(result && isRecommendation(result.recommendation) ? result.recommendation : suggestRecommendation(avg ?? 0));
  const [comment, setComment] = useState(result?.director_comment ?? "");
  const [returnNote, setReturnNote] = useState("");
  const a = useRun();

  return (
    <Card>
      <h2 className="mb-3 text-lg font-semibold">สำหรับผู้บริหาร: คะแนนของคณะกรรมการ</h2>
      {slots.length === 0 ? <p className="text-sm text-red-700">ยังไม่ได้แต่งตั้งกรรมการ (ตั้งค่า → คณะกรรมการ)</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left"><th className="py-2 pr-2">กรรมการ</th><th className="py-2 pr-2 text-right">คะแนน</th><th className="py-2">ความเห็น</th></tr></thead>
            <tbody>
              {slots.map((s) => (
                <tr key={s.slot} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-2">คนที่ {s.slot}: {s.name}</td>
                  <td className="py-2 pr-2 text-right font-semibold">{s.total === null ? <Badge tone="amber">ยังไม่ให้</Badge> : s.total.toFixed(2)}</td>
                  <td className="whitespace-pre-wrap py-2">{s.comment || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {avg !== null && <p className="mt-3">เฉลี่ย <b className="font-display text-2xl">{avg.toFixed(2)}</b> · ระดับ <b>{levelOf(avg)}</b>{!complete && <span className="text-sm text-amber-800"> (ยังไม่ครบทุกคน)</span>}</p>}
      <div className="mt-3"><Domains domains={domains} /></div>

      <fieldset className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3" disabled={a.busy}>
        <legend className="mb-1 font-semibold">ข้อเสนอการต่อสัญญาจ้าง</legend>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="ข้อเสนอการต่อสัญญาจ้าง">
          {(Object.keys(RECOMMENDATIONS) as Recommendation[]).map((k) => (
            <label key={k} className={`flex min-h-12 items-center gap-2 rounded-xl border-[1.5px] px-3 ${rec === k ? "border-teal-700 bg-teal-50 font-semibold" : "border-slate-200"}`}>
              <input type="radio" name="rec" className="size-4" checked={rec === k} onChange={() => setRec(k)} /> {RECOMMENDATIONS[k]}
            </label>
          ))}
        </div>
        {avg !== null && <p className="text-xs text-muted">ค่าแนะนำตามคะแนน: {RECOMMENDATIONS[suggestRecommendation(avg)]} (≥70 ต่อสัญญา · 60–69.99 ต่อสัญญาพร้อมพัฒนา · ต่ำกว่า 60 ไม่ต่อสัญญา)</p>}
        <textarea aria-label="ความเห็นของผู้อำนวยการ" className="field-input min-h-20 w-full" maxLength={4000} placeholder="ความเห็นของผู้อำนวยการ (ครูเห็นข้อความนี้)" value={comment} onChange={(e) => setComment(e.target.value)} />
        {a.status}
        <div className="flex flex-wrap gap-2">
          <Button disabled={!complete} onClick={() => {
            if (!confirm(result ? "ประกาศผลใหม่? ครูต้องกดรับทราบอีกครั้ง" : "ประกาศผลให้ครูเห็นและแจ้งเตือนครู?")) return;
            a.run(() => publish(roundId, staffId, rec, comment), "ประกาศผลแล้ว");
          }}><Megaphone size={20} /> {result ? "ประกาศผลใหม่" : "ประกาศผล"}</Button>
          {result && <Button variant="secondary" onClick={() => { if (confirm("ยกเลิกประกาศผล? ครูจะไม่เห็นผลจนกว่าจะประกาศใหม่")) a.run(() => unpublish(roundId, staffId), "ยกเลิกประกาศแล้ว"); }}>
            <ArrowCounterClockwise size={20} /> ยกเลิกประกาศ</Button>}
        </div>
        {!complete && slots.length > 0 && <p className="text-sm text-amber-800">ประกาศผลได้เมื่อกรรมการให้คะแนนครบทุกคน</p>}
      </fieldset>

      {selfSubmitted && !result && (
        <fieldset className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3" disabled={a.busy}>
          <legend className="mb-1 font-semibold">ส่งคืนการประเมินตนเองให้ครูแก้ไข</legend>
          <textarea aria-label="เหตุผลที่ส่งคืน" className="field-input min-h-16 w-full" maxLength={2000} placeholder="ระบุสิ่งที่ต้องแก้ไข" value={returnNote} onChange={(e) => setReturnNote(e.target.value)} />
          <div><Button variant="secondary" disabled={!returnNote.trim()} onClick={() => a.run(() => returnSelf(roundId, staffId, returnNote), "ส่งคืนให้ครูแก้ไขแล้ว")}>
            <ArrowCounterClockwise size={20} /> ส่งคืนให้แก้ไข</Button></div>
        </fieldset>
      )}
    </Card>
  );
}
