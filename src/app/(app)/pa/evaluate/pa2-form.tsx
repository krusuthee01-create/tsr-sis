"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, FloppyDisk, SealCheck, Trash, WarningCircle } from "@phosphor-icons/react";
import { Button } from "@/components/ui";
import { fmt2, LEVEL_LABELS, PA2_ITEM_IDS, PA2_RUBRIC, PART2_MAX, PASS_SCORE, scoreOf } from "@/lib/pa";
import { confirmResult, deleteScore, saveScore, type ScoreSave } from "../actions";

const LEVEL_TONE: Record<number, string> = {
  1: "peer-checked:bg-red-600 peer-checked:border-red-600",
  2: "peer-checked:bg-amber-500 peer-checked:border-amber-500",
  3: "peer-checked:bg-indigo-700 peer-checked:border-indigo-700",
  4: "peer-checked:bg-green-700 peer-checked:border-green-700",
};

const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v));

/** แบบ PA2: ส่วนที่ 1 ระดับรายข้อ 15 ข้อ (60) + ส่วนที่ 2 ผลลัพธ์ (40) */
export function Pa2Form({ year, staffId, slot, initial, readOnly, canDelete, evaluator }: {
  year: number; staffId: string; slot: number; initial: ScoreSave | null; readOnly: boolean; canDelete: boolean; evaluator: string;
}) {
  const router = useRouter();
  const [v, setV] = useState<ScoreSave>(initial ?? { workload_ok: null, items: {}, method: null, quant: null, qual: null, strengths: "", improvements: "", comments: "" });
  const [raw, setRaw] = useState({ method: initial?.method?.toString() ?? "", quant: initial?.quant?.toString() ?? "", qual: initial?.qual?.toString() ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const s = scoreOf(v);
  const dis = readOnly || busy;

  const setLevel = (id: string, lv: number) => setV((x) => ({ ...x, items: { ...x.items, [id]: lv } }));
  const fillEmpty = (lv: number) => setV((x) => ({ ...x, items: Object.fromEntries(PA2_ITEM_IDS.map((id) => [id, x.items[id] ?? lv])) }));
  const setPart2 = (k: "method" | "quant" | "qual", val: string) => { setRaw((r) => ({ ...r, [k]: val })); setV((x) => ({ ...x, [k]: numOrNull(val) })); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (s.missing.length) return setError(`ยังกรอกไม่ครบ: ${s.missing.join(" · ")}`);
    setBusy(true); setError(null); setMsg(null);
    const r = await saveScore(year, staffId, slot, v).catch(() => ({ ok: false as const, error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setMsg(r.n >= 3 ? "บันทึกแล้ว — กรรมการประเมินครบ 3 ท่าน รอผู้ดูแลยืนยันผล" : `บันทึกแล้ว (กรรมการบันทึกแล้ว ${r.n}/3 ท่าน)`);
    router.refresh();
  }

  async function remove() {
    if (!window.confirm("ลบคะแนนของกรรมการท่านนี้?")) return;
    setBusy(true); setError(null);
    const r = await deleteScore(year, staffId, slot).catch(() => ({ ok: false as const, error: "ลบไม่สำเร็จ" }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.refresh();
  }

  let n = 0;
  return (
    <form onSubmit={save} className="flex flex-col gap-4 pb-28">
      <fieldset className="rounded-2xl border-[1.5px] border-slate-200 bg-white p-4">
        <legend className="px-1 font-bold">ภาระงานเป็นไปตามที่ ก.ค.ศ. กำหนด</legend>
        <div className="flex flex-wrap gap-2" role="radiogroup">
          {[{ v: true, l: "เป็นไปตามที่กำหนด" }, { v: false, l: "ไม่เป็นไปตามที่กำหนด" }].map((o) => (
            <label key={String(o.v)} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border-[1.5px] px-4 font-semibold ${v.workload_ok === o.v ? (o.v ? "border-green-700 bg-green-50 text-green-900" : "border-red-600 bg-red-50 text-red-900") : "border-slate-300"}`}>
              <input type="radio" name="workload" className="size-5" disabled={dis} checked={v.workload_ok === o.v} onChange={() => setV((x) => ({ ...x, workload_ok: o.v }))} />
              {o.l}
            </label>
          ))}
        </div>
      </fieldset>

      <section className="rounded-2xl border-[1.5px] border-slate-200 bg-white p-4" aria-labelledby="p1-h">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 id="p1-h" className="min-w-0 flex-1 text-lg font-bold">ส่วนที่ 1 ระดับการปฏิบัติตามมาตรฐานตำแหน่ง <span className="text-sm font-semibold text-muted">(60 คะแนน)</span></h2>
          {!readOnly && s.answered < PA2_ITEM_IDS.length && (
            <span className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => fillEmpty(3)}>ข้อที่ว่าง = 3</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => fillEmpty(4)}>ข้อที่ว่าง = 4</Button>
            </span>
          )}
        </div>
        <details className="mb-3 text-sm">
          <summary className="min-h-10 cursor-pointer py-2 font-semibold text-navy-700">ความหมายของระดับ 1–4</summary>
          <ul className="grid gap-1 sm:grid-cols-2">{[1, 2, 3, 4].map((l) => <li key={l}><b>{l}</b> = {LEVEL_LABELS[l]}</li>)}</ul>
        </details>
        {PA2_RUBRIC.map((d) => (
          <div key={d.id} className="mb-3">
            <h3 className="mb-1 rounded-lg bg-indigo-50 px-3 py-2 font-bold text-indigo-950">{d.title}</h3>
            <ol className="divide-y divide-slate-100">
              {d.items.map((it) => {
                n++;
                const val = v.items[it.id];
                return (
                  <li key={it.id} className="flex flex-col gap-2 py-2.5 md:flex-row md:items-center">
                    <p id={`it-${it.id}`} className={`min-w-0 flex-1 ${!val && !readOnly ? "text-slate-900" : ""}`}>
                      <span className="mr-1 font-bold text-muted">{it.code}</span> {it.title}
                    </p>
                    <div role="radiogroup" aria-labelledby={`it-${it.id}`} className="grid shrink-0 grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((lv) => (
                        <label key={lv} title={LEVEL_LABELS[lv]} className="cursor-pointer">
                          <input type="radio" className="peer sr-only" name={`it-${it.id}`} value={lv} disabled={dis} checked={val === lv}
                            onChange={() => setLevel(it.id, lv)} aria-label={`ข้อ ${it.code} ระดับ ${lv} ${LEVEL_LABELS[lv]}`} />
                          <span className={`flex size-12 items-center justify-center rounded-xl border-[1.5px] border-slate-300 bg-white text-lg font-bold text-slate-700 peer-checked:text-white peer-focus-visible:ring-4 peer-focus-visible:ring-indigo-300 ${LEVEL_TONE[lv]} ${readOnly ? "" : "hover:border-indigo-500"}`}>{lv}</span>
                        </label>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
        <p className="text-right font-semibold">รวมส่วนที่ 1: {s.part1}/60 <span className="text-sm font-normal text-muted">(ให้ระดับแล้ว {s.answered}/{n} ข้อ)</span></p>
      </section>

      <section className="rounded-2xl border-[1.5px] border-slate-200 bg-white p-4" aria-labelledby="p2-h">
        <h2 id="p2-h" className="mb-3 text-lg font-bold">ส่วนที่ 2 ผลการดำเนินการตามข้อตกลง (ประเด็นท้าทาย) <span className="text-sm font-semibold text-muted">(40 คะแนน)</span></h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {([["method", "วิธีดำเนินการ"], ["quant", "ผลลัพธ์เชิงปริมาณ"], ["qual", "ผลลัพธ์เชิงคุณภาพ"]] as const).map(([k, label]) => {
            const max = PART2_MAX[k];
            const val = v[k];
            const bad = val !== null && (!Number.isFinite(val) || val < 0 || val > max);
            return (
              <label key={k} className="flex flex-col gap-1">
                <span className="font-semibold">{label} <span className="text-sm text-muted">(0–{max})</span></span>
                <input type="number" inputMode="decimal" step="0.01" min={0} max={max} disabled={dis} value={raw[k]} onChange={(e) => setPart2(k, e.target.value)}
                  aria-invalid={bad || undefined} className={`field-input w-full text-lg ${bad ? "border-red-600" : ""}`} />
                {bad && <span className="text-sm font-semibold text-red-700">ต้องอยู่ระหว่าง 0–{max}</span>}
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-right font-semibold">รวมส่วนที่ 2: {fmt2(s.part2)}/40</p>
      </section>

      <section className="grid gap-3 rounded-2xl border-[1.5px] border-slate-200 bg-white p-4 md:grid-cols-3" aria-label="ความเห็นของกรรมการ">
        {([["strengths", "จุดเด่น"], ["improvements", "จุดที่ควรพัฒนา"], ["comments", "ข้อเสนอแนะ"]] as const).map(([k, label]) => (
          <label key={k} className="flex flex-col gap-1">
            <span className="font-semibold">{label}</span>
            <textarea rows={4} maxLength={2000} disabled={dis} className="field-input w-full" value={v[k]} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} />
          </label>
        ))}
      </section>

      <div className="sticky bottom-[calc(var(--nav-h)+1rem)] z-10 -mx-1 flex flex-col gap-2 rounded-2xl border-[1.5px] border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center">
        <div className="min-w-0 sm:flex-1">
          <p className="truncate text-sm text-muted">{evaluator}</p>
          <p className="text-lg font-bold">
            รวม <span className={s.total >= PASS_SCORE ? "text-green-700" : "text-slate-900"}>{fmt2(s.total)}</span>/100
            <span className="ml-2 whitespace-nowrap text-sm font-semibold text-muted">ส่วน 1 {s.part1} + ส่วน 2 {fmt2(s.part2)}</span>
          </p>
          {error ? <p role="alert" className="text-sm font-semibold text-red-700"><WarningCircle size={16} className="mr-1 inline" />{error}</p>
            : msg ? <p role="status" className="text-sm font-semibold text-green-700"><CheckCircle size={16} weight="fill" className="mr-1 inline" />{msg}</p>
            : !readOnly && s.missing.length ? <p className="text-sm text-amber-800">ยังขาด: {s.missing.join(" · ")}</p> : null}
        </div>
        {!readOnly && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {canDelete && <Button type="button" variant="ghost" className="text-red-700" disabled={busy} onClick={remove}><Trash size={18} /> ลบคะแนน</Button>}
            <Button type="submit" size="lg" disabled={busy}><FloppyDisk size={20} /> {busy ? "กำลังบันทึก…" : "บันทึกการประเมิน"}</Button>
          </div>
        )}
      </div>
    </form>
  );
}

/** ผู้ดูแล: ยืนยัน / ยกเลิกยืนยันผล */
export function ConfirmBox({ year, staffId, confirmed, ready, avg, passed }: { year: number; staffId: string; confirmed: boolean; ready: boolean; avg: number | null; passed: boolean | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go(c: boolean) {
    if (!c && !window.confirm("ยกเลิกการยืนยันผล? ครูจะไม่เห็นผลจนกว่าจะยืนยันอีกครั้ง")) return;
    setBusy(true); setError(null);
    const r = await confirmResult(year, staffId, c).catch(() => ({ ok: false as const, error: "ทำรายการไม่สำเร็จ" }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.refresh();
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      {confirmed ? (
        <Button variant="secondary" disabled={busy} onClick={() => go(false)}>ยกเลิกการยืนยันผล</Button>
      ) : (
        <Button variant="success" disabled={busy || !ready} onClick={() => go(true)}>
          <SealCheck size={20} /> ยืนยันผล{ready && avg !== null ? ` (${passed ? "ผ่าน" : "ไม่ผ่าน"} · ${fmt2(avg)})` : ""}
        </Button>
      )}
      {!ready && !confirmed && <span className="text-sm text-muted">ยืนยันได้เมื่อกรรมการบันทึกครบ 3 ท่าน</span>}
      {error && <p role="alert" className="w-full text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
}
