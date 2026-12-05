import { getProfile, getSettings, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { todayISO } from "@/lib/thai-date";
import { WorklogView, type LogRow } from "./worklog-view";

export const metadata = { title: "บันทึกการปฏิบัติงาน" };

type Term = { year: number; term: number; start_date: string; end_date: string };

export default async function WorklogPage({ searchParams }: { searchParams: Promise<{ staff?: string; term?: string }> }) {
  const sp = await searchParams;
  const [profile, settings, sb] = await Promise.all([getProfile(), getSettings(), supabaseServer()]);
  const isDirector = profile?.saraban_role === "director";
  const today = todayISO();
  const { data: termRows } = await sb.from("terms").select("year, term, start_date, end_date").order("start_date", { ascending: false }).limit(8);
  const terms = (termRows ?? []) as Term[];
  const current = terms.find((t) => t.start_date <= today && t.end_date >= today) ?? terms.find((t) => t.year === settings?.current_year) ?? terms[0];
  const term = terms.find((t) => `${t.year}-${t.term}` === sp.term) ?? current ?? null;
  const staffId = isDirector && sp.staff ? sp.staff : profile?.id ?? "";

  let q = sb.from("work_logs").select("id, log_date, category, detail, hours, task_id, tasks(title)").eq("staff_id", staffId).order("log_date", { ascending: false }).limit(1000);
  if (term) q = q.gte("log_date", term.start_date).lte("log_date", term.end_date);
  const [{ data: logs }, { data: staff }, { data: myTasks }] = await Promise.all([
    q,
    isDirector ? sb.from("staff").select("id, prefix, first_name, last_name").eq("active", true).order("first_name") : Promise.resolve({ data: [] }),
    staffId === profile?.id
      ? sb.from("task_assignees").select("tasks!inner(id, title, cancelled)").eq("staff_id", staffId).eq("tasks.cancelled", false).limit(200)
      : Promise.resolve({ data: [] }),
  ]);
  const staffOpts = (staff ?? []).map((s) => ({ id: s.id as string, name: `${s.prefix ?? ""}${s.first_name} ${s.last_name}` }));
  const ownerName = staffId === profile?.id ? `${profile?.prefix ?? ""}${profile?.first_name} ${profile?.last_name}` : staffOpts.find((s) => s.id === staffId)?.name ?? "";

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="บันทึกการปฏิบัติงาน" module="worklog" help="worklog" subtitle="หลักฐานการปฏิบัติงานสำหรับ วPA" />
      <WorklogView
        logs={(logs ?? []) as unknown as LogRow[]} today={today} own={staffId === profile?.id} isDirector={isDirector}
        staffId={staffId} ownerName={ownerName} staff={staffOpts}
        terms={terms.map((t) => ({ id: `${t.year}-${t.term}`, label: `ภาคเรียนที่ ${t.term}/${t.year}` }))} term={term ? `${term.year}-${term.term}` : ""}
        tasks={((myTasks ?? []) as unknown as { tasks: { id: string; title: string } }[]).map((r) => r.tasks)} />
    </div>
  );
}
