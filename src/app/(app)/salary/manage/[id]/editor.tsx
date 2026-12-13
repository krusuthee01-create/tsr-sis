"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle, FloppyDisk, Megaphone, Printer, Trash, UserPlus, UsersThree, Warning, XCircle } from "@phosphor-icons/react";
import { Badge, Button, Card, btnClass } from "@/components/ui";
import { ExportButton } from "@/components/export-button";
import { useToast } from "@/components/toast";
import {
  RANKS, RESULTS, RESULT_TONE, baht, calculate, isCivilTeacher, pctText, pool, rankFor, roundLabel, thaiLongDate, warnings,
  type SalaryBase,
} from "@/lib/salary";
import { deleteRound, publishRound, removeRow, saveRound, saveRows, type RowInput } from "../../actions";
import type { ResultRow, RoundRow } from "../../data";

export type StaffOpt = { id: string; name: string; position: string | null; academic_rank: string | null; active: boolean };

type Draft = {
  staff_id: string; rank: string | null; old: string; pct: string; result: string; score: string; note: string;
  /** ค่าที่บันทึกไว้ (ข้อมูลเดิม/นำเข้า) ใช้ต่อจนกว่าจะแก้เงินเดือน ร้อยละ หรืออันดับ */
  stored: { base: number | null; inc: number; next: number; sp: number } | null;
  saved: boolean;
};

const cell = "h-10 w-full rounded-lg border-[1.5px] border-slate-300 bg-white px-2 text-right tabular-nums";
const sel = "h-10 w-full rounded-lg border-[1.5px] border-slate-300 bg-white px-1";

function fromResult(r: ResultRow): Draft {
  return {
    staff_id: r.staff_id, rank: r.rank, old: String(r.old_salary), pct: String(r.percent), result: r.result,
    score: r.score == null ? "" : String(r.score), note: r.note ?? "",
    stored: { base: r.base_salary, inc: r.inc_amount, next: r.new_salary, sp: r.special_pay }, saved: true,
  };
}

/** ตัวเลขของแถว: คำนวณจากฐาน หรือใช้ค่าที่บันทึกไว้ถ้ายังไม่ได้แก้ */
function figures(d: Draft, b: SalaryBase | undefined) {
  const old = Number(d.old), pct = Number(d.pct);
  if (d.stored) return { old, pct, base: d.stored.base, inc: d.stored.inc, next: d.stored.next, sp: d.stored.sp, ok: true };
  if (!(old > 0) || !(pct >= 0) || d.pct === "" || !b) return { old, pct, base: null, inc: 0, next: 0, sp: 0, ok: false };
  const c = calculate(b, old, pct);
  return { old, pct, base: c.base, inc: c.inc, next: c.newSalary, sp: c.specialPay, ok: true };
}

