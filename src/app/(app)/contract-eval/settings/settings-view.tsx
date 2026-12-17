"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, FloppyDisk, LockSimple, Plus, Trash, UsersThree } from "@phosphor-icons/react";
import { Badge, Button, Field } from "@/components/ui";
import { DEFAULT_FORM, formErrors, ROUND_STATUS, type CtForm } from "@/lib/contract-eval";
import { saveCommittee, saveRound, saveRoundForm, saveTemplate, seedMembers, setMembers, setRoundStatus, type RoundInput } from "../actions";
import { FormEditor } from "../form-editor";
import type { Round, StaffOpt } from "../data";

const Err = ({ msg }: { msg: string | null }) => (msg ? <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{msg}</p> : null);
const Ok = ({ msg }: { msg: string | null }) => (msg ? <p role="status" className="flex items-center gap-1 text-sm font-semibold text-green-700"><CheckCircle size={18} weight="fill" />{msg}</p> : null);

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function run<T extends { ok: boolean }>(fn: () => Promise<T>, done: (r: T) => string, after?: (r: T) => void) {
    setBusy(true); setError(null); setMsg(null);
    try {
      const r = await fn();
      if (!r.ok) setError((r as unknown as { error: string }).error);
      else { setMsg(done(r)); after?.(r); router.refresh(); }
      return r.ok;
    } catch (e) {
      setError(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ กรุณาลองใหม่");
      return false;
    } finally { setBusy(false); }
  }
  return { busy, error, msg, run };
}

// ---------------------------------------------------------------------
// รอบการประเมิน
// ---------------------------------------------------------------------
export function RoundForm({ round, defaultYear }: { round: Round | null; defaultYear: number }) {
  const router = useRouter();
  const [v, setV] = useState<RoundInput>({
    id: round?.id ?? null, year: round?.year ?? defaultYear, title: round?.title ?? `ประเมินการปฏิบัติงานครูอัตราจ้าง ปี ${round?.year ?? defaultYear}`,
    start_date: round?.start_date ?? "", end_date: round?.end_date ?? "", self_due: round?.self_due ?? "",
  });
  const a = useAction();
  const set = (k: keyof RoundInput, val: string | number) => setV((x) => ({ ...x, [k]: val }));
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => {
      e.preventDefault();
      a.run(() => saveRound(v), () => (round ? "บันทึกรอบแล้ว" : "สร้างรอบแล้ว"), () => { if (!round) router.push(`/contract-eval/settings?y=${v.year}&t=members`); });
    }}>
      <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
        <Field label="ปี (พ.ศ.)" htmlFor="ct-year" required>
          <input id="ct-year" type="number" min={2500} max={2700} required className="field-input w-full" value={v.year} onChange={(e) => set("year", Number(e.target.value))} />
        </Field>
        <Field label="ชื่อรอบ" htmlFor="ct-title" required>
          <input id="ct-title" required maxLength={200} className="field-input w-full" value={v.title} onChange={(e) => set("title", e.target.value)} />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="เริ่มประเมิน" htmlFor="ct-start" required><input id="ct-start" type="date" required className="field-input w-full" value={v.start_date} onChange={(e) => set("start_date", e.target.value)} /></Field>
        <Field label="สิ้นสุด" htmlFor="ct-end" required><input id="ct-end" type="date" required className="field-input w-full" value={v.end_date} onChange={(e) => set("end_date", e.target.value)} /></Field>
        <Field label="ครูส่งประเมินตนเองภายใน" htmlFor="ct-due" hint="ไม่บังคับ"><input id="ct-due" type="date" className="field-input w-full" value={v.self_due ?? ""} onChange={(e) => set("self_due", e.target.value)} /></Field>
      </div>
      <Err msg={a.error} /><Ok msg={a.msg} />
      <div><Button type="submit" disabled={a.busy}><FloppyDisk size={20} /> {a.busy ? "กำลังบันทึก…" : round ? "บันทึกรอบ" : "สร้างรอบ"}</Button></div>
    </form>
  );
}

const STATUS_HINT: Record<Round["status"], string> = {
  draft: "ครูยังไม่เห็นรอบนี้ · ตั้งรายชื่อ กรรมการ และแบบประเมินให้เรียบร้อยก่อนเปิด",
  open: "ครูประเมินตนเองและแนบหลักฐานได้ กรรมการให้คะแนนได้",
  closed: "ครูแก้ไม่ได้แล้ว กรรมการยังให้คะแนนและผู้บริหารยังประกาศผลได้",
};

