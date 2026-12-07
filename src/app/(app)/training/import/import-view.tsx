"use client";

import { useMemo, useState } from "react";
import { FileXls } from "@phosphor-icons/react";
import { Button, Card, SectionTitle } from "@/components/ui";
import { readWorkbook } from "@/lib/excel";
import { formatThaiDate } from "@/lib/thai-date";
import { dedupeTrainings, fmtHours, legacyA, legacyB, matchStaff, sheetRows, type LegacyTraining } from "@/lib/training";
import { importTraining } from "../../work/actions";

type Staff = { id: string; name: string };

/**
 * ขั้นตอน: เลือกไฟล์ Excel ของระบบเดิม (ได้ทั้ง 2 ไฟล์) → จับคู่ชื่อครู → ตรวจรายการที่อาจซ้ำ → นำเข้า
 * อ่านเฉพาะชีต Records (ระบบ A) และ Trainings (ระบบ B) — ไม่อ่านชีต Users (มีรหัสผ่าน)
 */
export function TrainingImportView({ staff }: { staff: Staff[] }) {
  const [rows, setRows] = useState<LegacyTraining[]>([]);
  const [loaded, setLoaded] = useState<string[]>([]);
  const [manual, setManual] = useState<Record<string, string>>({});
  const [same, setSame] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ inserted: number; updated: number } | null>(null);

  async function pick(list: FileList | null) {
    const files = [...(list ?? [])];
    if (!files.length) return;
    setError(null); setDone(null);
    setBusy("กำลังอ่านไฟล์…");
    try {
      const got: LegacyTraining[] = [];
      const names: string[] = [];
      for (const file of files) {
        const sheet = await readWorkbook(file, ["Records", "Trainings"]);
        const a = sheetRows(sheet("Records")).map(legacyA).filter((x): x is LegacyTraining => Boolean(x));
        const b = sheetRows(sheet("Trainings")).map(legacyB).filter((x): x is LegacyTraining => Boolean(x));
        if (!a.length && !b.length) throw new Error(`${file.name}: ไม่พบชีต Records หรือ Trainings ที่มีข้อมูล`);
        got.push(...a, ...b);
        names.push(`${file.name} (${a.length ? `ระบบรายงานการอบรม ${a.length} รายการ` : `e-Training ${b.length} รายการ`})`);
      }
      // เลือกไฟล์เพิ่มทีละไฟล์ได้: แทนที่รายการจากแหล่งเดียวกัน
      setRows((prev) => {
        const ids = new Set(got.map((g) => g.legacy_id));
        return [...prev.filter((p) => !ids.has(p.legacy_id)), ...got];
      });
      setLoaded((l) => [...l, ...names]);
    } catch (e) {
      setError((e as Error).message || "อ่านไฟล์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  // ชื่อครูในไฟล์ → รหัสครู (ตรงกัน / ระบบเดา / ผู้ดูแลเลือก)
  const names = useMemo(() => {
    const m = new Map<string, { name: string; n: number; id: string | null; guess: boolean }>();
    for (const r of rows) {
      const e = m.get(r.owner) ?? { name: r.owner, n: 0, ...matchStaff(r.owner, staff) };
      e.n++; m.set(r.owner, e);
    }
    return [...m.values()].sort((a, b) => Number(Boolean(a.id) && !a.guess) - Number(Boolean(b.id) && !b.guess) || a.name.localeCompare(b.name, "th"));
  }, [rows, staff]);
  const staffOf = (owner: string) => {
    if (owner in manual) return manual[owner] || null;
    return names.find((n) => n.name === owner)?.id ?? null;
  };
  // คู่ที่อาจซ้ำ: คำนวณก่อนผู้ดูแลติ๊ก (รายการคงที่ ติ๊ก/เอาออกได้) · ผลนำเข้าคำนวณรวมคู่ที่ติ๊กแล้ว
  const maybe = useMemo(() => dedupeTrainings(rows, staffOf).maybe,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, names, manual]);
  const result = useMemo(() => dedupeTrainings(rows, staffOf, same),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, names, manual, same]);
  const skipped = rows.filter((r) => !staffOf(r.owner)).length;
  const staffName = (id: string | null) => staff.find((s) => s.id === id)?.name ?? "";
  const nA = rows.filter((r) => r.source === "A").length, nB = rows.length - nA;

  async function run() {
    setError(null);
    let inserted = 0, updated = 0;
    const items = result.items;
    for (let i = 0; i < items.length; i += 100) {
      setBusy(`กำลังนำเข้า ${Math.min(i + 100, items.length)}/${items.length}…`);
      const r = await importTraining(items.slice(i, i + 100));
      if (!r.ok) { setBusy(null); return setError(`${r.error} (นำเข้าแล้ว ${inserted} รายการ กดนำเข้าซ้ำได้)`); }
      inserted += r.inserted; updated += r.updated;
    }
    setBusy(null);
    setDone({ inserted, updated });
  }

  return (
    <>
      <Card className="flex flex-col gap-2 text-[0.9375rem]">
        <SectionTitle>วิธีเตรียมไฟล์</SectionTitle>
        <ol className="list-decimal pl-5">
          <li>เปิด Google Sheet ของ &quot;ระบบรายงานการอบรมออนไลน์&quot; และของ &quot;e-Training&quot;</li>
          <li>เมนู ไฟล์ › ดาวน์โหลด › Microsoft Excel (.xlsx) ทั้ง 2 ไฟล์</li>
          <li>เลือกทั้ง 2 ไฟล์ด้านล่าง (เลือกพร้อมกัน หรือทีละไฟล์ก็ได้) ระบบอ่านเฉพาะชีต Records และ Trainings — ไม่อ่านชีต Users</li>
        </ol>
        <p className="text-sm text-muted">รายการที่ครูบันทึกไว้ทั้ง 2 ระบบ (ครูคนเดียวกัน วันที่เริ่มเดียวกัน หัวข้อคล้ายกัน) นำเข้าครั้งเดียว · วันที่ที่บันทึกปี พ.ศ. ผิดเป็น ค.ศ. ระบบแก้ให้ · ภาพยังอยู่ใน Google Drive เดิม · นำเข้าซ้ำได้ ไม่เพิ่มซ้ำ</p>
      </Card>
      <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-green-400 bg-green-50 p-4 text-center hover:bg-green-100">
        <FileXls size={32} className="text-green-700" />
        <span className="font-semibold text-green-800">{busy && !rows.length ? busy : rows.length ? "เลือกไฟล์เพิ่ม" : "เลือกไฟล์ Excel ของระบบเดิม"}</span>
        <input type="file" accept=".xlsx,.xls" multiple className="sr-only" onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
      </label>
      {loaded.length > 0 && <ul className="list-disc pl-5 text-sm text-muted">{loaded.map((l, i) => <li key={i}>{l}</li>)}</ul>}

      {rows.length > 0 && (
        <>
          <Card className="flex flex-col gap-3">
            <SectionTitle>1. จับคู่ชื่อครู ({names.length} คน)</SectionTitle>
            {names.some((n) => !n.id || n.guess) ? (
              <>
                <p className="text-sm">ชื่อที่สะกดไม่ตรงกับทะเบียนครู — ตรวจสอบ/เลือกครูให้ถูกต้อง (เลือก &quot;ข้าม&quot; = ไม่นำเข้ารายการของชื่อนั้น)</p>
                <ul className="flex flex-col gap-2">
                  {names.filter((n) => !n.id || n.guess).map((n) => (
                    <li key={n.name} className="grid gap-1 md:grid-cols-[1fr_16rem] md:items-center">
                      <span>{n.name || "(ไม่มีชื่อ)"} <span className="text-sm text-muted">({n.n} รายการ{n.guess && !(n.name in manual) ? " · ระบบเดาให้" : ""})</span></span>
                      <select className="field-input" value={n.name in manual ? manual[n.name] : n.id ?? ""} onChange={(e) => setManual((m) => ({ ...m, [n.name]: e.target.value }))} aria-label={`เลือกครูสำหรับ ${n.name}`}>
                        <option value="">— ข้าม —</option>
                        {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="font-semibold text-green-800">จับคู่ชื่อครูได้ครบทุกคน</p>}
          </Card>

          {maybe.length > 0 && (
            <Card className="flex flex-col gap-3">
              <SectionTitle>2. รายการที่อาจซ้ำ ({maybe.length})</SectionTitle>
              <p className="text-sm">ครูคนเดียวกัน วันเดียวกัน แต่หัวข้อต่างกัน — ติ๊กถ้าเป็นกิจกรรมเดียวกัน (นำเข้าครั้งเดียว) ไม่ติ๊ก = เป็นคนละกิจกรรม นำเข้าทั้งคู่</p>
              <ul className="flex flex-col gap-2">
                {maybe.map((m) => (
                  <li key={m.key}>
                    <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-amber-50 p-3">
                      <input type="checkbox" className="mt-1 size-5" checked={same.has(m.key)} onChange={(e) => setSame((s) => { const n = new Set(s); if (e.target.checked) n.add(m.key); else n.delete(m.key); return n; })} />
                      <span className="min-w-0 text-sm">
                        <b>{staffName(staffOf(m.a.owner))}</b> · {formatThaiDate(m.a.start_date)}
                        <span className="block">ระบบรายงานการอบรม: {m.a.title} ({fmtHours(m.a.hours)} ชม.)</span>
                        <span className="block">e-Training: {m.b.title} ({fmtHours(m.b.hours)} ชม.)</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="flex flex-col gap-3">
            <SectionTitle>{maybe.length ? "3" : "2"}. สรุปก่อนนำเข้า</SectionTitle>
            <ul className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
              <li className="rounded-xl bg-slate-100 p-2"><b className="block text-lg">{nA}</b>ระบบรายงานการอบรม</li>
              <li className="rounded-xl bg-slate-100 p-2"><b className="block text-lg">{nB}</b>e-Training</li>
              <li className="rounded-xl bg-amber-100 p-2"><b className="block text-lg">{result.merged.length}</b>ซ้ำกัน (รวมเป็นรายการเดียว)</li>
              <li className="rounded-xl bg-green-100 p-2"><b className="block text-lg">{result.items.length}</b>จะนำเข้า · {fmtHours(result.items.reduce((s, i) => s + i.hours, 0))} ชม.</li>
            </ul>
            {skipped > 0 && <p className="text-sm text-red-800">ข้าม {skipped} รายการ (ไม่ได้จับคู่ครู)</p>}
            <Button type="button" size="lg" disabled={Boolean(busy) || !result.items.length} onClick={run}>{busy ?? `นำเข้า ${result.items.length} รายการ`}</Button>
          </Card>
        </>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 font-medium text-red-800">{error}</p>}
      {done && (
        <p role="status" className="rounded-xl bg-green-50 p-3 font-semibold text-green-800">
          นำเข้าเสร็จแล้ว: เพิ่มใหม่ {done.inserted} · ปรับปรุง {done.updated} รายการ
        </p>
      )}
    </>
  );
}
