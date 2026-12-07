"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Copy, PencilSimple, Plus, Trash, X } from "@phosphor-icons/react";
import { Badge, Button, Field } from "@/components/ui";
import { formQuestions, type FormItem } from "@/lib/supervision";
import { activateForm, deleteForm, saveForm, setSupervisors } from "../actions";

const input = "field-input w-full";
const Err = ({ msg }: { msg: string | null }) => (msg ? <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{msg}</p> : null);

/** รายชื่อผู้นิเทศของปีการศึกษา (เรียงตามลำดับในคำสั่ง) */
export function SupervisorsEditor({ year, years, staff, initial }: {
  year: number; years: number[]; staff: { id: string; name: string; position: string }[]; initial: { staff_id: string; duty: string }[];
}) {
  const router = useRouter();
  const [list, setList] = useState(initial);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nameOf = (id: string) => staff.find((s) => s.id === id);
  const move = (i: number, d: number) => setList((l) => { const n = [...l]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n; });

  async function save() {
    setBusy(true); setError(null); setMsg(null);
    const r = await setSupervisors(year, list);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setMsg(`บันทึกแล้ว ${r.n} คน`);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">ปีการศึกษา:</span>
        {years.map((y) => (
          <button key={y} type="button" onClick={() => router.push(`/supervision/settings?y=${y}`)}
            className={`min-h-10 rounded-full px-3 font-semibold ${y === year ? "bg-navy-700 text-white" : "border-[1.5px] border-slate-300 bg-white"}`}>{y}</button>
        ))}
      </div>
      {list.length ? (
        <ol className="flex flex-col gap-2">
          {list.map((s, i) => (
            <li key={s.staff_id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2">
              <span className="w-6 text-center text-sm font-bold text-muted">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{nameOf(s.staff_id)?.name ?? "(ไม่พบในทะเบียน)"}</p>
                <p className="text-xs text-muted">{nameOf(s.staff_id)?.position}</p>
              </div>
              <input aria-label="หน้าที่" className="field-input w-36" placeholder="หน้าที่ เช่น ประธาน" value={s.duty}
                onChange={(e) => setList((l) => l.map((x, j) => (j === i ? { ...x, duty: e.target.value } : x)))} maxLength={100} />
              <button type="button" aria-label="เลื่อนขึ้น" disabled={i === 0} onClick={() => move(i, -1)} className="rounded-lg p-2 hover:bg-white disabled:opacity-30"><ArrowUp size={18} /></button>
              <button type="button" aria-label="เลื่อนลง" disabled={i === list.length - 1} onClick={() => move(i, 1)} className="rounded-lg p-2 hover:bg-white disabled:opacity-30"><ArrowDown size={18} /></button>
              <button type="button" aria-label="นำออก" onClick={() => setList((l) => l.filter((_, j) => j !== i))} className="rounded-lg p-2 text-red-700 hover:bg-red-50"><X size={18} /></button>
            </li>
          ))}
        </ol>
      ) : <p className="text-sm text-muted">ยังไม่มีรายชื่อผู้นิเทศของปีนี้ — เพิ่มตามคำสั่งแต่งตั้งคณะกรรมการนิเทศภายใน</p>}
      <div className="flex flex-wrap items-end gap-2">
        <Field label="เพิ่มผู้นิเทศ" htmlFor="sup-add">
          <select id="sup-add" className="field-input min-w-64" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">— เลือกบุคลากร —</option>
            {staff.filter((s) => !list.some((x) => x.staff_id === s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}{s.position ? ` (${s.position})` : ""}</option>)}
          </select>
        </Field>
        <Button variant="secondary" disabled={!pick} onClick={() => { setList((l) => [...l, { staff_id: pick, duty: "" }]); setPick(""); }}><Plus size={18} /> เพิ่ม</Button>
      </div>
      <Err msg={error} />
      {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
      <div><Button disabled={busy} onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึกรายชื่อผู้นิเทศ"}</Button></div>
    </div>
  );
}

type FormRow = { id: number; name: string; items: FormItem[]; excellent: number; very_good: number; good: number; active: boolean; used: boolean };
type Draft = { id: number | null; name: string; items: FormItem[]; excellent: number; very_good: number; good: number; locked: boolean };

/** แบบประเมิน: เปิดใช้ / แก้ไข / ทำสำเนา / ลบ */
export function FormsManager({ forms }: { forms: FormRow[] }) {
  const router = useRouter();
  const [edit, setEdit] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(fn: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setBusy(true); setError(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.refresh();
  }

  if (edit) return <FormEditor draft={edit} onDone={() => { setEdit(null); router.refresh(); }} />;
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {forms.map((f) => (
          <li key={f.id} className={`flex flex-wrap items-center gap-2 rounded-xl border p-3 ${f.active ? "border-green-300 bg-green-50" : "border-slate-200"}`}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{f.name} {f.active && <Badge tone="green">เปิดใช้อยู่</Badge>} {f.used && <Badge>ใช้ประเมินแล้ว</Badge>}</p>
              <p className="text-xs text-muted">{f.items.length} ด้าน {formQuestions(f.items).length} ข้อ · ดีเยี่ยม ≥ {f.excellent}% · ดีมาก ≥ {f.very_good}% · ดี ≥ {f.good}%</p>
            </div>
            {!f.active && <Button size="sm" variant="success" disabled={busy} onClick={() => act(() => activateForm(f.id))}>เปิดใช้</Button>}
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setEdit({ ...f, locked: f.used })}><PencilSimple size={16} /> {f.used ? "ดู / เกณฑ์" : "แก้ไข"}</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEdit({ ...f, id: null, name: `${f.name} (สำเนา)`, locked: false })}><Copy size={16} /> ทำสำเนา</Button>
            {!f.active && !f.used && (
              <Button size="sm" variant="ghost" className="text-red-700" disabled={busy} onClick={() => window.confirm(`ลบแบบประเมิน "${f.name}"?`) && act(() => deleteForm(f.id))}><Trash size={16} /></Button>
            )}
          </li>
        ))}
      </ul>
      <Err msg={error} />
      <div>
        <Button variant="secondary" onClick={() => setEdit({ id: null, name: "", items: [{ topic: "", subs: [""] }], excellent: 90, very_good: 80, good: 70, locked: false })}>
          <Plus size={18} /> สร้างแบบประเมินใหม่
        </Button>
      </div>
      <p className="text-xs text-muted">ผลประเมินเก็บข้อคำถามที่ใช้ไว้ทุกครั้ง เปลี่ยนแบบประเมินภายหลังไม่กระทบผลเก่า · แบบที่ใช้ประเมินแล้วแก้ได้เฉพาะชื่อและเกณฑ์ ถ้าจะแก้ข้อคำถามให้ทำสำเนา</p>
    </div>
  );
}

