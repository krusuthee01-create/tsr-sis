"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, FloppyDisk, LinkSimple, PencilSimple, Plus, Trash, UploadSimple, UsersThree, X } from "@phosphor-icons/react";
import { Badge, Button, Field } from "@/components/ui";
import { LEARNING_AREAS, MODE_LABELS, ROUND_INFO, ROUNDS, SLOT_LABELS, type PaSettings } from "@/lib/pa";
import { deleteForm, saveCommittee, saveExternal, saveFormFile, saveFormLink, saveMembers, saveSettings, seedMembers, type CommitteeInput, type SettingsInput } from "../actions";
import { checkPaFile, PA_ACCEPT, uploadToDrive } from "../upload";

const Err = ({ msg }: { msg: string | null }) => (msg ? <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{msg}</p> : null);
const Ok = ({ msg }: { msg: string | null }) => (msg ? <p role="status" className="flex items-center gap-1 text-sm font-semibold text-green-700"><CheckCircle size={18} weight="fill" />{msg}</p> : null);

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function run<T extends { ok: boolean }>(fn: () => Promise<T>, done: (r: T) => string) {
    setBusy(true); setError(null); setMsg(null);
    try {
      const r = await fn();
      if (!r.ok) setError((r as unknown as { error: string }).error);
      else { setMsg(done(r)); router.refresh(); }
      return r.ok;
    } catch (e) {
      setError(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ กรุณาลองใหม่");
      return false;
    } finally { setBusy(false); }
  }
  return { busy, error, msg, run, setError };
}

// ---------------------------------------------------------------------
// กำหนดการ
// ---------------------------------------------------------------------
export function ScheduleForm({ year, settings }: { year: number; settings: PaSettings | null }) {
  const init: SettingsInput = {
    is_current: settings?.is_current ?? !settings, is_open: settings?.is_open ?? true,
    pa1_mode: settings?.pa1_mode ?? "open", pa1_start: settings?.pa1_start ?? "", pa1_end: settings?.pa1_end ?? "",
    pa2_mode: settings?.pa2_mode ?? "closed", pa2_start: settings?.pa2_start ?? "", pa2_end: settings?.pa2_end ?? "",
    pa3_mode: settings?.pa3_mode ?? "closed", pa3_start: settings?.pa3_start ?? "", pa3_end: settings?.pa3_end ?? "",
  };
  const [v, setV] = useState(init);
  const a = useAction();
  const set = (k: keyof SettingsInput, val: string | boolean) => setV((x) => ({ ...x, [k]: val }));

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); a.run(() => saveSettings(year, v), () => "บันทึกกำหนดการแล้ว"); }}>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <label className="flex min-h-12 items-center gap-3 rounded-xl border-[1.5px] border-slate-200 bg-white px-3">
          <input type="checkbox" className="size-5" checked={v.is_open} onChange={(e) => set("is_open", e.target.checked)} />
          <span><span className="block font-semibold">เปิดระบบรับงาน</span><span className="block text-xs text-muted">ปิดสวิตช์นี้ = ปิดรับทุกรอบทันที</span></span>
        </label>
        <label className="flex min-h-12 items-center gap-3 rounded-xl border-[1.5px] border-slate-200 bg-white px-3">
          <input type="checkbox" className="size-5" checked={v.is_current} onChange={(e) => set("is_current", e.target.checked)} />
          <span><span className="block font-semibold">ตั้งเป็นปีปัจจุบัน</span><span className="block text-xs text-muted">หน้า วPA เปิดปีนี้เป็นค่าเริ่มต้น</span></span>
        </label>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {ROUNDS.map((r) => {
          const k = r.toLowerCase() as "pa1" | "pa2" | "pa3";
          const mode = v[`${k}_mode`];
          return (
            <fieldset key={r} className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-slate-200 p-3">
              <legend className="px-1 font-bold">{r} · {ROUND_INFO[r].short}</legend>
              <div className="flex flex-col gap-1" role="radiogroup" aria-label={`การเปิดรับ ${r}`}>
                {(["open", "auto", "closed"] as const).map((m) => (
                  <label key={m} className={`flex min-h-11 items-center gap-2 rounded-lg px-2 ${mode === m ? "bg-indigo-50 font-semibold text-indigo-950" : ""}`}>
                    <input type="radio" name={`${k}_mode`} value={m} checked={mode === m} onChange={() => set(`${k}_mode`, m)} className="size-4" />
                    {MODE_LABELS[m]}
                  </label>
                ))}
              </div>
              {mode === "auto" && (
                <div className="grid grid-cols-2 gap-2">
                  <Field label="เริ่ม" htmlFor={`${k}-s`}><input id={`${k}-s`} type="date" required className="field-input w-full" value={v[`${k}_start`]} onChange={(e) => set(`${k}_start`, e.target.value)} /></Field>
                  <Field label="สิ้นสุด" htmlFor={`${k}-e`}><input id={`${k}-e`} type="date" required className="field-input w-full" value={v[`${k}_end`]} onChange={(e) => set(`${k}_end`, e.target.value)} /></Field>
                </div>
              )}
            </fieldset>
          );
        })}
      </div>
      <p className="text-xs text-muted">โหมด “เปิด–ปิดตามวันที่” เปิดรับตั้งแต่ 00:00 น. ของวันเริ่ม ถึง 23:59 น. ของวันสิ้นสุด (เวลาประเทศไทย)</p>
      <Err msg={a.error} /><Ok msg={a.msg} />
      <div><Button type="submit" disabled={a.busy}><FloppyDisk size={20} /> {a.busy ? "กำลังบันทึก…" : "บันทึกกำหนดการ"}</Button></div>
    </form>
  );
}

