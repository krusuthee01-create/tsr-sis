"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field } from "@/components/ui";
import { EVENT_KIND } from "@/lib/tasks";
import { REMIND_OPTIONS } from "@/lib/schedule";
import { ThaiDateInput } from "@/components/thai-date-input";
import { deleteEvent, saveEvent, type EventInput } from "./actions";

export type EditableEvent = Partial<EventInput> & { id?: string; book_label?: string | null };
type Opt = { id: string; name: string };

export const input = "min-h-[2.875rem] w-full rounded-xl border-[1.5px] border-slate-300 bg-white px-3 text-base";
const KINDS = Object.entries(EVENT_KIND).filter(([k]) => k !== "deadline" && k !== "holiday");

export function EventDialog({ ev, groups, staff, onClose, afterDelete }: {
  ev: EditableEvent; groups: { id: number; name: string }[]; staff: Opt[]; onClose: () => void; afterDelete?: () => void;
}) {
  const router = useRouter();
  const [f, setF] = useState<EditableEvent>({ ...ev, book_no: ev.book_label ?? "" });
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDialogElement>(null);
  const set = (p: Partial<EditableEvent>) => setF((x) => ({ ...x, ...p }));
  const ids = f.staff_ids ?? [];

  function save() {
    setErr(null);
    if (!f.title?.trim()) return setErr("กรุณาใส่ชื่อรายการ");
    if (!f.starts_on || !f.ends_on || f.ends_on < f.starts_on) return setErr("วันที่สิ้นสุดต้องไม่ก่อนวันเริ่ม");
    start(async () => {
      const r = await saveEvent(f.id ?? null, {
        title: f.title!, detail: f.detail ?? null, kind: f.kind ?? "activity", starts_on: f.starts_on!, ends_on: f.ends_on!,
        start_time: f.start_time || null, end_time: f.end_time || null, place: f.place ?? null, group_id: f.group_id ?? null,
        staff_ids: ids, owner_id: f.owner_id || null, urgent: !!f.urgent, visibility: f.visibility ?? "all",
        remind_minutes: f.remind_minutes ?? null, checkin: !!f.checkin, checkin_geofence: !!f.checkin_geofence, book_no: f.book_no || null,
      });
      if (!r.ok) return setErr(r.error);
      onClose();
      if (!f.id) router.push(`/calendar/${r.id}`); else router.refresh();
    });
  }
  function remove() {
    if (!f.id || !confirm("ลบรายการนี้? (ไฟล์แนบและการเช็กชื่อจะถูกลบด้วย)")) return;
    start(async () => {
      const r = await deleteEvent(f.id!);
      if (!r.ok) return setErr(r.error);
      onClose();
      if (afterDelete) afterDelete(); else router.refresh();
    });
  }

  return (
    <dialog ref={(el) => { ref.current = el; if (el && !el.open) el.showModal(); }} onClose={onClose} aria-label={f.id ? "แก้ไขรายการ" : "ลงนัด / เพิ่มรายการ"}
      className="m-auto w-[min(42rem,calc(100vw-2rem))] rounded-3xl p-0 shadow-2xl backdrop:bg-slate-900/40">
      <div className="flex max-h-[88vh] flex-col gap-3 overflow-y-auto p-5">
        <h2 className="text-xl font-semibold">{f.id ? "แก้ไขรายการ" : "ลงนัด / เพิ่มรายการ"}</h2>
        <Field label="ชื่อรายการ" htmlFor="e-title" required><input id="e-title" className={input} maxLength={200} value={f.title ?? ""} onChange={(e) => set({ title: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ประเภท" htmlFor="e-kind">
            <select id="e-kind" className={input} value={f.kind} onChange={(e) => set({ kind: e.target.value })}>
              {KINDS.map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          <Field label="ผู้รับผิดชอบ" htmlFor="e-owner">
            <select id="e-owner" className={input} value={f.owner_id ?? ""} onChange={(e) => set({ owner_id: e.target.value || null })}>
              <option value="">— ผู้บันทึก —</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="วันเริ่ม" htmlFor="e-from" required><ThaiDateInput id="e-from" value={f.starts_on ?? ""} onChange={(d) => set({ starts_on: d, ends_on: !f.ends_on || f.ends_on < d ? d : f.ends_on })} /></Field>
          <Field label="วันสิ้นสุด" htmlFor="e-to" required><ThaiDateInput id="e-to" value={f.ends_on ?? ""} min={f.starts_on ?? undefined} onChange={(d) => set({ ends_on: d })} /></Field>
          <Field label="เวลาเริ่ม" htmlFor="e-st"><input id="e-st" type="time" className={input} value={f.start_time?.slice(0, 5) ?? ""} onChange={(e) => set({ start_time: e.target.value })} /></Field>
          <Field label="เวลาสิ้นสุด" htmlFor="e-et"><input id="e-et" type="time" className={input} value={f.end_time?.slice(0, 5) ?? ""} onChange={(e) => set({ end_time: e.target.value })} /></Field>
          <Field label="สถานที่" htmlFor="e-place"><input id="e-place" className={input} value={f.place ?? ""} onChange={(e) => set({ place: e.target.value })} /></Field>
          <Field label="ฝ่ายที่รับผิดชอบ" htmlFor="e-group">
            <select id="e-group" className={input} value={f.group_id ?? ""} onChange={(e) => set({ group_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">— ไม่ระบุ —</option>
              {groups.map((g) => <option key={g.id} value={g.id}>ฝ่าย{g.name}</option>)}
            </select>
          </Field>
          <Field label="แจ้งเตือนล่วงหน้า" htmlFor="e-remind">
            <select id="e-remind" className={input} value={f.remind_minutes ?? ""} onChange={(e) => set({ remind_minutes: e.target.value ? Number(e.target.value) : null })}>
              <option value="">ไม่แจ้งล่วงหน้า</option>
              {REMIND_OPTIONS.map((o) => <option key={o.value} value={o.value}>ก่อนเริ่ม {o.label}</option>)}
            </select>
          </Field>
          <Field label="อ้างอิงหนังสือ (เลขรับ)" htmlFor="e-book"><input id="e-book" className={input} inputMode="numeric" placeholder="เช่น 123 หรือ 123/2569" value={f.book_no ?? ""} onChange={(e) => set({ book_no: e.target.value })} /></Field>
        </div>
        <Field label="รายละเอียด" htmlFor="e-detail"><textarea id="e-detail" rows={3} className={`${input} py-2`} value={f.detail ?? ""} onChange={(e) => set({ detail: e.target.value })} /></Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">ผู้เกี่ยวข้อง / ผู้เข้าร่วม <span className="font-normal text-muted">(ไม่เลือก = ครูทุกคน)</span></legend>
          <div className="flex flex-wrap gap-1.5">
            {ids.map((id) => <button key={id} type="button" aria-label={`เอา ${staff.find((s) => s.id === id)?.name} ออก`} className="min-h-9 rounded-full bg-cyan-700 px-3 py-1 text-sm font-semibold text-white" onClick={() => set({ staff_ids: ids.filter((x) => x !== id) })}>{staff.find((s) => s.id === id)?.name ?? "—"} ✕</button>)}
          </div>
          <input aria-label="ค้นหาครู" className={input} placeholder="ค้นหาชื่อครูเพื่อเพิ่ม" value={q} onChange={(e) => setQ(e.target.value)} />
          {q.trim() && (
            <div className="flex max-h-40 flex-col overflow-y-auto rounded-xl border border-line">
              {staff.filter((s) => !ids.includes(s.id) && s.name.replace(/\s/g, "").includes(q.replace(/\s/g, ""))).slice(0, 20).map((s) => (
                <button key={s.id} type="button" className="px-3 py-2 text-left hover:bg-slate-50" onClick={() => { set({ staff_ids: [...ids, s.id] }); setQ(""); }}>{s.name}</button>
              ))}
            </div>
          )}
        </fieldset>
        <div className="flex flex-col gap-2 rounded-2xl bg-slate-50 p-3">
          <Check id="e-urgent" checked={!!f.urgent} onChange={(v) => set({ urgent: v })} label="ด่วน" hint="แสดงป้ายด่วน · ถ้าไม่ระบุผู้เกี่ยวข้อง จะแจ้งเตือนครูทุกคน" />
          <Check id="e-vis" checked={f.visibility === "related"} onChange={(v) => set({ visibility: v ? "related" : "all" })} label="เห็นเฉพาะผู้เกี่ยวข้อง" hint="ครูคนอื่นจะไม่เห็นรายการนี้ในปฏิทิน" />
          <Check id="e-checkin" checked={!!f.checkin} onChange={(v) => set({ checkin: v, checkin_geofence: v ? f.checkin_geofence : false })} label="เปิดเช็กชื่อเข้าร่วมด้วย QR" hint="ผู้จัดเปิด QR บนจอ ครูสแกนด้วยมือถือที่เข้าสู่ระบบแล้ว" />
          {f.checkin && <Check id="e-geo" checked={!!f.checkin_geofence} onChange={(v) => set({ checkin_geofence: v })} label="ต้องอยู่ในบริเวณโรงเรียน" hint="ตรวจตำแหน่ง GPS (ปิดไว้ถ้าจัดนอกโรงเรียน)" />}
        </div>
        {err && <p role="alert" className="font-medium text-red-700">{err}</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={save} disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึก"}</Button>
          <Button variant="ghost" onClick={() => ref.current?.close()}>ปิด</Button>
          <div className="flex-1" />
          {f.id && <Button variant="ghost" className="text-red-700" onClick={remove} disabled={pending}>ลบ</Button>}
        </div>
      </div>
    </dialog>
  );
}

function Check({ id, checked, onChange, label, hint }: { id: string; checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3">
      <input id={id} type="checkbox" className="mt-1 size-5 shrink-0 accent-navy-700" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span><span className="font-semibold">{label}</span><span className="block text-sm text-muted">{hint}</span></span>
    </label>
  );
}
