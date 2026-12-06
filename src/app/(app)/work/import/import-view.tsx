"use client";

import { useMemo, useState } from "react";
import { FileXls } from "@phosphor-icons/react";
import { Button, Card, SectionTitle } from "@/components/ui";
import { readWorkbook } from "@/lib/excel";
import { legacyMediaToImport, legacyResearchToImport, legacyToImport, nameKey, type ImportItem, type LegacyMediaItem, type LegacyResearchItem, type LegacyRow, type WorkKind } from "@/lib/work";
import { importMedia, importResearch, importWork } from "../actions";

type Parsed = { kind: WorkKind; row: LegacyRow }[];
// ระบบส่งแผนเดิม: LessonPlans/PostRecords (คอลัมน์ ID, FullName) · ระบบคลังสื่อเดิม: Media (id, creator) · ระบบคลังวิจัยเดิม: Research (ID, Author)
// ไม่อ่านชีต Teachers/Users (มีรหัสผ่าน)
const SHEETS: [string, WorkKind][] = [["LessonPlans", "lesson_plan"], ["PostRecords", "post_teaching"], ["Media", "teaching_media"], ["Research", "research"]];
const ownerName = (p: { kind: WorkKind; row: LegacyRow }) =>
  String((p.kind === "teaching_media" ? p.row.creator : p.kind === "research" ? p.row.Author : p.row.FullName) ?? "").trim();

