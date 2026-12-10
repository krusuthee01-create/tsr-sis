"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle, FileXls } from "@phosphor-icons/react";
import { Button, Card, SectionTitle, Stat } from "@/components/ui";
import { readWorkbook } from "@/lib/excel";
import { matchStaff, sheetRows } from "@/lib/training";
import { PLC_SHEETS, parseLegacyPlc, type PlcParseResult } from "@/lib/plc-import";
import { importPlc, type PlcImportPayload } from "../actions";

type Staff = { id: string; name: string };

/**
 * เลือกไฟล์ Excel ระบบ PLC เดิม → ตรวจสรุป → จับคู่ชื่อผู้บันทึก/สมาชิก/ครูต้นแบบ → นำเข้า (ซ้ำได้ ไม่เพิ่มซ้ำ)
 * อ่านเฉพาะชีต PLC_RECORDS และ PLC_MEMBERS — ไม่อ่านชีต USERS (มีรหัสผ่าน) และไม่นำเข้าลายเซ็น
 */
export function PlcImportView({ staff }: { staff: Staff[] }) {
  const [res, setRes] = useState<PlcParseResult | null>(null);
  const [file, setFile] = useState("");
  const [manual, setManual] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ inserted: number; updated: number } | null>(null);

  async function pick(f: File | undefined) {
    if (!f) return;
    setError(null); setDone(null); setRes(null); setManual({});
    setBusy("กำลังอ่านไฟล์…");
    try {
      const sheet = await readWorkbook(f, [...PLC_SHEETS]);
      if (!sheet("PLC_RECORDS")) throw new Error(`${f.name}: ไม่พบชีต PLC_RECORDS — เลือกไฟล์ของระบบรายงาน PLC เดิม`);
      const r = parseLegacyPlc(sheetRows(sheet("PLC_RECORDS")), sheetRows(sheet("PLC_MEMBERS")));
      if (!r.items.length) throw new Error(`${f.name}: ไม่พบบันทึก PLC ที่นำเข้าได้`);
      setRes(r); setFile(f.name);
    } catch (e) {
      setError((e as Error).message || "อ่านไฟล์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  // ชื่อในไฟล์ → ทะเบียนครู: ตรงกัน / ระบบเดา / ผู้ดูแลเลือก
  const names = useMemo(() => {
    const m = new Map<string, { name: string; n: number; role: Set<string>; id: string | null; guess: boolean }>();
    const add = (name: string | null, role: string) => {
      if (!name) return;
      const e = m.get(name) ?? { name, n: 0, role: new Set<string>(), ...matchStaff(name, staff) };
      e.n++; e.role.add(role); m.set(name, e);
    };
    for (const it of res?.items ?? []) {
      add(it.recorder, "ผู้บันทึก"); add(it.model_name, "ครูต้นแบบ");
      for (const mb of it.members) add(mb.name, "สมาชิก");
    }
    return [...m.values()];
  }, [res, staff]);
  const idOf = (name: string | null) => {
    if (!name) return null;
    if (name in manual) return manual[name] || null;
    return names.find((n) => n.name === name)?.id ?? null;
  };
  const review = names.filter((n) => !n.id || n.guess).sort((a, b) => b.role.has("ผู้บันทึก") === a.role.has("ผู้บันทึก") ? a.name.localeCompare(b.name, "th") : b.role.has("ผู้บันทึก") ? 1 : -1);
  const items = res?.items ?? [];
  const ready = items.filter((it) => idOf(it.recorder));
  const count = (t: string) => items.filter((i) => i.legacy_type === t).length;

  async function run() {
    setError(null);
    const total = { inserted: 0, updated: 0 };
    const payload: PlcImportPayload[] = ready.map(({ recorder, members, ...rest }) => ({
      ...rest, created_by: idOf(recorder)!, model_staff_id: idOf(rest.model_name),
      members: members.map((m) => ({ staff_id: idOf(m.name), name: m.name, role: m.role })),
    }));
    const size = 30;
    for (let i = 0; i < payload.length; i += size) {
      setBusy(`กำลังนำเข้า ${Math.min(i + size, payload.length)}/${payload.length}…`);
      const r = await importPlc(payload.slice(i, i + size));
      if (!r.ok) { setBusy(null); return setError(`${r.error} (นำเข้าแล้ว ${total.inserted + total.updated} รายการ กดนำเข้าซ้ำได้ ไม่เพิ่มซ้ำ)`); }
      total.inserted += r.inserted; total.updated += r.updated;
    }
    setBusy(null);
    setDone(total);
  }

  return (
    <>
      <Card className="flex flex-col gap-2 text-[0.9375rem]">
        <SectionTitle>วิธีเตรียมไฟล์</SectionTitle>
        <ol className="list-decimal pl-5">
          <li>เปิด Google Sheet ของระบบรายงาน PLC เดิม</li>
          <li>เมนู ไฟล์ › ดาวน์โหลด › Microsoft Excel (.xlsx)</li>
          <li>เลือกไฟล์ด้านล่าง — ระบบอ่านเฉพาะชีต PLC_RECORDS และ PLC_MEMBERS ไม่อ่านชีต USERS (มีรหัสผ่าน) และไม่นำเข้าลายเซ็น</li>
        </ol>
        <p className="text-sm text-muted">PLC-1 → ขั้นค้นหาปัญหา · PLC-2 → ออกแบบ/ลงมือ (ประเภทออกแบบแผนฯ พร้อมรายการพิจารณาแผน) · PLC-3 → สะท้อนผล — ข้อมูลเดิมจัดลงแบบบันทึก 7 ข้อ · ภาพ แผน และ PDF เดิมเก็บเป็นลิงก์ Google Drive · นำเข้าซ้ำได้ ไม่เพิ่มซ้ำ (ปรับปรุงตามรหัสเดิม)</p>
      </Card>

      <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-green-400 bg-green-50 p-4 text-center hover:bg-green-100">
        <FileXls size={32} className="text-green-700" />
        <span className="font-semibold text-green-800">{busy && !res ? busy : res ? `${file} — เลือกไฟล์ใหม่` : "เลือกไฟล์ Excel ของระบบ PLC เดิม"}</span>
        <input id="plc-import-file" type="file" accept=".xlsx,.xls" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {res && !done && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="บันทึก PLC" value={items.length} tone="blue" sub={`PLC-1 ${count("PLC-1")} · PLC-2 ${count("PLC-2")} · PLC-3 ${count("PLC-3")}`} />
            <Stat label="รายชื่อสมาชิก" value={res.members} tone="green" />
            <Stat label="ภาพกิจกรรม" value={items.reduce((s, i) => s + i.photos.length, 0)} sub={`ไฟล์แผน ${items.filter((i) => i.plan_file).length}`} />
            <Stat label="ไม่นำเข้า" value={res.skipped} sub="วันที่/ประเภทไม่ถูกต้อง" />
          </div>

          <Card className="flex flex-col gap-3">
            <SectionTitle>1. จับคู่ชื่อกับทะเบียนครู ({names.length} ชื่อ)</SectionTitle>
            {review.length ? (
              <>
                <p className="text-sm">ชื่อที่ไม่ตรงกับทะเบียน — เลือกให้ถูกต้อง · ผู้บันทึกที่ “ข้าม” จะไม่นำเข้าบันทึกของคนนั้น · สมาชิกที่ข้ามยังแสดงชื่อในบันทึก แต่ไม่นับชั่วโมง PLC</p>
                <ul className="flex flex-col divide-y divide-slate-100">
                  {review.map((n) => (
                    <li key={n.name} className="grid gap-1 py-2 md:grid-cols-[1fr_18rem] md:items-center">
                      <span className="min-w-0">
                        <span className="font-semibold">{n.name}</span>
                        <span className="ml-2 text-xs text-muted">{[...n.role].join(" / ")} · {n.n} ครั้ง{n.guess ? " · ระบบเดาจากชื่อที่คล้าย" : ""}</span>
                      </span>
                      <select aria-label={`ครูสำหรับ ${n.name}`} className="field-input" value={n.name in manual ? manual[n.name] : n.id ?? ""}
                        onChange={(e) => setManual((m) => ({ ...m, [n.name]: e.target.value }))}>
                        <option value="">— ข้าม / บุคคลภายนอก —</option>
                        {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="flex items-center gap-2 text-sm text-green-800"><CheckCircle size={20} weight="fill" /> ทุกชื่อตรงกับทะเบียนครู</p>}
          </Card>

          <Card className="flex flex-col gap-3">
            <SectionTitle>2. นำเข้า</SectionTitle>
            <p className="text-sm">พร้อมนำเข้า <b>{ready.length}</b> จาก {items.length} บันทึก{items.length - ready.length ? ` (ข้าม ${items.length - ready.length} บันทึก ที่ยังไม่ได้เลือกผู้บันทึก)` : ""}</p>
            <Button onClick={run} disabled={Boolean(busy) || !ready.length}>{busy ?? `นำเข้า ${ready.length} บันทึก`}</Button>
          </Card>
        </>
      )}

      {done && (
        <Card className="flex flex-col gap-2">
          <p className="flex items-center gap-2 font-semibold text-green-800"><CheckCircle size={22} weight="fill" /> นำเข้าเรียบร้อย</p>
          <p className="text-sm">เพิ่มใหม่ {done.inserted} · ปรับปรุง {done.updated}</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/plc?t=all" className="font-semibold text-navy-700 underline">ดูบันทึกทั้งโรงเรียน</Link>
            <span className="text-muted">·</span>
            <Link href="/plc?t=summary" className="font-semibold text-navy-700 underline">สรุป / ชั่วโมงรายคน</Link>
          </div>
        </Card>
      )}
    </>
  );
}
