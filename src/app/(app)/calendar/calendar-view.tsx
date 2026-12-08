"use client";

import Link from "next/link";
import { useState } from "react";
import { CaretLeft, CaretRight, Plus, MapPin, Clock, CaretRight as Go, FileText, QrCode } from "@phosphor-icons/react";
import { Button, Card, LinkButton } from "@/components/ui";
import { THAI_MONTHS, formatThaiDate, addDays, weekdayOf, monthRange } from "@/lib/thai-date";
import { EVENT_KIND } from "@/lib/tasks";
import { EventDialog, type EditableEvent } from "./event-dialog";
import { IcsButton } from "./ics-button";

export type CalEvent = {
  id: string; title: string; detail: string | null; kind: string; starts_on: string; ends_on: string;
  start_time: string | null; end_time: string | null; place: string | null; group_id: number | null; staff_ids: string[];
  source: "event" | "holiday" | "task"; href?: string; urgent?: boolean; checkin?: boolean; owner_id?: string | null;
};
type Opt = { id: string; name: string };

const WD = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function CalendarView({ ym, today, events: allEvents, canCreate, myId, groups, staff }: {
  ym: string; today: string; events: CalEvent[]; canCreate: boolean; myId: string; groups: { id: number; name: string }[]; staff: Opt[];
}) {
  const [mineOnly, setMineOnly] = useState(false);
  const isMine = (e: CalEvent) => e.source !== "event" || e.staff_ids.length === 0 || e.staff_ids.includes(myId) || e.owner_id === myId;
  const events = mineOnly ? allEvents.filter((e) => e.kind !== "holiday" && isMine(e)) : allEvents;
  const [y, m] = ym.split("-").map(Number);
  const { from, to } = monthRange(y, m);
  const [editing, setEditing] = useState<EditableEvent | null>(null);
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
        <IcsButton />
        <LinkButton href={`/calendar/report?from=${from}&to=${to}`} variant="secondary"><FileText size={20} weight="bold" /> รายงาน</LinkButton>
        {canCreate && <Button onClick={() => setEditing({ kind: "meeting", starts_on: day ?? today, ends_on: day ?? today, staff_ids: [] })}><Plus size={20} weight="bold" /> ลงนัด</Button>}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="mr-2 flex min-h-9 cursor-pointer items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="size-5 accent-navy-700" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> เฉพาะของฉัน
        </label>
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
                <span className={`text-sm font-bold ${d === today ? "flex size-6 items-center justify-center rounded-full bg-navy-700 text-white" : holiday ? "text-green-700" : weekend ? "text-slate-500" : ""}`}>{Number(d.slice(8))}</span>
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
            const mine = e.staff_ids.includes(myId) || e.owner_id === myId;
            const href = e.href ?? (e.source === "event" ? `/calendar/${e.id}` : undefined);
            const body = (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: k.bg, color: k.fg }}>{k.label}</span>
                  {e.urgent && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">ด่วน</span>}
                  {e.checkin && <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700"><QrCode size={12} weight="bold" />เช็กชื่อ</span>}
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
              <li key={e.id} className={`rounded-xl border p-3 ${e.urgent ? "border-red-300 bg-red-50/40" : "border-line"}`}>
                {href ? <Link href={href} className="flex items-center gap-2 hover:[&_.t]:underline"><span className="t min-w-0 flex-1">{body}</span><Go size={18} className="shrink-0 text-muted" /></Link> : body}
              </li>
            );
          })}
        </ul>
      </Card>

      {editing && <EventDialog ev={editing} groups={groups} staff={staff} onClose={() => setEditing(null)} />}
    </>
  );
}
