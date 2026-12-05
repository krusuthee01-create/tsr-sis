import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { monthRange, todayISO } from "@/lib/thai-date";
import { CalendarView, type CalEvent } from "./calendar-view";

export const metadata = { title: "ปฏิทินโรงเรียน" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const sp = await searchParams;
  const today = todayISO();
  const ym = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : today.slice(0, 7);
  const [y, m] = ym.split("-").map(Number);
  const { from, to } = monthRange(y, m);
  const [profile, sb] = await Promise.all([getProfile(), supabaseServer()]);
  const isDirector = profile?.saraban_role === "director";
  const canEdit = isDirector || profile?.saraban_role === "clerk";

  const [{ data: ev }, { data: hol }, { data: groups }, { data: staff }, tasksRes] = await Promise.all([
    sb.from("calendar_events").select("id, title, detail, kind, starts_on, ends_on, start_time, end_time, place, group_id, staff_ids").lte("starts_on", to).gte("ends_on", from).order("starts_on"),
    sb.from("holidays").select("date, name").gte("date", from).lte("date", to),
    sb.from("work_groups").select("id, name").order("sort"),
    canEdit ? sb.from("staff").select("id, prefix, first_name, last_name").eq("active", true).order("first_name") : Promise.resolve({ data: [] }),
    isDirector
      ? sb.from("tasks").select("id, title, due_date").eq("cancelled", false).gte("due_date", from).lte("due_date", to)
      : sb.from("task_assignees").select("status, tasks!inner(id, title, due_date, cancelled)").eq("staff_id", profile?.id ?? "").eq("tasks.cancelled", false).gte("tasks.due_date", from).lte("tasks.due_date", to),
  ]);

  const staffNames = new Map((staff ?? []).map((s) => [s.id as string, `${s.prefix ?? ""}${s.first_name} ${s.last_name}`]));
  const events: CalEvent[] = [
    ...((ev ?? []) as Omit<CalEvent, "source">[]).map((e) => ({ ...e, source: "event" as const })),
    ...((hol ?? []) as { date: string; name: string }[]).map((h) => ({
      id: `h-${h.date}`, title: h.name, detail: null, kind: "holiday", starts_on: h.date, ends_on: h.date, start_time: null, end_time: null, place: null, group_id: null, staff_ids: [], source: "holiday" as const,
    })),
    ...(isDirector
      ? ((tasksRes.data ?? []) as { id: string; title: string; due_date: string }[])
      : ((tasksRes.data ?? []) as unknown as { tasks: { id: string; title: string; due_date: string } }[]).map((r) => r.tasks)
    ).map((t) => ({ id: `t-${t.id}`, title: `ส่งงาน: ${t.title}`, detail: null, kind: "deadline", starts_on: t.due_date, ends_on: t.due_date, start_time: null, end_time: null, place: null, group_id: null, staff_ids: [], source: "task" as const, href: `/tasks/${t.id}` })),
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title="ปฏิทินโรงเรียน" module="calendar" help="calendar" subtitle="กิจกรรม ประชุม เวร วันหยุด และกำหนดส่งงาน" />
      <CalendarView ym={ym} today={today} events={events} canEdit={canEdit} myId={profile?.id ?? ""}
        groups={(groups ?? []) as { id: number; name: string }[]} staff={[...staffNames].map(([id, name]) => ({ id, name }))} />
    </div>
  );
}
