import Link from "next/link";
import { notFound } from "next/navigation";
import { getProfile, getSettings, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { fullName } from "@/lib/domain";
import { todayISO } from "@/lib/thai-date";
import { EventDetail, type DetailEvent, type Attendee } from "./event-detail";

export const metadata = { title: "รายละเอียดนัดหมาย" };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const [profile, settings, { data: ev }, { data: canEdit }] = await Promise.all([
    getProfile(), getSettings(),
    sb.from("calendar_events").select("id, title, detail, kind, starts_on, ends_on, start_time, end_time, place, group_id, staff_ids, owner_id, created_by, urgent, visibility, remind_minutes, checkin, checkin_geofence, files, book_id, saraban_books(id, receive_no, year, subject), work_groups(name)").eq("id", id).maybeSingle(),
    sb.rpc("can_edit_event", { p_event: id }),
  ]);
  if (!ev) notFound();
  const e = ev as unknown as DetailEvent & { saraban_books: { id: string; receive_no: number; year: number; subject: string } | null; work_groups: { name: string } | null };

  const [{ data: staff }, { data: checks }, { data: groups }, signed] = await Promise.all([
    sb.from("staff").select("id, prefix, first_name, last_name").eq("active", true).eq("approved", true).order("first_name"),
    e.checkin ? sb.from("event_checkins").select("staff_id, status, method, checked_at, distance_m").eq("event_id", id) : Promise.resolve({ data: [] }),
    sb.from("work_groups").select("id, name").order("sort"),
    e.files.length ? sb.storage.from("event-files").createSignedUrls(e.files, 3600) : Promise.resolve({ data: [] }),
  ]);
  const names = new Map((staff ?? []).map((s) => [s.id as string, fullName(s as { prefix: string | null; first_name: string; last_name: string })]));
  const audienceIds = e.staff_ids.length ? [...new Set([...(e.owner_id ? [e.owner_id] : []), ...e.staff_ids])] : [...names.keys()];
  const byStaff = new Map(((checks ?? []) as Omit<Attendee, "name">[]).map((c) => [c.staff_id, c]));
  const attendees: Attendee[] = audienceIds.map((sid) => ({ staff_id: sid, name: names.get(sid) ?? "—", ...(byStaff.get(sid) ?? {}) } as Attendee))
    .sort((a, b) => a.name.localeCompare(b.name, "th"));
  const me = profile?.id ?? "";
  const mine = byStaff.get(me);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title={e.title} module="calendar" help="calendar" back={`/calendar?m=${e.starts_on.slice(0, 7)}`} />
      <EventDetail
        ev={{ ...e, owner_name: e.owner_id ? names.get(e.owner_id) ?? null : null, group_name: e.work_groups?.name ?? null }}
        book={e.saraban_books ? { id: e.saraban_books.id, label: `${e.saraban_books.receive_no}/${e.saraban_books.year}`, subject: e.saraban_books.subject } : null}
        files={((signed.data ?? []) as { path: string | null; signedUrl: string }[]).map((f, i) => ({ path: e.files[i], url: f.signedUrl }))}
        canEdit={!!canEdit} today={todayISO()} attendees={attendees} myStatus={mine?.status ?? null}
        isParticipant={audienceIds.includes(me)}
        school={settings?.school_name ?? "โรงเรียน"}
        groups={(groups ?? []) as { id: number; name: string }[]}
        staff={[...names].map(([sid, name]) => ({ id: sid, name }))}
      />
      <p className="no-print text-sm text-muted"><Link href="/calendar" className="underline">กลับไปปฏิทิน</Link></p>
    </div>
  );
}
