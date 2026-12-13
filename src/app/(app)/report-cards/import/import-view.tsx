"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileArrowUp, ShieldCheck, UploadSimple } from "@phosphor-icons/react";
import { Badge, Button, Card, SectionTitle } from "@/components/ui";
import { useToast } from "@/components/toast";
import { readWorkbook } from "@/lib/excel";
import { buildAll, chunkRows, readLegacy, termLabel, type ImportRow } from "@/lib/report-card";
import { gradeSort } from "@/lib/domain";
import { importReports } from "../actions";


/** แถวแบบ header:1 → อ็อบเจกต์ตามหัวคอลัมน์ */
function toObjects(rows: unknown[][] | null): Record<string, unknown>[] | undefined {
  if (!rows?.length) return undefined;
  const head = rows[0].map((h) => String(h ?? "").trim());
  return rows.slice(1).filter((r) => r.some((c) => c !== null && c !== "")).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

export function ReportImportView() {
  const router = useRouter();
  const toast = useToast();
  const [legacy, setLegacy] = useState<ReturnType<typeof readLegacy> | null>(null);
  const [period, setPeriod] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ saved: number; unmatched: string[] } | null>(null);
  const [pending, start] = useTransition();

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setResult(null);
    try {
      // อ่านเฉพาะ 3 ชีตที่ต้องใช้ (ไม่เปิดชีต Users / Sessions / Logs)
      const get = await readWorkbook(f, ["Students", "Subjects", "Scores"]);
      const L = readLegacy({ Students: toObjects(get("Students")), Subjects: toObjects(get("Subjects")), Scores: toObjects(get("Scores")) });
      if (!L.periods.length) { toast("ไม่พบคะแนนภาคเรียนที่ 1 หรือ 2 ในไฟล์", "error"); return; }
      setLegacy(L);
      setPeriod(`${L.periods[0].year}-${L.periods[0].term}`);
    } catch (e) {
      toast(e instanceof Error && /[฀-๿]/.test(e.message) ? e.message : "อ่านไฟล์ไม่ได้ กรุณาเลือกไฟล์ Excel (.xlsx)", "error");
    }
  };

  const [year, term] = period.split("-").map(Number);
  const rows: ImportRow[] = useMemo(() => (legacy && year ? buildAll(legacy, year, term) : []), [legacy, year, term]);
  const byGrade = useMemo(() => {
    const m = new Map<string, { n: number; flagged: number; incomplete: number }>();
    for (const r of rows) {
      const s = m.get(r.grade_level) ?? { n: 0, flagged: 0, incomplete: 0 };
      s.n++; if (r.data.flags.length) s.flagged++; if (!r.data.summary.complete) s.incomplete++;
      m.set(r.grade_level, s);
    }
    return [...m.entries()].sort((a, b) => gradeSort(a[0]) - gradeSort(b[0]));
  }, [rows]);

  const run = () => start(async () => {
    const unmatched: string[] = [];
    let saved = 0, done = 0;
    setProgress({ done: 0, total: rows.length });
    for (const chunk of chunkRows(rows)) {
      let r: Awaited<ReturnType<typeof importReports>>;
      try {
        r = await importReports(year, term, chunk);
      } catch {
        r = { ok: false, error: "ส่งข้อมูลไม่สำเร็จ กรุณาตรวจการเชื่อมต่อแล้วกดนำเข้าอีกครั้ง (นำเข้าซ้ำได้ ข้อมูลไม่ซ้อน)" };
      }
      if (!r.ok) { toast(saved ? `${r.error} — นำเข้าไปแล้ว ${saved} คน` : r.error, "error"); setProgress(null); router.refresh(); return; }
      saved += r.saved; unmatched.push(...r.unmatched);
      done += chunk.length;
      setProgress({ done, total: rows.length });
    }
    setProgress(null);
    setResult({ saved, unmatched });
    toast(`นำเข้าแล้ว ${saved} คน`);
    router.refresh();
  });

  return (
    <>
      <Card>
        <p className="mb-3 flex items-start gap-2 rounded-xl bg-[#FBF2F5] px-3 py-2 text-sm text-[#7A2448]">
          <ShieldCheck size={22} weight="duotone" className="mt-0.5 shrink-0" />
          ระบบอ่านไฟล์ในเครื่องของท่าน อ่านเฉพาะชีต Students, Subjects, Scores แล้วส่งขึ้นเฉพาะเลขประจำตัวนักเรียนและผลการเรียนที่คำนวณแล้ว — ไม่เปิดชีตบัญชีผู้ใช้และรหัสผ่าน
        </p>
        <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center hover:bg-slate-100">
          <FileArrowUp size={36} weight="duotone" className="text-[#7A2448]" />
          <span className="font-semibold">เลือกไฟล์ Excel ของระบบแจ้งผลการเรียนเดิม</span>
          <span className="text-sm text-muted">Google Sheets: ไฟล์ › ดาวน์โหลด › Microsoft Excel (.xlsx)</span>
          <input type="file" accept=".xlsx,.xls" aria-label="ไฟล์ Excel ระบบเดิม" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
      </Card>

      {legacy && (
        <Card>
          <SectionTitle>ตรวจก่อนนำเข้า</SectionTitle>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <label htmlFor="period" className="text-sm font-semibold">ภาคเรียน</label>
            <select id="period" value={period} onChange={(e) => { setPeriod(e.target.value); setResult(null); }}
              className="min-h-11 rounded-xl border-[1.5px] border-slate-300 bg-white px-3">
              {legacy.periods.map((p) => <option key={`${p.year}-${p.term}`} value={`${p.year}-${p.term}`}>{termLabel(p.year, p.term)}</option>)}
            </select>
            <span className="text-sm text-muted">นักเรียนที่มีผล {rows.length} คน</span>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table w-full min-w-[28rem] text-sm">
              <thead><tr className="text-left text-muted">
                <th className="py-2 pr-2 font-semibold">ระดับชั้น</th>
                <th className="py-2 pr-2 text-right font-semibold">นักเรียน</th>
                <th className="py-2 pr-2 text-right font-semibold">มีรายการต้องติดตาม</th>
                <th className="py-2 text-right font-semibold">ผลยังไม่ครบ</th>
              </tr></thead>
              <tbody>
                {byGrade.map(([g, s]) => (
                  <tr key={g} className="border-t border-slate-100">
                    <td className="py-2 pr-2 font-semibold">{g}</td>
                    <td className="py-2 pr-2 text-right">{s.n}</td>
                    <td className="py-2 pr-2 text-right">{s.flagged || "-"}</td>
                    <td className="py-2 text-right">{s.incomplete ? <Badge tone="amber">{s.incomplete}</Badge> : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-muted">นำเข้าซ้ำได้ ระบบจะแทนที่ผลเดิมของภาคนี้ และคงความเห็นครูไว้ · นำเข้าแล้วยังเป็นร่าง ผู้ปกครองเห็นเมื่อกด “ประกาศผล”</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button onClick={run} disabled={pending || !rows.length} style={{ background: pending ? undefined : "#7A2448" }}>
              <UploadSimple size={20} /> {pending && progress ? `กำลังนำเข้า ${progress.done}/${progress.total}` : `นำเข้า ${rows.length} คน`}
            </Button>
          </div>
          {result && (
            <div className="mt-4 rounded-xl border border-slate-200 px-4 py-3" role="status">
              <p className="font-semibold">นำเข้าแล้ว {result.saved} คน</p>
              {result.unmatched.length > 0 && (
                <p className="mt-1 text-sm text-amber-900">
                  ไม่พบในทะเบียนนักเรียนปีนี้ {result.unmatched.length} คน (เลขประจำตัว {result.unmatched.slice(0, 20).join(", ")}{result.unmatched.length > 20 ? " …" : ""}) — ตรวจเลขประจำตัวในทะเบียนนักเรียน แล้วนำเข้าอีกครั้ง
                </p>
              )}
              <Button variant="secondary" className="mt-3" onClick={() => router.push(`/report-cards?y=${year}&t=${term}`)}>ไปหน้าประกาศผล</Button>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
