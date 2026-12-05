"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CaretLeft, CaretRight, Plus, MapPin, Clock } from "@phosphor-icons/react";
import { Button, Card, Field } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { THAI_MONTHS, formatThaiDate, addDays, weekdayOf, monthRange } from "@/lib/thai-date";
import { EVENT_KIND } from "@/lib/tasks";

export type CalEvent = {
  id: string; title: string; detail: string | null; kind: string; starts_on: string; ends_on: string;
  start_time: string | null; end_time: string | null; place: string | null; group_id: number | null; staff_ids: string[];
  source: "event" | "holiday" | "task"; href?: string;
};
type Opt = { id: string; name: string };

const input = "min-h-[2.875rem] w-full rounded-xl border-[1.5px] border-slate-300 bg-white px-3 text-base";
const WD = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function CalendarView({ ym, today, events, canEdit, myId, groups, staff }: {
  ym: string; today: string; events: CalEvent[]; canEdit: boolean; myId: string; groups: { id: number; name: string }[]; staff: Opt[];
}) {
  const [y, m] = ym.split("-").map(Number);
  const { from, to } = monthRange(y, m);
  const [editing, setEditing] = useState<Partial<CalEvent> | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const cells: (string | null)[] = [...Array(weekdayOf(from)).fill(null)];
  for (let d = from; d <= to; d = addDays(d, 1)) cells.push(d);
  while (cells.length % 7) cells.push(null);
  const on = (d: string) => events.filter((e) => e.starts_on <= d && e.ends_on >= d);
  const agenda = (day ? on(day) : events).slice().sort((a, b) => a.starts_on.localeCompare(b.starts_on) || (a.start_time ?? "").localeCompare(b.start_time ?? ""));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/calendar?m=${shiftMonth(ym, -1)}`} aria-label="เดือนก่อน" className="flex size-11 items-center justify-center rounded-xl border border-slate-300 bg-white"><CaretLeft size={20} /></Link>
        <h2 className="min-w-44 text-center text-xl font-semibold">{THAI_MONTHS[m - 1]} {y + 543}</h2>
        <Link href={`/calendar?m=${shiftMonth(ym, 1)}`} aria-label="เดือนถัดไป" className="flex size-11 items-center justify-center rounded-xl border border-slate-300 bg-white"><CaretRight size={20} /></Link>
        {ym !== today.slice(0, 7) && <Link href="/calendar" className="text-sm font-semibold text-navy-700 underline">เดือนนี้</Link>}
        <div className="flex-1" />
        {canEdit && <Button onClick={() => setEditing({ kind: "activity", starts_on: day ?? today, ends_on: day ?? today, staff_ids: [] })}><Plus size={20} weight="bold" /> เพิ่มกิจกรรม</Button>}
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        {Object.entries(EVENT_KIND).map(([k, v]) => <span key={k} className="rounded-full px-2 py-0.5 font-bold" style={{ background: v.bg, color: v.fg }}>{v.label}</span>)}
      </div>

      <Card className="!p-2 md:!p-3">
        <div className="grid grid-cols-7 gap-1 text-center text-sm font-semibold text-muted">{WD.map((w) => <div key={w}>{w}</div>)}</div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <div key={i} />;
            const list = on(d);
            const weekend = weekdayOf(d) === 0 || weekdayOf(d) === 6;
            const holiday = list.some((e) => e.kind === "holiday");
            return (
              <button key={d} type="button" onClick={() => setDay(day === d ? null : d)} aria-pressed={day === d} aria-label={`${formatThaiDate(d, "long")} ${list.length} รายการ`}
                className={`flex min-h-16 flex-col items-stretch rounded-lg border p-1 text-left md:min-h-24 ${day === d ? "border-navy-700 ring-2 ring-navy-700" : "border-line"} ${holiday || weekend ? "bg-slate-50" : "bg-white"}`}>
                <span className={`text-sm font-bold ${d === today ? "flex size-6 items-center justify-center rounded-full bg-navy-700 text-white" : holiday ? "text-green-700" : weekend ? "text-slate-400" : ""}`}>{Number(d.slice(8))}</span>
                <span className="flex flex-wrap gap-0.5 md:hidden">
                  {list.slice(0, 4).map((e) => <span key={e.id} className="size-2 rounded-full" style={{ background: EVENT_KIND[e.kind]?.fg }} />)}
                </span>
                <span className="hidden flex-col gap-0.5 md:flex">
                  {list.slice(0, 3).map((e) => (
                    <span key={e.id} className="truncate rounded px-1 text-[0.7rem] font-semibold" style={{ background: EVENT_KIND[e.kind]?.bg, color: EVENT_KIND[e.kind]?.fg }}>{e.title}</span>
                  ))}
                  {list.length > 3 && <span className="text-[0.7rem] text-muted">+{list.length - 3}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{day ? formatThaiDate(day, "weekday") : `ทั้งเดือน (${events.length} รายการ)`}</h2>
          {day && <Button size="sm" variant="ghost" onClick={() => setDay(null)}>ดูทั้งเดือน</Button>}
        </div>
        {agenda.length === 0 && <p className="text-muted">ไม่มีรายการ</p>}
        <ul className="flex flex-col gap-2">
          {agenda.map((e) => {
            const k = EVENT_KIND[e.kind] ?? EVENT_KIND.activity;
            const mine = e.staff_ids.includes(myId);
            const body = (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: k.bg, color: k.fg }}>{k.label}</span>
                  {mine && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">เกี่ยวกับท่าน</span>}
                  <span className="font-semibold">{e.title}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted">
                  <span>{formatThaiDate(e.starts_on)}{e.ends_on !== e.starts_on ? ` – ${formatThaiDate(e.ends_on)}` : ""}</span>
                  {e.start_time && <span className="inline-flex items-center gap-1"><Clock size={14} />{e.start_time.slice(0, 5)}{e.end_time ? `–${e.end_time.slice(0, 5)}` : ""} น.</span>}
                  {e.place && <span className="inline-flex items-center gap-1"><MapPin size={14} />{e.place}</span>}
                  {e.group_id && <span>ฝ่าย{groups.find((g) => g.id === e.group_id)?.name}</span>}
                  {e.staff_ids.length > 0 && staff.length > 0 && <span>· {e.staff_ids.map((id) => staff.find((s) => s.id === id)?.name).filter(Boolean).join(", ")}</span>}
                </div>
                {e.detail && <p className="mt-1 whitespace-pre-wrap text-sm">{e.detail}</p>}
              </>
            );
            return (
              <li key={e.id} className="rounded-xl border border-line p-3">
                {e.href ? <Link href={e.href} className="block hover:underline">{body}</Link> : body}
                {canEdit && e.source === "event" && <Button size="sm" variant="ghost" className="mt-1" onClick={() => setEditing(e)}>แก้ไข</Button>}
              </li>
            );
          })}
        </ul>
      </Card>

      {editing && <EventDialog ev={editing} groups={groups} staff={staff} myId={myId} onClose={() => setEditing(null)} />}
    </>
  );
}

function EventDialog({ ev, groups, staff, myId, onClose }: { ev: Partial<CalEvent>; groups: { id: number; name: string }[]; staff: Opt[]; myId: string; onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useState<Partial<CalEvent>>(ev);
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDialogElement>(null);
  const set = (p: Partial<CalEvent>) => setF((x) => ({ ...x, ...p }));
  const ids = f.staff_ids ?? [];

  function save() {
    setErr(null);
    if (!f.title?.trim()) return setErr("กรุณาใส่ชื่อกิจกรรม");
    if (!f.starts_on || !f.ends_on || f.ends_on < f.starts_on) return setErr("วันที่สิ้นสุดต้องไม่ก่อนวันเริ่ม");
    const row = {
      title: f.title.trim(), detail: f.detail?.trim() || null, kind: f.kind ?? "activity", starts_on: f.starts_on, ends_on: f.ends_on,
      start_time: f.start_time || null, end_time: f.end_time || null, place: f.place?.trim() || null, group_id: f.group_id ?? null, staff_ids: ids,
    };
    start(async () => {
      const sb = supabaseBrowser();
      const { error } = f.id ? await sb.from("calendar_events").update(row).eq("id", f.id) : await sb.from("calendar_events").insert({ ...row, created_by: myId });
      if (error) return setErr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
      onClose(); router.refresh();
    });
  }
  function remove() {
    if (!f.id || !confirm("ลบกิจกรรมนี้?")) return;
    start(async () => {
      const { error } = await supabaseBrowser().from("calendar_events").delete().eq("id", f.id!);
      if (error) return setErr("ลบไม่สำเร็จ");
      onClose(); router.refresh();
    });
  }

  return (
    <dialog ref={(el) => { ref.current = el; if (el && !el.open) el.showModal(); }} onClose={onClose} aria-label={f.id ? "แก้ไขกิจกรรม" : "เพิ่มกิจกรรม"}
      className="m-auto w-[min(40rem,calc(100vw-2rem))] rounded-3xl p-0 shadow-2xl backdrop:bg-slate-900/40">
      <div className="flex max-h-[85vh] flex-col gap-3 overflow-y-auto p-5">
        <h2 className="text-xl font-semibold">{f.id ? "แก้ไขกิจกรรม" : "เพิ่มกิจกรรม"}</h2>
        <Field label="ชื่อกิจกรรม" htmlFor="e-title" required><input id="e-title" className={input} maxLength={200} value={f.title ?? ""} onChange={(e) => set({ title: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ประเภท" htmlFor="e-kind">
            <select id="e-kind" className={input} value={f.kind} onChange={(e) => set({ kind: e.target.value })}>
              {Object.entries(EVENT_KIND).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          <Field label="ฝ่ายที่รับผิดชอบ" htmlFor="e-group">
            <select id="e-group" className={input} value={f.group_id ?? ""} onChange={(e) => set({ group_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">— ไม่ระบุ —</option>
              {groups.map((g) => <option key={g.id} value={g.id}>ฝ่าย{g.name}</option>)}
            </select>
          </Field>
          <Field label="วันเริ่ม" htmlFor="e-from" required><input id="e-from" type="date" className={input} value={f.starts_on ?? ""} onChange={(e) => set({ starts_on: e.target.value, ends_on: !f.ends_on || f.ends_on < e.target.value ? e.target.value : f.ends_on })} /></Field>
          <Field label="วันสิ้นสุด" htmlFor="e-to" required><input id="e-to" type="date" className={input} value={f.ends_on ?? ""} onChange={(e) => set({ ends_on: e.target.value })} /></Field>
          <Field label="เวลาเริ่ม" htmlFor="e-st"><input id="e-st" type="time" className={input} value={f.start_time?.slice(0, 5) ?? ""} onChange={(e) => set({ start_time: e.target.value })} /></Field>
          <Field label="เวลาสิ้นสุด" htmlFor="e-et"><input id="e-et" type="time" className={input} value={f.end_time?.slice(0, 5) ?? ""} onChange={(e) => set({ end_time: e.target.value })} /></Field>
        </div>
        <Field label="สถานที่" htmlFor="e-place"><input id="e-place" className={input} value={f.place ?? ""} onChange={(e) => set({ place: e.target.value })} /></Field>
        <Field label="รายละเอียด" htmlFor="e-detail"><textarea id="e-detail" rows={3} className={`${input} py-2`} value={f.detail ?? ""} onChange={(e) => set({ detail: e.target.value })} /></Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">ผู้เกี่ยวข้อง / ผู้อยู่เวร <span className="font-normal text-muted">(ไม่เลือก = ทุกคน)</span></legend>
          <div className="flex flex-wrap gap-1.5">
            {ids.map((id) => <button key={id} type="button" className="rounded-full bg-cyan-700 px-2.5 py-1 text-sm font-semibold text-white" onClick={() => set({ staff_ids: ids.filter((x) => x !== id) })}>{staff.find((s) => s.id === id)?.name} ✕</button>)}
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