export function RoundEditor({ round, bases, staff, initial, prevSalary, acks }: {
  round: RoundRow; bases: SalaryBase[]; staff: StaffOpt[]; initial: ResultRow[];
  prevSalary: Record<string, number>; acks: Record<string, string>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const baseMap = useMemo(() => new Map(bases.map((b) => [b.rank, b])), [bases]);
  const staffMap = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const [rows, setRows] = useState<Draft[]>(() => initial.map(fromResult)
    .sort((a, b) => (staffMap.get(a.staff_id)?.name ?? "").localeCompare(staffMap.get(b.staff_id)?.name ?? "", "th")));
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [pick, setPick] = useState("");
  const [bulkPct, setBulkPct] = useState("");
  const [info, setInfo] = useState({ order_no: round.order_no ?? "", order_date: round.order_date ?? "", pool_percent: String(round.pool_percent), note: round.note ?? "" });
  const published = round.status === "published";

  const inRound = new Set(rows.map((r) => r.staff_id));
  const addable = staff.filter((s) => s.active && !inRound.has(s.id));
  const civil = addable.filter((s) => isCivilTeacher(s.position));

  const newDraft = (s: StaffOpt): Draft => ({
    staff_id: s.id, rank: rankFor(s.position, s.academic_rank), old: prevSalary[s.id] ? String(prevSalary[s.id]) : "",
    pct: bulkPct, result: "ดีเด่น", score: "", note: "", stored: null, saved: false,
  });
  const add = (list: StaffOpt[]) => {
    if (!list.length) return;
    setRows((rs) => [...rs, ...list.map(newDraft)]);
    setDirty((d) => new Set([...d, ...list.map((s) => s.id)]));
  };
  const patch = (id: string, p: Partial<Draft>, money = false) => {
    setRows((rs) => rs.map((r) => (r.staff_id === id ? { ...r, ...p, stored: money ? null : r.stored } : r)));
    setDirty((d) => new Set(d).add(id));
  };

  const calc = rows.map((d) => ({ d, f: figures(d, d.rank ? baseMap.get(d.rank) : undefined) }));
  const valid = calc.filter((c) => c.f.ok);
  const p = pool(valid.map((c) => ({ old_salary: c.f.old, inc_amount: c.f.inc })), Number(info.pool_percent) || 0);
  const avgPct = valid.length ? valid.reduce((s, c) => s + c.f.pct, 0) / valid.length : 0;
  const ackCount = rows.filter((r) => acks[r.staff_id]).length;
  const resultCount = RESULTS.map((x) => [x, rows.filter((r) => r.result === x).length] as const).filter(([, n]) => n);

  const save = () => start(async () => {
    const changed = calc.filter((c) => dirty.has(c.d.staff_id));
    const bad = changed.find((c) => !c.f.ok);
    if (bad) { toast(`กรอกเงินเดือนเดิม ร้อยละ และอันดับของ ${staffMap.get(bad.d.staff_id)?.name ?? ""} ให้ครบ`, "error"); return; }
    if (published && changed.some((c) => c.d.saved) && !confirm("รอบนี้ประกาศแล้ว ผู้ที่ถูกแก้ผลต้องกดรับทราบใหม่ บันทึกต่อหรือไม่?")) return;
    const payload: RowInput[] = changed.map(({ d, f }) => ({
      staff_id: d.staff_id, rank: d.rank, old_salary: f.old, base_salary: f.base, percent: f.pct, inc_amount: f.inc,
      new_salary: f.next, special_pay: f.sp, result: d.result, score: d.score === "" ? null : Number(d.score), note: d.note || null,
    }));
    const res = await saveRows(round.id, payload);
    if (!res.ok) { toast(res.error, "error"); return; }
    setRows((rs) => rs.map((r) => (dirty.has(r.staff_id) ? { ...r, saved: true } : r)));
    setDirty(new Set());
    toast(`บันทึกแล้ว ${res.saved} คน`, "success");
    router.refresh();
  });

  const remove = (id: string, saved: boolean) => start(async () => {
    if (saved) {
      const res = await removeRow(round.id, id);
      if (!res.ok) { toast(res.error, "error"); return; }
    }
    setRows((rs) => rs.filter((r) => r.staff_id !== id));
    setDirty((d) => { const n = new Set(d); n.delete(id); return n; });
  });

  const togglePublish = () => start(async () => {
    if (dirty.size) { toast("บันทึกการแก้ไขก่อน แล้วจึงประกาศผล", "error"); return; }
    const msg = published
      ? "ยกเลิกการประกาศผล? ครูจะไม่เห็นผลรอบนี้จนกว่าจะประกาศอีกครั้ง"
      : `ประกาศผลให้ ${rows.length} คนเห็นผลของตนเอง และส่งการแจ้งเตือน (ไม่มีตัวเลขในการแจ้งเตือน)?`;
    if (!confirm(msg)) return;
    const res = await publishRound(round.id, !published);
    if (!res.ok) { toast(res.error, "error"); return; }
    toast(published ? "ยกเลิกการประกาศผลแล้ว" : `ประกาศผลแล้ว ${res.count} คน`, "success");
    router.refresh();
  });

  const saveInfo = () => start(async () => {
    const res = await saveRound(round.id, {
      fiscal_year: round.fiscal_year, round: round.round, effective_date: round.effective_date,
      order_no: info.order_no, order_date: info.order_date || null, note: info.note, pool_percent: Number(info.pool_percent),
    });
    if (!res.ok) { toast(res.error, "error"); return; }
    toast("บันทึกข้อมูลคำสั่งแล้ว", "success");
    router.refresh();
  });

  const drop = () => start(async () => {
    if (!confirm("ลบรอบนี้และผลทั้งหมดในรอบ?")) return;
    const res = await deleteRound(round.id);
    if (!res.ok) { toast(res.error, "error"); return; }
    router.push("/salary/manage");
  });

  const applyBulk = () => {
    if (bulkPct === "" || !(Number(bulkPct) >= 0)) return;
    setRows((rs) => rs.map((r) => ({ ...r, pct: bulkPct, stored: null })));
    setDirty(new Set(rows.map((r) => r.staff_id)));
  };

  const excel = [
    ["ลำดับ", "ชื่อ-สกุล", "ตำแหน่ง", "อันดับ", "เงินเดือนเดิม", "ฐานในการคำนวณ", "ร้อยละ", "เงินที่ได้เลื่อน", "เงินเดือนใหม่", "ค่าตอบแทนพิเศษ", "ผลการประเมิน", "คะแนน", "รับทราบ", "หมายเหตุ"],
    ...calc.map(({ d, f }, i) => [
      i + 1, staffMap.get(d.staff_id)?.name ?? "", staffMap.get(d.staff_id)?.position ?? "", d.rank ?? "", f.old || null, f.base, f.pct, f.inc, f.next, f.sp,
      d.result, d.score === "" ? null : Number(d.score), acks[d.staff_id] ? thaiLongDate(acks[d.staff_id].slice(0, 10)) : "", d.note,
    ]),
  ] as (string | number | null)[][];

  const over = p.left < 0;

  return (
    <div className="space-y-4">
      {/* สรุปและคำสั่ง */}
      <Card>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-semibold text-muted">วงเงิน {pctText(Number(info.pool_percent) || 0)} ของเงินเดือนรวม {baht(p.total)} บาท</p>
              <p className={`text-sm font-semibold ${over ? "text-red-700" : "text-[#134E4A]"}`}>
                {over ? `เกินวงเงิน ${baht(-p.left, 2)} บาท` : `คงเหลือ ${baht(p.left, 2)} บาท`}
              </p>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100" role="meter" aria-valuemin={0} aria-valuemax={p.limit} aria-valuenow={p.used}
              aria-label="ใช้วงเงิน">
              <div className={`h-full rounded-full ${over ? "bg-red-600" : "bg-[#134E4A]"}`} style={{ width: `${p.limit ? Math.min(100, (p.used / p.limit) * 100) : 0}%` }} />
            </div>
            <p className="mt-2 font-display text-2xl font-semibold tabular-nums">
              {baht(p.used)} <span className="text-base font-normal text-muted">/ {baht(p.limit, 2)} บาท · เฉลี่ย {pctText(avgPct)}</span>
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge tone="gray">{rows.length} คน</Badge>
              {resultCount.map(([x, n]) => <Badge key={x} tone={RESULT_TONE[x]}>{x} {n}</Badge>)}
              {published && <Badge tone={ackCount === rows.length ? "green" : "amber"}>รับทราบ {ackCount}/{rows.length}</Badge>}
            </div>
          </div>
          <details className="rounded-2xl bg-slate-50 px-3 py-2" open={!round.order_no}>
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">ข้อมูลคำสั่งเลื่อนเงินเดือน</summary>
            <div className="grid grid-cols-2 gap-2 pb-2">
              <label className="col-span-1 text-sm">เลขที่คำสั่ง
                <input className="mt-1 h-11 w-full rounded-lg border-[1.5px] border-slate-300 bg-white px-2" value={info.order_no}
                  onChange={(e) => setInfo({ ...info, order_no: e.target.value })} placeholder="เช่น 123/2569" />
              </label>
              <label className="col-span-1 text-sm">ลงวันที่
                <input type="date" className="mt-1 h-11 w-full rounded-lg border-[1.5px] border-slate-300 bg-white px-2" value={info.order_date}
                  onChange={(e) => setInfo({ ...info, order_date: e.target.value })} />
              </label>
              <label className="col-span-1 text-sm">ร้อยละวงเงิน
                <input type="number" step="0.01" min={0} max={10} className="mt-1 h-11 w-full rounded-lg border-[1.5px] border-slate-300 bg-white px-2" value={info.pool_percent}
                  onChange={(e) => setInfo({ ...info, pool_percent: e.target.value })} />
              </label>
              <label className="col-span-2 text-sm">หมายเหตุถึงครูทุกคน (แสดงในหนังสือแจ้งผล)
                <input className="mt-1 h-11 w-full rounded-lg border-[1.5px] border-slate-300 bg-white px-2" value={info.note}
                  onChange={(e) => setInfo({ ...info, note: e.target.value })} />
              </label>
              <div className="col-span-2"><Button variant="secondary" onClick={saveInfo} disabled={pending}>บันทึกข้อมูลคำสั่ง</Button></div>
            </div>
          </details>
        </div>
      </Card>

      {/* แถบคำสั่ง */}
      <div className="no-print sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--color-page)]/95 px-1 py-2 backdrop-blur">
        <Button onClick={save} disabled={pending || !dirty.size}><FloppyDisk size={20} weight="duotone" /> {dirty.size ? `บันทึก (${dirty.size})` : "บันทึกแล้ว"}</Button>
        <Button variant={published ? "secondary" : "primary"} onClick={togglePublish} disabled={pending || !rows.length}>
          {published ? <><XCircle size={20} weight="duotone" /> ยกเลิกประกาศ</> : <><Megaphone size={20} weight="duotone" /> ประกาศผล</>}
        </Button>
        <Link href={`/salary/print/${round.id}`} className={btnClass("secondary")}><Printer size={20} weight="duotone" /> หนังสือแจ้งทุกคน</Link>
        <ExportButton filename={`ผลเลื่อนเงินเดือน-${round.fiscal_year}-ครั้งที่${round.round}.xlsx`}
          sheets={[{ name: "ผลเลื่อนเงินเดือน", rows: excel, widths: [6, 28, 18, 10, 12, 12, 8, 12, 12, 12, 12, 8, 16, 24] }]} />
        {!published && <Button variant="secondary" onClick={drop} disabled={pending} className="ml-auto !text-red-700"><Trash size={20} weight="duotone" /> ลบรอบ</Button>}
      </div>

      {/* เพิ่มรายชื่อ */}
      <Card className="flex flex-wrap items-end gap-3">
        {civil.length > 0 && (
          <Button variant="secondary" onClick={() => add(civil)}><UsersThree size={20} weight="duotone" /> เพิ่มข้าราชการครูที่ยังไม่อยู่ในรอบ ({civil.length})</Button>
        )}
        <div className="flex min-w-[16rem] flex-1 items-end gap-2">
          <label className="flex-1 text-sm">เพิ่มทีละคน
            <select className="mt-1 h-11 w-full rounded-lg border-[1.5px] border-slate-300 bg-white px-2" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">— เลือกบุคลากร —</option>
              {addable.map((s) => <option key={s.id} value={s.id}>{s.name}{s.position ? ` (${s.position})` : ""}</option>)}
            </select>
          </label>
          <Button variant="secondary" disabled={!pick} onClick={() => { const s = staffMap.get(pick); if (s) add([s]); setPick(""); }}><UserPlus size={20} weight="duotone" /> เพิ่ม</Button>
        </div>
        <div className="flex items-end gap-2">
          <label className="w-28 text-sm">ร้อยละทุกคน
            <input type="number" step="0.01" min={0} max={10} inputMode="decimal" className="mt-1 h-11 w-full rounded-lg border-[1.5px] border-slate-300 bg-white px-2 text-right"
              value={bulkPct} onChange={(e) => setBulkPct(e.target.value)} />
          </label>
          <Button variant="secondary" onClick={applyBulk} disabled={bulkPct === "" || !rows.length}>ใช้กับทุกคน</Button>
        </div>
      </Card>

      {/* ตาราง */}
      <Card className="!p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[68rem] text-sm">
            <thead className="bg-slate-50 text-left text-muted">
              <tr>
                <th className="px-3 py-2 font-semibold">ชื่อ-สกุล</th>
                <th className="w-28 px-1 py-2 font-semibold">อันดับ</th>
                <th className="w-28 px-1 py-2 text-right font-semibold">เงินเดือนเดิม</th>
                <th className="w-20 px-1 py-2 text-right font-semibold">ร้อยละ</th>
                <th className="w-20 px-1 py-2 text-right font-semibold">ฐาน</th>
                <th className="w-20 px-1 py-2 text-right font-semibold">ได้เลื่อน</th>
                <th className="w-24 px-1 py-2 text-right font-semibold">เงินเดือนใหม่</th>
                <th className="w-28 px-1 py-2 font-semibold">ผลการประเมิน</th>
                <th className="w-16 px-1 py-2 text-right font-semibold">คะแนน</th>
                <th className="px-1 py-2 font-semibold">หมายเหตุ</th>
                <th className="w-12 px-1 py-2"><span className="sr-only">นำออก</span></th>
              </tr>
            </thead>
            <tbody>
              {calc.map(({ d, f }) => {
                const s = staffMap.get(d.staff_id);
                const b = d.rank ? baseMap.get(d.rank) : undefined;
                const w = f.ok ? warnings({ old_salary: f.old, percent: f.pct, inc_amount: f.inc, new_salary: f.next, special_pay: f.sp, result: d.result, rank: d.rank }, b) : [];
                return (
                  <tr key={d.staff_id} className={`border-t border-line align-top ${dirty.has(d.staff_id) ? "bg-amber-50/50" : ""}`}>
                    <td className="px-3 py-2">
                      <p className="font-semibold">{s?.name ?? "(ไม่พบในทะเบียน)"}</p>
                      <p className="text-xs text-muted">{[s?.position, s?.academic_rank].filter((x) => x && x !== "-").join(" · ")}</p>
                      {acks[d.staff_id] && <p className="flex items-center gap-1 text-xs font-semibold text-green-800"><CheckCircle size={14} weight="fill" /> รับทราบ {thaiLongDate(acks[d.staff_id].slice(0, 10))}</p>}
                      {w.map((x) => <p key={x} className="flex items-center gap-1 text-xs text-amber-800"><Warning size={14} weight="fill" /> {x}</p>)}
                    </td>
                    <td className="px-1 py-2">
                      <select aria-label="อันดับ" className={sel} value={d.rank ?? ""} onChange={(e) => patch(d.staff_id, { rank: e.target.value || null }, true)}>
                        <option value="">—</option>{RANKS.map((r) => <option key={r}>{r}</option>)}
                      </select>
                    </td>
                    <td className="px-1 py-2"><input aria-label="เงินเดือนเดิม" type="number" step="10" min={0} inputMode="decimal" className={cell} value={d.old}
                      onChange={(e) => patch(d.staff_id, { old: e.target.value }, true)} /></td>
                    <td className="px-1 py-2"><input aria-label="ร้อยละ" type="number" step="0.01" min={0} max={10} inputMode="decimal" className={cell} value={d.pct}
                      onChange={(e) => patch(d.staff_id, { pct: e.target.value }, true)} /></td>
                    <td className="px-1 py-2 pt-4 text-right tabular-nums text-muted">{f.base != null ? baht(f.base) : "-"}</td>
                    <td className="px-1 py-2 pt-4 text-right tabular-nums">{f.ok ? baht(f.inc) : "-"}</td>
                    <td className="px-1 py-2 pt-4 text-right font-semibold tabular-nums">
                      {f.ok ? baht(f.next) : "-"}
                      {f.sp > 0 && <p className="text-xs font-normal text-amber-800">+ พิเศษ {baht(f.sp)}</p>}
                    </td>
                    <td className="px-1 py-2">
                      <select aria-label="ผลการประเมิน" className={sel} value={d.result} onChange={(e) => patch(d.staff_id, { result: e.target.value })}>
                        {RESULTS.map((r) => <option key={r}>{r}</option>)}
                      </select>
                    </td>
                    <td className="px-1 py-2"><input aria-label="คะแนนประเมิน" type="number" step="0.01" min={0} max={100} inputMode="decimal" className={cell} value={d.score}
                      onChange={(e) => patch(d.staff_id, { score: e.target.value })} /></td>
                    <td className="px-1 py-2"><input aria-label="หมายเหตุ" className="h-10 w-full min-w-[8rem] rounded-lg border-[1.5px] border-slate-300 bg-white px-2" value={d.note}
                      onChange={(e) => patch(d.staff_id, { note: e.target.value })} /></td>
                    <td className="px-1 py-2">
                      <button type="button" aria-label={`นำ ${s?.name ?? ""} ออกจากรอบ`} disabled={pending || (published && d.saved)}
                        onClick={() => remove(d.staff_id, d.saved)}
                        className="flex size-10 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-30">
                        <Trash size={20} />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr><td colSpan={11} className="px-3 py-8 text-center text-muted">ยังไม่มีรายชื่อในรอบนี้ — กด “เพิ่มข้าราชการครู” ด้านบน</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-sm text-muted">
        เงินที่ได้เลื่อน = ฐานในการคำนวณ × ร้อยละ ปัดขึ้นเป็นหลักสิบบาท · ฐานช่วงบนใช้เมื่อเงินเดือนเดิมถึงขั้นต่ำช่วงบน · ส่วนที่เกินขั้นสูงเป็นค่าตอบแทนพิเศษ ·
        เงินเดือนเดิมของคนที่เพิ่มใหม่ดึงจากเงินเดือนใหม่ของรอบก่อน · {roundLabel(round.fiscal_year, round.round)}
      </p>
    </div>
  );
}
