"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle, FileXls } from "@phosphor-icons/react";
import { Button, Card, SectionTitle, Stat } from "@/components/ui";
import { readWorkbook } from "@/lib/excel";
import { matchStaff } from "@/lib/training";
import { PA_SHEETS, paRows, parsePa, type PaImportPayload, type PaParseResult } from "@/lib/pa-import";
import { importLegacy } from "../actions";

type Staff = { id: string; name: string };
type Done = { submissions: number; evaluations: number; members: number };

/**
 * เลือกไฟล์ Excel ของระบบ วPA เดิม → ตรวจสรุป → จับคู่ชื่อ → นำเข้า (ซ้ำได้ ไม่เพิ่มซ้ำ)
 * อ่านเฉพาะชีต Submissions, Evaluations, Settings และชื่อ/ตำแหน่งในชีต Teachers — ไม่อ่านรหัสผ่าน
 */
export function PaImportView({ staff, year }: { staff: Staff[]; year: number }) {
  const [res, setRes] = useState<PaParseResult | null>(null);
  const [file, setFile] = useState("");
  const [manual, setManual] = useState<Record<string, string>>({});
  const [withSettings, setWithSettings] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  async function pick(f: File | undefined) {
    if (!f) return;
    setError(null); setDone(null); setRes(null); setManual({});
    setBusy("กำลังอ่านไฟล์…");
    try {
      const sheet = await readWorkbook(f, [...PA_SHEETS]);
      if (!sheet("Submissions")) throw new Error(`${f.name}: ไม่พบชีต Submissions — เลือกไฟล์ของระบบ วPA เดิม`);
      const r = parsePa((n) => paRows(sheet(n)));
      if (!r.submissions.length) throw new Error(`${f.name}: ไม่พบรายการส่งงานที่นำเข้าได้`);
      setRes(r); setFile(f.name);
    } catch (e) {
      setError((e as Error).message || "อ่านไฟล์ไม่สำเร็จ");
    } finally { setBusy(null); }
  }

  // ชื่อในไฟล์ (ครู + กรรมการ) → บุคลากร
  const names = useMemo(() => {
    const m = new Map<string, { name: string; n: number; role: Set<string>; id: string | null; guess: boolean }>();
    const add = (name: string, role: string) => {
      if (!name) return;
      const e = m.get(name) ?? { name, n: 0, role: new Set<string>(), ...matchStaff(name, staff) };
      e.n++; e.role.add(role); m.set(name, e);
    };
    for (const s of res?.submissions ?? []) add(s.owner, "ผู้ส่ง");
    for (const e of res?.evaluations ?? []) for (const x of e.members) add(x.name, "กรรมการ");
    return [...m.values()];
  }, [res, staff]);
  const idOf = (name: string) => (name in manual ? manual[name] || null : names.find((n) => n.name === name)?.id ?? null);
  const review = names.filter((n) => !n.id || n.guess).sort((a, b) => a.name.localeCompare(b.name, "th"));
  const subs = res?.submissions ?? [];
  const evals = res?.evaluations ?? [];
  const years = [...new Set(subs.map((s) => s.year))].sort();

  function payload(): PaImportPayload {
    const submissions = subs.filter((s) => idOf(s.owner)).map(({ owner, ...rest }) => ({ ...rest, staff_id: idOf(owner)! }));
    // ผู้ต้องส่งรายปี = ผู้ที่เคยส่งงานในปีนั้น (กลุ่มสาระจากงานล่าสุด)
    const mem = new Map<string, { year: number; staff_id: string; learning_area: string | null }>();
    for (const s of [...submissions].sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""))) {
      mem.set(`${s.year}:${s.staff_id}`, { year: s.year, staff_id: s.staff_id, learning_area: s.learning_area ?? mem.get(`${s.year}:${s.staff_id}`)?.learning_area ?? null });
    }
    const evaluations = evals.filter((e) => idOf(e.owner)).map((e) => ({
      year: e.year, staff_id: idOf(e.owner)!, at: e.at,
      members: e.members.map((x) => ({ slot: x.slot, staff_id: idOf(x.name), name: x.name, total: x.total })),
    }));
    return { settings: withSettings ? res?.settings ?? null : null, members: [...mem.values()], submissions, evaluations };
  }

  async function run() {
    setError(null);
    const p = payload();
    const total: Done = { submissions: 0, evaluations: 0, members: 0 };
    const size = 200;
    const chunks = Math.max(1, Math.ceil(p.submissions.length / size));
    for (let i = 0; i < chunks; i++) {
      setBusy(`กำลังนำเข้า ${i + 1}/${chunks}…`);
      const part: PaImportPayload = {
        settings: i === 0 ? p.settings : null,
        members: i === 0 ? p.members : [],
        submissions: p.submissions.slice(i * size, (i + 1) * size),
        evaluations: i === chunks - 1 ? p.evaluations : [],
      };
      const r = await importLegacy(part).catch(() => ({ ok: false as const, error: "นำเข้าไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่" }));
      if (!r.ok) { setBusy(null); return setError(`${r.error} (กดนำเข้าซ้ำได้ ไม่เพิ่มซ้ำ)`); }
      total.submissions += r.submissions; total.evaluations += r.evaluations; total.members += r.members;
    }
    setBusy(null);
    setDone(total);
  }

  const readySubs = subs.filter((s) => idOf(s.owner)).length;
  const readyEvals = evals.filter((e) => idOf(e.owner)).length;

  return (
    <>
      <Card className="flex flex-col gap-2 text-[0.9375rem]">
        <SectionTitle>วิธีเตรียมไฟล์</SectionTitle>
        <ol className="list-decimal pl-5">
          <li>เปิด Google Sheet ของระบบส่งงานและประเมิน วPA เดิม</li>
          <li>เมนู ไฟล์ › ดาวน์โหลด › Microsoft Excel (.xlsx)</li>
          <li>เลือกไฟล์ด้านล่าง — ระบบอ่านเฉพาะชีต Submissions, Evaluations, Settings และชื่อ/ตำแหน่งในชีต Teachers <b>ไม่อ่านรหัสผ่าน</b></li>
        </ol>
        <p className="text-sm text-muted">ไฟล์งานยังอยู่ใน Google Drive เดิม (เก็บเป็นลิงก์) · ระบบเดิมเก็บเฉพาะคะแนนรวมของกรรมการ จึงนำเข้าเป็นคะแนนรวม (ไม่มีรายข้อ) · กรรมการที่ไม่ใช่บุคลากรในทะเบียนนำเข้าเป็นผู้ทรงคุณวุฒิภายนอก · นำเข้าซ้ำได้ ไม่เพิ่มซ้ำ และไม่ทับคะแนนที่ประเมินในระบบใหม่แล้ว</p>
      </Card>

      <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50 p-4 text-center hover:bg-indigo-100">
        <FileXls size={32} className="text-indigo-700" />
        <span className="font-semibold text-indigo-900">{busy && !res ? busy : res ? `${file} — เลือกไฟล์ใหม่` : "เลือกไฟล์ Excel ของระบบ วPA เดิม"}</span>
        <input id="pa-import-file" type="file" accept=".xlsx,.xls" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {res && !done && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="รายการส่งงาน" value={subs.length} tone="blue" sub={`ปีงบประมาณ ${years.join(", ")}`} />
            <Stat label="ผลการประเมิน" value={evals.length} tone="green" sub="กรรมการ 3 ท่าน (คะแนนรวม)" />
            <Stat label="ผู้ส่งงาน" value={new Set(subs.map((s) => s.owner)).size} sub="คน" />
            <Stat label="ไม่นำเข้า" value={res.skipped.badSubmissions + res.skipped.unlinkedEvaluations + res.skipped.incompleteEvaluations}
              sub={`ข้อมูลไม่ครบ ${res.skipped.badSubmissions} · ผลที่ไม่พบงาน ${res.skipped.unlinkedEvaluations} · กรรมการไม่ครบ ${res.skipped.incompleteEvaluations}`} />
          </div>

          <Card className="flex flex-col gap-3">
            <SectionTitle>1. จับคู่ชื่อ ({names.length} คน)</SectionTitle>
            {review.length ? (
              <>
                <p className="text-sm">ชื่อที่ไม่ตรงกับทะเบียนบุคลากร — เลือกให้ถูกต้อง (ผู้ส่งที่ “ข้าม” ไม่นำเข้ารายการของคนนั้น · กรรมการที่ “ข้าม” นำเข้าเป็นผู้ทรงคุณวุฒิภายนอก)</p>
                <ul className="flex flex-col divide-y divide-slate-100">
                  {review.map((n) => (
                    <li key={n.name} className="grid gap-1 py-2 md:grid-cols-[1fr_18rem] md:items-center">
                      <span className="min-w-0">
                        <span className="font-semibold">{n.name}</span>
                        <span className="ml-2 text-xs text-muted">{[...n.role].join(" / ")} · {n.n} รายการ{n.guess ? " · ระบบเดาจากชื่อที่คล้าย" : ""}{res.positions[n.name] ? ` · ${res.positions[n.name]}` : ""}</span>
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

          <Card className="flex flex-col gap-3">
            <SectionTitle>2. นำเข้า</SectionTitle>
            {res.settings && (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" className="size-5" checked={withSettings} onChange={(e) => setWithSettings(e.target.checked)} />
                นำเข้ากำหนดการของปีงบประมาณ {res.settings.year} จากระบบเดิมด้วย (ทับค่าที่ตั้งไว้)
              </label>
            )}
            <p>พร้อมนำเข้า: งาน <b>{readySubs}</b>/{subs.length} รายการ · ผลการประเมิน <b>{readyEvals}</b>/{evals.length} คน</p>
            <div><Button size="lg" disabled={Boolean(busy) || !readySubs} onClick={run}>{busy ?? "นำเข้าข้อมูล"}</Button></div>
          </Card>
        </>
      )}

      {done && (
        <Card className="flex flex-col gap-2 bg-green-50">
          <p className="flex items-center gap-2 text-lg font-bold text-green-900"><CheckCircle size={28} weight="fill" /> นำเข้าเรียบร้อย</p>
          <p>รายการส่งงาน {done.submissions} · ผู้ต้องส่งรายปี {done.members} · ผลการประเมิน {done.evaluations}</p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/pa?y=${year}&t=overview`} className="font-semibold text-navy-700 underline">ไปหน้าภาพรวม</Link>
            <Link href={`/pa/settings?y=${year}`} className="font-semibold text-navy-700 underline">ตรวจคณะกรรมการ</Link>
          </div>
        </Card>
      )}
    </>
  );
}
