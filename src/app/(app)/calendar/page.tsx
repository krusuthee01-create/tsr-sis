import { can, getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { monthRange, todayISO } from "@/lib/thai-date";
import { CalendarView, type CalEvent } from "./calendar-view";

export const metadata = { title: "ปฏิทิน / ตารางงาน" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const sp = await searchParams;
  const today = todayISO();
  const ym = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : today.slice(0, 7);
  const [y, m] = ym.split("-").map(Number);
  const { from, to } = monthRange(y, m);
  const [profile, sb] = await Promise.all([getProfile(), supabaseServer()]);
  const isDirector = profile?.saraban_role === "director";
  const canCreate = ["director", "clerk", "head"].includes(profile?.saraban_role ?? "") || can(profile, "admin");

  const [{ data: ev }, { data: hol }, { data: groups }, { data: staff }, tasksRes, { data: sup }] = await Promise.all([
    sb.from("calendar_events").select("id, title, detail, kind, starts_on, ends_on, start_time, end_time, place, group_id, staff_ids, urgent, checkin, owner_id").lte("starts_on", to).gte("ends_on", from).order("starts_on"),
    sb.from("holidays").select("date, name").gte("date", from).lte("date", to),
    sb.from("work_groups").select("id, name").order("sort"),
    canCreate ? sb.from("staff").select("id, prefix, first_name, last_name").eq("active", true).order("first_name") : Promise.resolve({ data: [] }),
    isDirector
      ? sb.from("tasks").select("id, title, due_date").eq("cancelled", false).gte("due_date", from).lte("due_date", to)
      : sb.from("task_assignees").select("status, tasks!inner(id, title, due_date, cancelled)").eq("staff_id", profile?.id ?? "").eq("tasks.cancelled", false).gte("tasks.due_date", from).lte("tasks.due_date", to),
    // นิเทศภายใน: ผอ.เห็นทั้งหมด · คนอื่นเห็นที่ตนเป็นครูผู้รับการนิเทศหรือผู้นิเทศ
    (() => {
      const q = sb.from("supervision_bookings")
        .select("id, obs_date, start_time, end_time, room_label, subject_label, staff_id, supervisor_id, teacher:staff!supervision_bookings_staff_id_fkey(first_name, last_name)")
        .in("status", ["confirmed", "completed"]).gte("obs_date", from).lte("obs_date", to);
      return isDirector ? q : q.or(`staff_id.eq.${profile?.id ?? "00000000-0000-0000-0000-000000000000"},supervisor_id.eq.${profile?.id ?? "00000000-0000-0000-0000-000000000000"}`);
    })(),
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
    ...((sup ?? []) as unknown as { id: string; obs_date: string; start_time: string; end_time: string; room_label: string; subject_label: string; staff_id: string; teacher: { first_name: string; last_name: string } | null }[]).map((b) => ({
      id: `s-${b.id}`, title: `นิเทศ: ${b.teacher ? `${b.teacher.first_name} ${b.teacher.last_name}` : ""} (${b.room_label})`, detail: b.subject_label, kind: "activity",
      starts_on: b.obs_date, ends_on: b.obs_date, start_time: b.start_time, end_time: b.end_time, place: b.room_label, group_id: null, staff_ids: [], source: "task" as const, href: `/supervision/${b.id}`,
    })),
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title="ปฏิทิน / ตารางงาน" module="calendar" help="calendar" subtitle="นัดหมาย ประชุม อบรม ไปราชการ เวร วันหยุด และกำหนดส่งงาน" />
      <CalendarView ym={ym} today={today} events={events} canCreate={canCreate} myId={profile?.id ?? ""}
        groups={(groups ?? []) as { id: number; name: string }[]} staff={[...staffNames].map(([id, name]) => ({ id, name }))} />
    </div>
  );
}