// ---------------------------------------------------------------------
// ผู้ต้องส่ง + คณะกรรมการ
// ---------------------------------------------------------------------
type StaffOpt = { id: string; name: string; position: string };
type ExtOpt = { id: number; name: string; position: string; organization: string; active: boolean };
type MemberRow = { staff_id: string; evaluate: boolean; learning_area: string; locked: boolean };
type Slots = Record<"1" | "2" | "3", string>; // "" | "s:<uuid>" | "e:<id>"

export function MembersEditor({ year, staff, initial }: { year: number; staff: StaffOpt[]; initial: MemberRow[] }) {
  const [list, setList] = useState(initial);
  const [pick, setPick] = useState("");
  const a = useAction();
  const byId = new Map(staff.map((s) => [s.id, s]));
  const dirty = JSON.stringify(list) !== JSON.stringify(initial);

  return (
    <div className="flex flex-col gap-3">
      {!initial.length && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-indigo-50 p-3">
          <UsersThree size={28} className="text-indigo-700" aria-hidden />
          <p className="min-w-0 flex-1 text-sm">เพิ่มครูทุกคนที่ต้องส่ง วPA ในคลิกเดียว (ไม่รวมครูผู้ช่วย ครูอัตราจ้าง และผู้อำนวยการ · รองผู้อำนวยการประเมินโดยเขตพื้นที่)</p>
          <Button disabled={a.busy} onClick={() => a.run(() => seedMembers(year), (r) => `เพิ่มแล้ว ${(r as unknown as { n: number }).n} คน`)}>
            <Plus size={18} /> เพิ่มครูทั้งหมด
          </Button>
        </div>
      )}
      {list.length > 0 && (
        <ul className="flex flex-col divide-y divide-slate-100">
          {list.map((m, i) => (
            <li key={m.staff_id} className="flex flex-wrap items-center gap-2 py-2">
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-semibold">{byId.get(m.staff_id)?.name ?? "(ไม่พบในทะเบียน)"}</p>
                <p className="text-xs text-muted">{byId.get(m.staff_id)?.position}</p>
              </div>
              <select aria-label="กลุ่มสาระ" className="field-input w-full sm:w-56" value={m.learning_area}
                onChange={(e) => setList((l) => l.map((x, j) => (j === i ? { ...x, learning_area: e.target.value } : x)))}>
                <option value="">— กลุ่มสาระ —</option>
                {LEARNING_AREAS.map((x) => <option key={x}>{x}</option>)}
              </select>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" className="size-5" checked={m.evaluate} onChange={(e) => setList((l) => l.map((x, j) => (j === i ? { ...x, evaluate: e.target.checked } : x)))} />
                ประเมินโดยโรงเรียน
              </label>
              <button type="button" aria-label={`นำ ${byId.get(m.staff_id)?.name ?? ""} ออก`} disabled={m.locked} title={m.locked ? "มีงานหรือคะแนนแล้ว นำออกไม่ได้" : undefined}
                onClick={() => setList((l) => l.filter((_, j) => j !== i))} className="flex size-11 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 disabled:opacity-30">
                <X size={20} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <Field label="เพิ่มรายชื่อ" htmlFor="pa-add">
          <select id="pa-add" className="field-input w-full min-w-64" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">— เลือกบุคลากร —</option>
            {staff.filter((s) => !list.some((x) => x.staff_id === s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}{s.position ? ` (${s.position})` : ""}</option>)}
          </select>
        </Field>
        <Button variant="secondary" disabled={!pick} onClick={() => { setList((l) => [...l, { staff_id: pick, evaluate: true, learning_area: "", locked: false }]); setPick(""); }}><Plus size={18} /> เพิ่ม</Button>
      </div>
      <Err msg={a.error} /><Ok msg={a.msg} />
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={a.busy || !dirty} onClick={() => a.run(() => saveMembers(year, list.map((x) => ({ staff_id: x.staff_id, evaluate: x.evaluate, learning_area: x.learning_area }))), () => `บันทึกแล้ว ${list.length} คน`)}>
          <FloppyDisk size={20} /> บันทึกรายชื่อ ({list.length})
        </Button>
        {dirty && <span className="text-sm font-semibold text-amber-800">มีการแก้ไขที่ยังไม่บันทึก</span>}
      </div>
    </div>
  );
}

const toSlot = (c?: { member_staff: string | null; member_external: number | null }) => (c?.member_staff ? `s:${c.member_staff}` : c?.member_external ? `e:${c.member_external}` : "");

export function CommitteeTable({ year, rows, staff, externals }: {
  year: number; staff: StaffOpt[]; externals: ExtOpt[];
  rows: { staff_id: string; name: string; position: string; committee: Record<number, { member_staff: string | null; member_external: number | null }>; scored: number[]; confirmed: boolean }[];
}) {
  const initial = Object.fromEntries(rows.map((r) => [r.staff_id, { "1": toSlot(r.committee[1]), "2": toSlot(r.committee[2]), "3": toSlot(r.committee[3]) } as Slots]));
  const [v, setV] = useState<Record<string, Slots>>(initial);
  const [saving, setSaving] = useState<string | null>(null);
  const [state, setState] = useState<Record<string, { ok?: string; error?: string }>>({});
  const router = useRouter();
  const [bulk, setBulk] = useState<Slots>({ "1": "", "2": "", "3": "" });
  const active = externals.filter((e) => e.active);

  async function save(id: string, slots: Slots) {
    setSaving(id); setState((s) => ({ ...s, [id]: {} }));
    const input = Object.fromEntries((["1", "2", "3"] as const).map((k) => {
      const x = slots[k];
      return [k, !x ? null : x.startsWith("s:") ? { staff: x.slice(2) } : { external: Number(x.slice(2)) }];
    })) as CommitteeInput;
    const r = await saveCommittee(year, id, input).catch(() => ({ ok: false as const, error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }));
    setSaving(null);
    setState((s) => ({ ...s, [id]: r.ok ? { ok: "บันทึกแล้ว" } : { error: r.error } }));
    if (r.ok) router.refresh();
    return r.ok;
  }

  async function applyAll() {
    const targets = rows.filter((r) => !r.confirmed && !r.scored.length);
    for (const r of targets) {
      const slots = { ...(v[r.staff_id] ?? initial[r.staff_id]) };
      (["1", "2", "3"] as const).forEach((k) => { if (bulk[k] && bulk[k] !== `s:${r.staff_id}`) slots[k] = bulk[k]; });
      setV((x) => ({ ...x, [r.staff_id]: slots }));
      await save(r.staff_id, slots);
    }
  }

  const Picker = ({ id, value, onChange, exclude, disabled, label }: { id: string; value: string; onChange: (v: string) => void; exclude?: string; disabled?: boolean; label: string }) => (
    <select id={id} aria-label={label} className="field-input w-full" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      <option value="">— ยังไม่แต่งตั้ง —</option>
      <optgroup label="บุคลากรในโรงเรียน">
        {staff.filter((s) => s.id !== exclude).map((s) => <option key={s.id} value={`s:${s.id}`}>{s.name}</option>)}
      </optgroup>
      {active.length > 0 && (
        <optgroup label="ผู้ทรงคุณวุฒิภายนอก">
          {active.map((e) => <option key={e.id} value={`e:${e.id}`}>{e.name}{e.organization ? ` (${e.organization})` : ""}</option>)}
        </optgroup>
      )}
    </select>
  );

  if (!rows.length) return <p className="text-sm text-muted">ยังไม่มีผู้ต้องส่งที่ประเมินโดยโรงเรียน — เพิ่มรายชื่อในส่วน “ผู้ต้องส่ง” ก่อน</p>;
  const done = rows.filter((r) => (["1", "2", "3"] as const).every((k) => initial[r.staff_id][k])).length;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm"><Badge tone={done === rows.length ? "green" : "amber"}>แต่งตั้งครบ {done}/{rows.length} คน</Badge></p>
      <details className="rounded-2xl bg-slate-50 p-3">
        <summary className="min-h-11 cursor-pointer py-2 font-semibold">ใช้กรรมการชุดเดียวกันกับทุกคน (เช่น ประธานคนเดียวกัน)</summary>
        <div className="mt-2 grid gap-2 md:grid-cols-3">
          {(["1", "2", "3"] as const).map((k) => (
            <Field key={k} label={SLOT_LABELS[Number(k)]} htmlFor={`bulk-${k}`}>
              <Picker id={`bulk-${k}`} label={SLOT_LABELS[Number(k)]} value={bulk[k]} onChange={(x) => setBulk((b) => ({ ...b, [k]: x }))} />
            </Field>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">ใช้เฉพาะช่องที่เลือก · ข้ามผู้ที่มีคะแนนหรือยืนยันผลแล้ว · ข้ามกรณีกรรมการเป็นบุคคลเดียวกับผู้รับการประเมิน</p>
        <Button className="mt-2" variant="secondary" disabled={Boolean(saving) || !Object.values(bulk).some(Boolean)} onClick={applyAll}>ใช้กับทุกคน</Button>
      </details>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          const slots = v[r.staff_id] ?? initial[r.staff_id];
          const changed = JSON.stringify(slots) !== JSON.stringify(initial[r.staff_id]);
          const st = state[r.staff_id] ?? {};
          return (
            <li key={r.staff_id} className="rounded-2xl border-[1.5px] border-slate-200 p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 font-semibold">{r.name} <span className="text-xs font-normal text-muted">{r.position}</span></p>
                {r.confirmed ? <Badge tone="green">ยืนยันผลแล้ว (แก้ไขไม่ได้)</Badge> : r.scored.length ? <Badge tone="blue">ประเมินแล้ว {r.scored.length}/3</Badge> : null}
              </div>
              <div className="grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto] md:items-end">
                {(["1", "2", "3"] as const).map((k) => (
                  <Field key={k} label={SLOT_LABELS[Number(k)]} htmlFor={`c-${r.staff_id}-${k}`}>
                    <Picker id={`c-${r.staff_id}-${k}`} label={`${SLOT_LABELS[Number(k)]} ของ ${r.name}`} value={slots[k]} exclude={r.staff_id}
                      disabled={r.confirmed || r.scored.includes(Number(k))} onChange={(x) => setV((all) => ({ ...all, [r.staff_id]: { ...(all[r.staff_id] ?? initial[r.staff_id]), [k]: x } }))} />
                  </Field>
                ))}
                <Button variant={changed ? "primary" : "secondary"} disabled={!changed || saving === r.staff_id || r.confirmed} onClick={() => save(r.staff_id, slots)}>
                  {saving === r.staff_id ? "กำลังบันทึก…" : "บันทึก"}
                </Button>
              </div>
              {st.error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{st.error}</p>}
              {st.ok && !changed && <p role="status" className="mt-2 text-sm font-semibold text-green-700">{st.ok}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ExternalsManager({ externals }: { externals: ExtOpt[] }) {
  const empty = { id: null as number | null, name: "", position: "", organization: "", active: true };
  const [d, setD] = useState<typeof empty | null>(null);
  const a = useAction();
  return (
    <div className="flex flex-col gap-3">
      {externals.length ? (
        <ul className="flex flex-col divide-y divide-slate-100">
          {externals.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{e.name} {!e.active && <Badge tone="gray">ไม่ใช้งาน</Badge>}</p>
                <p className="text-xs text-muted">{[e.position, e.organization].filter(Boolean).join(" · ") || "—"}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setD({ ...e })}><PencilSimple size={18} /> แก้ไข</Button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">ยังไม่มีผู้ทรงคุณวุฒิภายนอก</p>}
      {d ? (
        <form className="grid gap-2 rounded-2xl bg-slate-50 p-3 md:grid-cols-3" onSubmit={async (ev) => {
          ev.preventDefault();
          if (await a.run(() => saveExternal(d), () => "บันทึกแล้ว")) setD(null);
        }}>
          <Field label="ชื่อ–สกุล" htmlFor="ext-n" required><input id="ext-n" required maxLength={150} className="field-input w-full" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
          <Field label="ตำแหน่ง" htmlFor="ext-p"><input id="ext-p" maxLength={150} className="field-input w-full" value={d.position} onChange={(e) => setD({ ...d, position: e.target.value })} /></Field>
          <Field label="หน่วยงาน" htmlFor="ext-o"><input id="ext-o" maxLength={150} className="field-input w-full" value={d.organization} onChange={(e) => setD({ ...d, organization: e.target.value })} /></Field>
          <label className="flex min-h-11 items-center gap-2 text-sm md:col-span-3"><input type="checkbox" className="size-5" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} /> ใช้งาน (แสดงในรายชื่อกรรมการ)</label>
          <div className="flex gap-2 md:col-span-3">
            <Button type="submit" disabled={a.busy}>{a.busy ? "กำลังบันทึก…" : "บันทึก"}</Button>
            <Button type="button" variant="ghost" onClick={() => setD(null)}>ยกเลิก</Button>
          </div>
        </form>
      ) : <div><Button variant="secondary" onClick={() => setD(empty)}><Plus size={18} /> เพิ่มผู้ทรงคุณวุฒิ</Button></div>}
      <Err msg={a.error} /><Ok msg={a.msg} />
    </div>
  );
}

export function FormsManager({ forms }: { forms: { id: number; title: string; description: string | null; is_file: boolean; file_name: string | null; external_url: string | null }[] }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const a = useAction();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file && !url.trim()) return a.setError("แนบไฟล์หรือใส่ลิงก์อย่างน้อย 1 อย่าง");
    if (file) { const bad = checkPaFile(file); if (bad) return a.setError(bad); }
    const input = { title: title.trim(), description: desc.trim(), external_url: url.trim(), sort: forms.length + 1 };
    const ok = await a.run(async () => file ? saveFormFile(input, await uploadToDrive(file, { target: "form" })) : saveFormLink(input), () => "เพิ่มแบบฟอร์มแล้ว");
    if (ok) { setOpen(false); setTitle(""); setDesc(""); setUrl(""); setFile(null); }
  }

  return (
    <div className="flex flex-col gap-3">
      {forms.length ? (
        <ul className="flex flex-col divide-y divide-slate-100">
          {forms.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 py-2">
              {f.is_file ? <UploadSimple size={20} className="text-indigo-700" aria-hidden /> : <LinkSimple size={20} className="text-indigo-700" aria-hidden />}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{f.title}</p>
                <p className="truncate text-xs text-muted">{f.description || (f.is_file ? f.file_name : f.external_url)}</p>
              </div>
              <Button size="sm" variant="ghost" className="text-red-700" disabled={a.busy}
                onClick={() => { if (window.confirm(`ลบ “${f.title}”?`)) a.run(() => deleteForm(f.id), () => "ลบแล้ว"); }}>
                <Trash size={18} /> ลบ
              </Button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">ยังไม่มีแบบฟอร์ม — เพิ่มไฟล์แบบ PA1/PA2 หรือคู่มือให้ครูดาวน์โหลด</p>}
      {open ? (
        <form className="flex flex-col gap-2 rounded-2xl bg-slate-50 p-3" onSubmit={submit}>
          <Field label="ชื่อแบบฟอร์ม" htmlFor="f-t" required><input id="f-t" required maxLength={200} className="field-input w-full" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="คำอธิบาย" htmlFor="f-d"><input id="f-d" maxLength={300} className="field-input w-full" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
          <Field label="ไฟล์" htmlFor="f-f" hint="PDF Word Excel PowerPoint หรือรูปภาพ ไม่เกิน 30 MB"><input id="f-f" type="file" accept={PA_ACCEPT} className="field-input w-full" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
          <Field label="หรือ ลิงก์" htmlFor="f-u"><input id="f-u" type="url" inputMode="url" placeholder="https://" className="field-input w-full" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={a.busy}>{a.busy ? "กำลังบันทึก…" : "เพิ่มแบบฟอร์ม"}</Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>ยกเลิก</Button>
          </div>
        </form>
      ) : <div><Button variant="secondary" onClick={() => setOpen(true)}><Plus size={18} /> เพิ่มแบบฟอร์ม</Button></div>}
      <Err msg={a.error} /><Ok msg={a.msg} />
    </div>
  );
}