function FormEditor({ draft, onDone }: { draft: Draft; onDone: () => void }) {
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setItem = (i: number, p: Partial<FormItem>) => setD((x) => ({ ...x, items: x.items.map((it, j) => (j === i ? { ...it, ...p } : it)) }));

  async function save() {
    if (!d.name.trim()) return setError("กรุณาตั้งชื่อแบบประเมิน");
    const items = d.items.map((it) => ({ topic: it.topic.trim(), subs: it.subs.map((s) => s.trim()).filter(Boolean) })).filter((it) => it.topic && it.subs.length);
    if (!items.length) return setError("กรุณาเพิ่มหัวข้อและข้อย่อยอย่างน้อย 1 ข้อ");
    if (!(d.excellent > d.very_good && d.very_good > d.good && d.good > 0 && d.excellent <= 100)) return setError("เกณฑ์ระดับไม่ถูกต้อง (ดีเยี่ยม > ดีมาก > ดี)");
    setBusy(true); setError(null);
    const r = await saveForm(d.id, { name: d.name, items, excellent: d.excellent, very_good: d.very_good, good: d.good });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onDone();
  }

  return (
    <div className="flex flex-col gap-4">
      <Field label="ชื่อแบบประเมิน" htmlFor="fm-name" required>
        <input id="fm-name" className={input} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} maxLength={200} />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        {([["excellent", "ดีเยี่ยม ≥ %"], ["very_good", "ดีมาก ≥ %"], ["good", "ดี ≥ %"]] as const).map(([k, l]) => (
          <Field key={k} label={l} htmlFor={`fm-${k}`}>
            <input id={`fm-${k}`} type="number" min={1} max={100} className={input} value={d[k]} onChange={(e) => setD({ ...d, [k]: Number(e.target.value) })} />
          </Field>
        ))}
      </div>
      {d.locked && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">แบบนี้ใช้ประเมินแล้ว แก้ได้เฉพาะชื่อและเกณฑ์ — ถ้าจะแก้ข้อคำถาม ให้กลับไปกด &quot;ทำสำเนา&quot;</p>}
      <ol className="flex flex-col gap-3">
        {d.items.map((it, i) => (
          <li key={i} className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3">
            <div className="flex items-center gap-2">
              <span className="font-bold">{i + 1}.</span>
              <input aria-label={`หัวข้อที่ ${i + 1}`} className={input} placeholder="หัวข้อ/ด้าน เช่น บุคลิกภาพ" value={it.topic} disabled={d.locked}
                onChange={(e) => setItem(i, { topic: e.target.value })} maxLength={200} />
              {!d.locked && <button type="button" aria-label="ลบหัวข้อ" onClick={() => setD({ ...d, items: d.items.filter((_, j) => j !== i) })} className="rounded-lg p-2 text-red-700 hover:bg-red-50"><Trash size={18} /></button>}
            </div>
            <ol className="ml-6 flex flex-col gap-1.5">
              {it.subs.map((s, j) => (
                <li key={j} className="flex items-center gap-2">
                  <span className="w-8 text-xs text-muted">{i + 1}.{j + 1}</span>
                  <input aria-label={`ข้อ ${i + 1}.${j + 1}`} className={input} value={s} disabled={d.locked} maxLength={500}
                    onChange={(e) => setItem(i, { subs: it.subs.map((x, k) => (k === j ? e.target.value : x)) })} />
                  {!d.locked && <button type="button" aria-label="ลบข้อ" onClick={() => setItem(i, { subs: it.subs.filter((_, k) => k !== j) })} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={16} /></button>}
                </li>
              ))}
            </ol>
            {!d.locked && <button type="button" onClick={() => setItem(i, { subs: [...it.subs, ""] })} className="ml-6 w-fit text-sm font-semibold text-navy-700">+ เพิ่มข้อย่อย</button>}
          </li>
        ))}
      </ol>
      {!d.locked && <div><Button variant="secondary" size="sm" onClick={() => setD({ ...d, items: [...d.items, { topic: "", subs: [""] }] })}><Plus size={16} /> เพิ่มหัวข้อ</Button></div>}
      <Err msg={error} />
      <div className="flex gap-2">
        <Button disabled={busy} onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึกแบบประเมิน"}</Button>
        <Button variant="secondary" disabled={busy} onClick={onDone}>ยกเลิก</Button>
      </div>
    </div>
  );
}