export function StatusSwitch({ round }: { round: Round }) {
  const a = useAction();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="สถานะรอบ">
        {(Object.keys(ROUND_STATUS) as Round["status"][]).map((s) => (
          <Button key={s} variant={round.status === s ? "primary" : "secondary"} aria-pressed={round.status === s} disabled={a.busy || round.status === s}
            onClick={() => {
              if (s === "open" && !confirm("เปิดรอบและแจ้งเตือนครูในรายชื่อทุกคน?")) return;
              a.run(() => setRoundStatus(round.id, s), () => `เปลี่ยนเป็น “${ROUND_STATUS[s]}” แล้ว`);
            }}>
            {ROUND_STATUS[s]}
          </Button>
        ))}
      </div>
      <p className="text-sm text-muted">{STATUS_HINT[round.status]}</p>
      <Err msg={a.error} /><Ok msg={a.msg} />
    </div>
  );
}

// ---------------------------------------------------------------------
// รายชื่อผู้รับการประเมิน
// ---------------------------------------------------------------------
export function MembersEditor({ roundId, staff, initial, locked }: { roundId: string; staff: StaffOpt[]; initial: string[]; locked: string[] }) {
  const [list, setList] = useState(initial);
  const [pick, setPick] = useState("");
  const a = useAction();
  const byId = new Map(staff.map((s) => [s.id, s]));
  const dirty = JSON.stringify([...list].sort()) !== JSON.stringify([...initial].sort());
  const options = staff.filter((s) => !list.includes(s.id));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-teal-50 p-3">
        <UsersThree size={28} className="text-teal-700" aria-hidden />
        <p className="min-w-0 flex-1 text-sm">เติมครูที่มีตำแหน่ง “ครูอัตราจ้าง” และ “ครูพี่เลี้ยงเด็กพิการ” ทุกคนในคลิกเดียว (ไม่รวมพนักงานราชการ)</p>
        <Button disabled={a.busy || dirty} onClick={() => a.run(() => seedMembers(roundId), (r) => `เพิ่มแล้ว ${(r as unknown as { n: number }).n} คน`)}>
          <Plus size={18} /> เติมจากตำแหน่ง
        </Button>
      </div>
      {list.length === 0 ? <p className="text-sm text-muted">ยังไม่มีรายชื่อ</p> : (
        <ul className="flex flex-col divide-y divide-slate-100">
          {list.map((id) => (
            <li key={id} className="flex min-h-12 items-center gap-2 py-1">
              <span className="min-w-0 flex-1"><span className="font-semibold">{byId.get(id)?.name ?? "(ไม่พบในทะเบียน)"}</span>
                <span className="block text-xs text-muted">{byId.get(id)?.position}</span></span>
              {locked.includes(id)
                ? <Badge tone="amber"><LockSimple size={12} /> มีคะแนนแล้ว</Badge>
                : <button type="button" className="inline-flex size-11 items-center justify-center rounded-lg text-red-700 hover:bg-red-50" aria-label={`นำ ${byId.get(id)?.name ?? ""} ออก`}
                    onClick={() => setList((l) => l.filter((x) => x !== id))}><Trash size={18} /></button>}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <Field label="เพิ่มรายชื่อ" htmlFor="ct-add">
          <select id="ct-add" className="field-input w-full sm:w-80" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">— เลือกบุคลากร —</option>
            {options.map((s) => <option key={s.id} value={s.id}>{s.name}{s.position ? ` (${s.position})` : ""}</option>)}
          </select>
        </Field>
        <Button variant="secondary" disabled={!pick} onClick={() => { setList((l) => [...l, pick]); setPick(""); }}><Plus size={18} /> เพิ่ม</Button>
      </div>
      <Err msg={a.error} /><Ok msg={a.msg} />
      {dirty && <div><Button disabled={a.busy} onClick={() => a.run(() => setMembers(roundId, list), () => "บันทึกรายชื่อแล้ว")}><FloppyDisk size={20} /> บันทึกรายชื่อ ({list.length} คน)</Button></div>}
    </div>
  );
}

// ---------------------------------------------------------------------
// กรรมการ (1–3 คนต่อครู)
// ---------------------------------------------------------------------
export type CommitteeRow = { staff_id: string; name: string; position: string; members: string[]; scored: number[]; published: boolean };

function CommitteeLine({ roundId, row, staff }: { roundId: string; row: CommitteeRow; staff: StaffOpt[] }) {
  const init = [0, 1, 2].map((i) => row.members[i] ?? "");
  const [v, setV] = useState(init);
  const a = useAction();
  const dirty = v.join() !== init.join();
  const chosen = v.filter(Boolean);
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 font-semibold">{row.name} <span className="text-xs font-normal text-muted">{row.position}</span></span>
        {row.published ? <Badge tone="green">ประกาศผลแล้ว</Badge>
          : row.members.length === 0 ? <Badge tone="red">ยังไม่มีกรรมการ</Badge>
          : <Badge tone={row.scored.length === row.members.length ? "green" : "amber"}>ให้คะแนน {row.scored.length}/{row.members.length}</Badge>}
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <label key={i} className="flex flex-col gap-1 text-sm">
            <span className="font-semibold">กรรมการคนที่ {i + 1}{i === 0 ? " (ประธาน)" : ""}{row.scored.includes(i + 1) ? " · ให้คะแนนแล้ว" : ""}</span>
            <select className="field-input w-full" value={v[i]} disabled={row.published}
              onChange={(e) => setV((x) => x.map((y, k) => (k === i ? e.target.value : y)))}>
              <option value="">— ไม่มี —</option>
              {staff.filter((s) => s.id !== row.staff_id && (s.id === v[i] || !chosen.includes(s.id))).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        ))}
      </div>
      <Err msg={a.error} /><Ok msg={a.msg} />
      {dirty && (
        <div>
          <Button size="sm" disabled={a.busy} onClick={() => {
            const lost = row.scored.filter((s) => v[s - 1] !== init[s - 1]);
            if (lost.length && !confirm(`กรรมการคนที่ ${lost.join(", ")} ให้คะแนนแล้ว ถ้าเปลี่ยน คะแนนของคนเดิมจะถูกลบ ยืนยัน?`)) return;
            a.run(() => saveCommittee(roundId, row.staff_id, chosen), () => "บันทึกกรรมการแล้ว");
          }}><FloppyDisk size={18} /> บันทึกกรรมการ</Button>
        </div>
      )}
    </li>
  );
}

export function CommitteeTable({ roundId, rows, staff }: { roundId: string; rows: CommitteeRow[]; staff: StaffOpt[] }) {
  if (!rows.length) return <p className="text-sm text-muted">เพิ่มรายชื่อผู้รับการประเมินก่อน</p>;
  return (
    <ul className="flex flex-col divide-y divide-slate-100">
      {rows.map((r) => <CommitteeLine key={`${r.staff_id}-${r.members.join()}`} roundId={roundId} row={r} staff={staff} />)}
    </ul>
  );
}

// ---------------------------------------------------------------------
// แบบประเมิน
// ---------------------------------------------------------------------
export function RoundFormEditor({ roundId, initial, locked }: { roundId: string; initial: CtForm; locked: boolean }) {
  const [form, setForm] = useState(initial);
  const a = useAction();
  const ok = formErrors(form).length === 0;
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  return (
    <div className="flex flex-col gap-3">
      {locked && <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900"><LockSimple size={18} /> กรรมการให้คะแนนแล้ว แก้แบบประเมินของรอบนี้ไม่ได้</p>}
      <FormEditor value={form} onChange={setForm} locked={locked} />
      <Err msg={a.error} /><Ok msg={a.msg} />
      <div className="flex flex-wrap gap-2">
        {!locked && <Button disabled={a.busy || !ok || !dirty} onClick={() => a.run(() => saveRoundForm(roundId, form), () => "บันทึกแบบประเมินของรอบแล้ว")}><FloppyDisk size={20} /> บันทึกแบบประเมิน</Button>}
        <Button variant="secondary" disabled={a.busy || !ok} onClick={() => {
          if (!confirm("ใช้แบบประเมินนี้เป็นแบบเริ่มต้นของรอบที่สร้างใหม่ในปีต่อ ๆ ไป?")) return;
          a.run(() => saveTemplate(form), () => "ตั้งเป็นแบบเริ่มต้นแล้ว");
        }}>ตั้งเป็นแบบเริ่มต้นของปีถัดไป</Button>
        {!locked && <Button variant="secondary" disabled={a.busy} onClick={() => setForm(DEFAULT_FORM)}>คืนค่าแบบมาตรฐาน</Button>}
      </div>
    </div>
  );
}
