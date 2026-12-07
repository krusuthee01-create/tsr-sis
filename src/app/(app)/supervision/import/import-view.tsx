"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle, FileXls } from "@phosphor-icons/react";
import { Button, Card, SectionTitle, Stat } from "@/components/ui";
import { readWorkbook } from "@/lib/excel";
import { formatThaiDate } from "@/lib/thai-date";
import { matchStaff, sheetRows } from "@/lib/training";
import { SUP_SHEETS, parseSupervision, type SupParseResult } from "@/lib/supervision-import";
import { importSupervision, type SupImportPayload } from "../actions";

type Staff = { id: string; name: string };
type Done = { inserted: number; updated: number; kept: number; evaluations: number; files: number; skipped: number };

/**
 * เลือกไฟล์ Excel ของระบบนิเทศเดิม → ตรวจสรุป → จับคู่ชื่อครู/ผู้นิเทศ → นำเข้า (ซ้ำได้ ไม่เพิ่มซ้ำ)
 * อ่านเฉพาะชีต Bookings, Evaluations, Submissions, TeachingPhotos — ไม่อ่านชีต Users (มีรหัสผ่าน)
 */
export function SupImportView({ staff }: { staff: Staff[] }) {
  const [res, setRes] = useState<SupParseResult | null>(null);
  const [file, setFile] = useState("");
  const [manual, setManual] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  async function pick(f: File | undefined) {
    if (!f) return;
    setError(null); setDone(null); setRes(null); setManual({});
    setBusy("กำลังอ่านไฟล์…");
    try {
      const sheet = await readWorkbook(f, [...SUP_SHEETS]);
      if (!sheet("Bookings") && !sheet("Evaluations")) throw new Error(`${f.name}: ไม่พบชีต Bookings หรือ Evaluations — เลือกไฟล์ของระบบนิเทศเดิม`);
      const r = parseSupervision((n) => sheetRows(sheet(n)));
      if (!r.items.length) throw new Error(`${f.name}: ไม่พบรายการนิเทศที่นำเข้าได้`);
      setRes(r); setFile(f.name);
    } catch (e) {
      setError((e as Error).message || "อ่านไฟล์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  // ชื่อในไฟล์ (ครู + ผู้นิเทศ) → บุคลากร: ตรงกัน / ระบบเดา / ผู้ดูแลเลือก
  const names = useMemo(() => {
    const m = new Map<string, { name: string; n: number; role: Set<string>; id: string | null; guess: boolean }>();
    const add = (name: string | null, role: string) => {
      if (!name) return;
      const e = m.get(name) ?? { name, n: 0, role: new Set<string>(), ...matchStaff(name, staff) };
      e.n++; e.role.add(role); m.set(name, e);
    };
    for (const it of res?.items ?? []) { add(it.owner, "ครู"); add(it.supervisor_name, "ผู้นิเทศ"); }
    return [...m.values()];
  }, [res, staff]);
  const idOf = (name: string | null) => {
    if (!name) return null;
    if (name in manual) return manual[name] || null;
    return names.find((n) => n.name === name)?.id ?? null;
  };
  const review = names.filter((n) => !n.id || n.guess).sort((a, b) => a.name.localeCompare(b.name, "th"));
  const items = res?.items ?? [];
  const ready = items.filter((it) => idOf(it.owner));
  const stat = {
    booking: items.filter((i) => i.source === "booking").length,
    legacy: items.filter((i) => i.source === "evaluation").length,
    evals: items.filter((i) => i.evaluation).length,
    photos: items.reduce((s, i) => s + i.files.filter((f) => f.kind === "photo").length, 0),
    docs: items.reduce((s, i) => s + i.files.filter((f) => f.kind !== "photo").length, 0),
  };

  async function run() {
    setError(null);
    const total: Done = { inserted: 0, updated: 0, kept: 0, evaluations: 0, files: 0, skipped: 0 };
    const payload: SupImportPayload[] = ready.map(({ owner, teacher_code: _t, source: _s, supervisor_name, ...rest }) => {
      void _t; void _s;
      return { ...rest, staff_id: idOf(owner)!, supervisor_id: idOf(supervisor_name) };
    });
    const size = 40;
    for (let i = 0; i < payload.length; i += size) {
      setBusy(`กำลังนำเข้า ${Math.min(i + size, payload.length)}/${payload.length}…`);
      const r = await importSupervision(payload.slice(i, i + size));
      if (!r.ok) { setBusy(null); return setError(`${r.error} (นำเข้าแล้ว ${total.inserted + total.updated} รายการ กดนำเข้าซ้ำได้ ไม่เพิ่มซ้ำ)`); }
      for (const k of Object.keys(total) as (keyof Done)[]) total[k] += r[k];
    }
    setBusy(null);
    setDone(total);
  }

  return (
    <>
      <Card className="flex flex-col gap-2 text-[0.9375rem]">
        <SectionTitle>วิธีเตรียมไฟล์</SectionTitle>
        <ol className="list-decimal pl-5">
          <li>เปิด Google Sheet ของระบบนิเทศภายในเดิม</li>
          <li>เมนู ไฟล์ › ดาวน์โหลด › Microsoft Excel (.xlsx)</li>
          <li>เลือกไฟล์ด้านล่าง — ระบบอ่านเฉพาะชีต Bookings, Evaluations, Submissions และ TeachingPhotos ไม่อ่านชีต Users (มีรหัสผ่าน)</li>
        </ol>
        <p className="text-sm text-muted">การจองที่ยกเลิก/ลบไม่นำเข้า · ผลประเมินรูปแบบเก่าที่ไม่มีการจอง นำเข้าเป็นประวัติ (ไม่นับในสถิติรายด้าน) · แผน สื่อ และภาพยังอยู่ใน Google Drive เดิม (เก็บเป็นลิงก์) · นำเข้าซ้ำได้ ไม่เพิ่มซ้ำ และไม่ทับรายการที่แก้ไขในระบบใหม่แล้ว</p>
      </Card>

      <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-green-400 bg-green-50 p-4 text-center hover:bg-green-100">
        <FileXls size={32} className="text-green-700" />
        <span className="font-semibold text-green-800">{busy && !res ? busy : res ? `${file} — เลือกไฟล์ใหม่` : "เลือกไฟล์ Excel ของระบบนิเทศเดิม"}</span>
        <input id="sup-import-file" type="file" accept=".xlsx,.xls" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {res && !done && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="รายการนิเทศ" value={items.length} tone="blue" sub={`จากการจอง ${stat.booking} · ผลเดิมไม่มีการจอง ${stat.legacy}`} />
            <Stat label="ผลการนิเทศ" value={stat.evals} tone="green" sub={`รูปแบบเก่า ${items.filter((i) => i.evaluation?.legacy_format).length}`} />
            <Stat label="ภาพกิจกรรม" value={stat.photos} sub={`เอกสาร/ลิงก์ ${stat.docs}`} />
            <Stat label="ไม่นำเข้า" value={res.skipped.cancelled + res.skipped.deleted + res.skipped.badRows} sub={`ยกเลิก ${res.skipped.cancelled} · ลบ ${res.skipped.deleted}${res.skipped.badRows ? ` · ข้อมูลไม่ครบ ${res.skipped.badRows}` : ""}`} />
          </div>

          <Card className="flex flex-col gap-3">
            <SectionTitle>1. จับคู่ชื่อครูและผู้นิเทศ ({names.length} คน)</SectionTitle>
            {review.length ? (
              <>
                <p className="text-sm">ชื่อที่ไม่ตรงกับทะเบียนบุคลากร — ตรวจสอบ/เลือกให้ถูกต้อง (ครูที่เลือก &quot;ข้าม&quot; จะไม่นำเข้ารายการของครูคนนั้น · ผู้นิเทศที่ข้ามยังแสดงชื่อในผลการนิเทศ)</p>
                <ul className="flex flex-col divide-y divide-slate-100">
                  {review.map((n) => (
                    <li key={n.name} className="grid gap-1 py-2 md:grid-cols-[1fr_18rem] md:items-center">
                      <span className="min-w-0">
                        <span className="font-semibold">{n.name}</span>
                        <span className="ml-2 text-xs text-muted">{[...n.role].join(" / ")} · {n.n} รายการ{n.guess ? " · ระบบเดาจากชื่อที่คล้าย" : ""}</span>
                      </span>
                      <select aria-label={`บุคลากรสำหรับ ${n.name}`} className="field-input" value={n.name in manual ? manual[n.name] : n.id ?? ""}
                        onChange={(e) => setManual((m) => ({ ...m, [n.name]: e.target.value }))}>
                        <option value="">— ข้าม —</option>
                        {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="flex items-center gap-2 text-sm text-green-800"><CheckCircle size={20} weight="fill" /> ทุกชื่อตรงกับทะเบียนบุคลากร</p>}
          </Card>

          {res.guessed.length > 0 && (
            <Card>
              <details>
                <summary className="cursor-pointer font-semibold">2. เอกสาร/อัลบั้มที่ระบบเดิมไม่ได้ผูกกับการจอง ({res.guessed.length}) — ผูกกับการนิเทศของครูคนเดียวกันที่วันใกล้ที่สุด</summary>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[36rem] text-sm">
                    <thead><tr className="text-left text-muted"><th className="py-1 pr-3 font-medium">รายการ</th><th className="py-1 pr-3 font-medium">ครู</th><th className="py-1 pr-3 font-medium">วันที่ส่ง</th><th className="py-1 font-medium">ผูกกับการนิเทศ</th></tr></thead>
                    <tbody>
                      {res.guessed.map((g, i) => (
                        <tr key={i} className="border-t border-slate-100">
                          <td className="py-1.5 pr-3">{g.what}</td><td className="py-1.5 pr-3">{g.owner}</td>
                          <td className="py-1.5 pr-3 whitespace-nowrap">{g.date ? formatThaiDate(g.date) : "-"}</td>
                          <td className="py-1.5">{formatThaiDate(g.to.slice(0, 10))} {g.to.slice(11)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
              {res.unlinked.length > 0 && <p className="mt-2 text-sm text-amber-800">จับคู่ไม่ได้ {res.unlinked.length} รายการ (ไม่นำเข้า): {res.unlinked.map((u) => `${u.what} ${u.owner}`).join(", ")}</p>}
            </Card>
          )}

          <Card className="flex flex-col gap-3">
            <SectionTitle>{res.guessed.length ? "3" : "2"}. นำเข้า</SectionTitle>
            <p className="text-sm">พร้อมนำเข้า <b>{ready.length}</b> จาก {items.length} รายการ{items.length - ready.length ? ` (ข้าม ${items.length - ready.length} รายการ ที่ยังไม่ได้เลือกครู)` : ""}</p>
            <Button onClick={run} disabled={Boolean(busy) || !ready.length}>{busy ?? `นำเข้า ${ready.length} รายการ`}</Button>
          </Card>
        </>
      )}

      {done && (
        <Card className="flex flex-col gap-2">
          <p className="flex items-center gap-2 font-semibold text-green-800"><CheckCircle size={22} weight="fill" /> นำเข้าเรียบร้อย</p>
          <p className="text-sm">เพิ่มใหม่ {done.inserted} · ปรับปรุง {done.updated}{done.kept ? ` · คงไว้ (แก้ไขในระบบใหม่แล้ว) ${done.kept}` : ""} · ผลการนิเทศ {done.evaluations} · ไฟล์/ลิงก์ {done.files}{done.skipped ? ` · ข้าม ${done.skipped}` : ""}</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/supervision?t=manage&s=completed" className="font-semibold text-navy-700 underline">ดูรายการนิเทศแล้ว</Link>
            <span className="text-muted">·</span>
            <Link href="/supervision?t=overview" className="font-semibold text-navy-700 underline">ภาพรวม</Link>
          </div>
        </Card>
      )}
    </>
  );
}