/** ขั้นตอน: เลือกไฟล์ Excel ที่ดาวน์โหลดจาก Google Sheet → จับคู่ชื่อครู → นำเข้า (นำเข้าซ้ำได้ ไม่เกิดรายการซ้ำ) */
export function ImportView({ staff }: { staff: { id: string; name: string }[] }) {
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [manual, setManual] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ inserted: number; updated: number; skipped: number } | null>(null);
  const byKey = useMemo(() => new Map(staff.map((s) => [nameKey(s.name), s.id])), [staff]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null); setDone(null); setParsed(null);
    setBusy("กำลังอ่านไฟล์…");
    try {
      const sheet = await readWorkbook(file, SHEETS.map((s) => s[0]));
      const out: Parsed = [];
      for (const [name, kind] of SHEETS) {
        const rows = sheet(name);
        if (!rows?.length) continue;
        const head = (rows[0] as unknown[]).map((h) => String(h ?? "").trim());
        for (const r of rows.slice(1)) {
          const row: LegacyRow = {};
          head.forEach((h, i) => { if (h) row[h] = (r as unknown[])[i]; });
          if (kind === "teaching_media" ? row.id : row.ID) out.push({ kind, row });
        }
      }
      if (!out.length) throw new Error("ไม่พบชีต LessonPlans, PostRecords, Media หรือ Research ในไฟล์นี้");
      setParsed(out);
    } catch (e) {
      setError((e as Error).message || "อ่านไฟล์ไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  }

  const names = useMemo(() => {
    const m = new Map<string, { name: string; n: number; id: string | null }>();
    for (const p of parsed ?? []) {
      const name = ownerName(p);
      const k = nameKey(name);
      // ระบบคลังสื่อเดิมบางรายการพิมพ์ "ครู" นำหน้าชื่อ (เช่น ครูสมใจ ใจดี) — ลองตัดออกถ้าจับคู่ไม่ได้
      const e = m.get(name) ?? { name, n: 0, id: byKey.get(k) ?? (k.startsWith("ครู") ? byKey.get(k.slice(3)) : undefined) ?? null };
      e.n++; m.set(name, e);
    }
    return [...m.values()].sort((a, b) => Number(Boolean(a.id)) - Number(Boolean(b.id)) || a.name.localeCompare(b.name, "th"));
  }, [parsed, byKey]);
  const unmatched = names.filter((n) => !n.id && !manual[n.name]);

  async function run() {
    if (!parsed) return;
    const items: ImportItem[] = [];
    const mediaItems: LegacyMediaItem[] = [];
    const researchItems: LegacyResearchItem[] = [];
    let skipped = 0;
    for (const p of parsed) {
      const name = ownerName(p);
      const sid = manual[name] || names.find((n) => n.name === name)?.id;
      if (p.kind === "research") {
        const it = sid ? legacyResearchToImport(p.row, sid) : null;
        if (it) researchItems.push(it); else skipped++;
      } else if (p.kind === "teaching_media") {
        const it = sid ? legacyMediaToImport(p.row, sid) : null;
        if (it) mediaItems.push(it); else skipped++;
      } else {
        const it = sid ? legacyToImport(p.kind, p.row, sid) : null;
        if (it) items.push(it); else skipped++;
      }
    }
    setError(null);
    let inserted = 0, updated = 0;
    const total = items.length + mediaItems.length + researchItems.length;
    for (let i = 0; i < items.length; i += 200) {
      setBusy(`กำลังนำเข้า ${Math.min(i + 200, items.length)}/${total}…`);
      const r = await importWork(items.slice(i, i + 200));
      if (!r.ok) { setBusy(null); return setError(`${r.error} (นำเข้าแล้ว ${inserted} รายการ กดนำเข้าซ้ำได้)`); }
      inserted += r.inserted; updated += r.updated;
    }
    for (let i = 0; i < mediaItems.length; i += 200) {
      setBusy(`กำลังนำเข้าสื่อ ${Math.min(i + 200, mediaItems.length)}/${mediaItems.length}…`);
      const r = await importMedia(mediaItems.slice(i, i + 200));
      if (!r.ok) { setBusy(null); return setError(`${r.error} (นำเข้าแล้ว ${inserted} รายการ กดนำเข้าซ้ำได้)`); }
      inserted += r.inserted; updated += r.updated;
    }
    for (let i = 0; i < researchItems.length; i += 200) {
      setBusy(`กำลังนำเข้างานวิจัย ${Math.min(i + 200, researchItems.length)}/${researchItems.length}…`);
      const r = await importResearch(researchItems.slice(i, i + 200));
      if (!r.ok) { setBusy(null); return setError(`${r.error} (นำเข้าแล้ว ${inserted} รายการ กดนำเข้าซ้ำได้)`); }
      inserted += r.inserted; updated += r.updated;
    }
    setBusy(null);
    setDone({ inserted, updated, skipped });
  }

  return (
    <>
      <Card className="flex flex-col gap-2 text-[0.9375rem]">
        <SectionTitle>วิธีเตรียมไฟล์</SectionTitle>
        <ol className="list-decimal pl-5">
          <li>เปิด Google Sheet ของระบบส่งแผนเดิม ระบบคลังสื่อการเรียนรู้เดิม หรือระบบคลังวิจัยเดิม</li>
          <li>เมนู ไฟล์ › ดาวน์โหลด › Microsoft Excel (.xlsx)</li>
          <li>เลือกไฟล์ด้านล่าง ระบบอ่านชีต LessonPlans, PostRecords, Media (สื่อ) และ Research (วิจัย) — ไม่อ่านชีต Teachers/Users</li>
        </ol>
        <p className="text-sm text-muted">ไฟล์ PDF ยังอยู่ใน Google Drive เดิม ระบบเก็บลิงก์ไว้เปิดดู (ผู้เปิดต้องมีสิทธิ์ในไฟล์นั้นเหมือนเดิม) · นำเข้าซ้ำได้ รายการเดิมจะปรับปรุงสถานะ ไม่เพิ่มซ้ำ</p>
      </Card>
      <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-green-400 bg-green-50 p-4 text-center hover:bg-green-100">
        <FileXls size={32} className="text-green-700" />
        <span className="font-semibold text-green-800">{busy && !parsed ? busy : "เลือกไฟล์ Excel ของระบบเดิม"}</span>
        <input type="file" accept=".xlsx,.xls" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {parsed && (
        <Card className="flex flex-col gap-3">
          <SectionTitle>พบ {parsed.filter((p) => p.kind === "lesson_plan").length} แผน · {parsed.filter((p) => p.kind === "post_teaching").length} บันทึกหลังสอน{parsed.some((p) => p.kind === "teaching_media") ? ` · ${parsed.filter((p) => p.kind === "teaching_media").length} สื่อ` : ""}{parsed.some((p) => p.kind === "research") ? ` · ${parsed.filter((p) => p.kind === "research").length} งานวิจัย` : ""} · ครู {names.length} คน</SectionTitle>
          {names.some((n) => !n.id) ? (
            <>
              <p className="text-sm">ชื่อที่จับคู่กับทะเบียนครูไม่ได้ — เลือกครูให้ตรงกัน (ไม่เลือก = ข้ามรายการของคนนั้น)</p>
              <ul className="flex flex-col gap-2">
                {names.filter((n) => !n.id).map((n) => (
                  <li key={n.name} className="grid gap-1 md:grid-cols-[1fr_16rem] md:items-center">
                    <span>{n.name || "(ไม่มีชื่อ)"} <span className="text-sm text-muted">({n.n} รายการ)</span></span>
                    <select className="field-input" value={manual[n.name] ?? ""} onChange={(e) => setManual((m) => ({ ...m, [n.name]: e.target.value }))} aria-label={`เลือกครูสำหรับ ${n.name}`}>
                      <option value="">— ข้าม —</option>
                      {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="font-semibold text-green-800">จับคู่ชื่อครูได้ครบทุกคน</p>}
          <Button type="button" size="lg" disabled={Boolean(busy)} onClick={run}>
            {busy ?? `นำเข้า${unmatched.length ? ` (ข้าม ${unmatched.reduce((a, n) => a + n.n, 0)} รายการที่ไม่ได้จับคู่)` : ""}`}
          </Button>
        </Card>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 font-medium text-red-800">{error}</p>}
      {done && (
        <p role="status" className="rounded-xl bg-green-50 p-3 font-semibold text-green-800">
          นำเข้าเสร็จแล้ว: เพิ่มใหม่ {done.inserted} · ปรับปรุง {done.updated}{done.skipped ? ` · ข้าม ${done.skipped} (ไม่ได้จับคู่ครูหรือข้อมูลไม่ครบ)` : ""}
        </p>
      )}
    </>
  );
}
