import Link from "next/link";
import { AvatarStack, type AvatarPerson } from "@/components/staff-avatar";
import { ClipboardText, Plus, Warning, CaretRight } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, EmptyState, LinkButton, LinkTabs, SectionTitle, Stat } from "@/components/ui";
import { formatThaiDate, todayISO, addDays } from "@/lib/thai-date";
import { TASK_STATUS, dueInfo, overallStatus, type TaskStatus } from "@/lib/tasks";

export const metadata = { title: "ติดตามงาน" };

type Assignee = { staff_id: string; status: TaskStatus; progress: number; staff: { id: string; prefix: string | null; first_name: string; last_name: string; photo_file_id: string | null } | null };
type TaskRow = {
  id: string; title: string; priority: string; due_date: string | null; cancelled: boolean; created_at: string;
  group_id: number | null; work_groups: { name: string } | null; task_assignees: Assignee[];
};
type Workload = { staff_id: string; name: string; open_tasks: number; overdue: number; done_tasks: number; blocked: number };

const TASK_SELECT = "id, title, priority, due_date, cancelled, created_at, group_id, work_groups(name), task_assignees(staff_id, status, progress, staff(id, prefix, first_name, last_name, photo_file_id))";

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ t?: string; g?: string; s?: string }> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  const isDirector = profile?.saraban_role === "director";
  const tab = isDirector ? (sp.t === "mine" || sp.t === "all" ? sp.t : "overview") : "mine";
  const today = todayISO();
  const sb = await supabaseServer();

  const tabs = isDirector
    ? [{ id: "overview", label: "ภาพรวม", href: "/tasks" }, { id: "all", label: "งานทั้งหมด", href: "/tasks?t=all" }, { id: "mine", label: "งานของฉัน", href: "/tasks?t=mine" }]
    : [];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <PageHeader title="ติดตามงาน" module="tasks" help="tasks"
        subtitle={isDirector ? "มอบหมายและติดตามงานของครู" : "งานที่ ผอ. มอบหมายให้ท่าน"}
        actions={isDirector ? <LinkButton href="/tasks/new" variant="secondary"><Plus size={20} weight="bold" /> มอบหมายงาน</LinkButton> : undefined} />
      {tabs.length > 0 && <LinkTabs tabs={tabs} current={tab} />}
      {tab === "overview" && <Overview sb={sb} today={today} />}
      {tab === "all" && <AllTasks sb={sb} today={today} group={Number(sp.g) || null} status={sp.s ?? "open"} />}
      {tab === "mine" && <MyTasks sb={sb} today={today} staffId={profile?.id ?? ""} />}
    </div>
  );
}

type SB = Awaited<ReturnType<typeof supabaseServer>>;

async function MyTasks({ sb, today, staffId }: { sb: SB; today: string; staffId: string }) {
  const { data } = await sb.from("task_assignees")
    .select("status, progress, tasks!inner(id, title, priority, due_date, cancelled, work_groups(name))")
    .eq("staff_id", staffId).eq("tasks.cancelled", false);
  const rows = ((data ?? []) as unknown as { status: TaskStatus; progress: number; tasks: { id: string; title: string; priority: string; due_date: string | null; work_groups: { name: string } | null } }[])
    .sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || (a.tasks.due_date ?? "9999").localeCompare(b.tasks.due_date ?? "9999"));
  const open = rows.filter((r) => r.status !== "done");
  const done = rows.filter((r) => r.status === "done");
  if (!rows.length) return <EmptyState icon={<ClipboardText size={40} className="text-sky-400" />} title="ยังไม่มีงานที่ได้รับมอบหมาย">เมื่อ ผอ. มอบหมายงาน จะแสดงที่นี่และแจ้งเตือนบนมือถือ</EmptyState>;
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="งานค้าง" value={open.length} tone="blue" />
        <Stat label="เลยกำหนด" value={open.filter((r) => r.tasks.due_date && r.tasks.due_date < today).length} tone="red" />
        <Stat label="เสร็จแล้ว" value={done.length} tone="green" />
      </div>
      <TaskList items={open.map((r) => ({ id: r.tasks.id, title: r.tasks.title, priority: r.tasks.priority, due: r.tasks.due_date, group: r.tasks.work_groups?.name, status: r.status, progress: r.progress }))} today={today} />
      {done.length > 0 && (
        <details className="rounded-2xl bg-white p-3">
          <summary className="cursor-pointer font-semibold">งานที่เสร็จแล้ว ({done.length})</summary>
          <div className="mt-3"><TaskList items={done.map((r) => ({ id: r.tasks.id, title: r.tasks.title, priority: r.tasks.priority, due: r.tasks.due_date, group: r.tasks.work_groups?.name, status: r.status, progress: r.progress }))} today={today} /></div>
        </details>
      )}
    </>
  );
}

async function Overview({ sb, today }: { sb: SB; today: string }) {
  const [{ data: wl }, { data: tdata }] = await Promise.all([
    sb.rpc("task_workload", { p_from: null }),
    sb.from("tasks").select(TASK_SELECT).eq("cancelled", false).order("due_date", { ascending: true, nullsFirst: false }).limit(300),
  ]);
  const workload = (wl ?? []) as Workload[];
  const tasks = ((tdata ?? []) as unknown as TaskRow[]).map((t) => ({ ...t, overall: overallStatus(t.task_assignees) }));
  const open = tasks.filter((t) => t.overall !== "done");
  const overdue = open.filter((t) => t.due_date && t.due_date < today);
  const week = open.filter((t) => t.overall !== "blocked" && t.due_date && t.due_date >= today && t.due_date <= addDays(today, 7));
  const blocked = open.filter((t) => t.overall === "blocked");
  if (!tasks.length) return <EmptyState icon={<ClipboardText size={40} className="text-sky-400" />} title="ยังไม่มีงานที่มอบหมาย" action={<LinkButton href="/tasks/new"><Plus size={20} weight="bold" /> มอบหมายงานแรก</LinkButton>}>มอบหมายงานให้ครู ระบบจะแจ้งเตือนบนมือถือ และครูรายงานความคืบหน้ากลับมาที่นี่</EmptyState>;
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="งานที่ยังไม่เสร็จ" value={open.length} tone="blue" />
        <Stat label="เลยกำหนด" value={overdue.length} tone="red" />
        <Stat label="ติดปัญหา" value={blocked.length} tone="orange" />
        <Stat label="ครบกำหนดใน 7 วัน" value={open.filter((t) => t.due_date && t.due_date >= today && t.due_date <= addDays(today, 7)).length} tone="amber" />
      </div>
      {(blocked.length > 0 || overdue.length > 0) && (
        <Card>
          <SectionTitle><span className="flex items-center gap-2"><Warning size={22} weight="fill" className="text-red-600" /> ต้องติดตาม</span></SectionTitle>
          <TaskList items={[...blocked, ...overdue.filter((t) => t.overall !== "blocked")].map(toItem)} today={today} showPeople />
        </Card>
      )}
      {week.length > 0 && (
        <Card>
          <SectionTitle>ครบกำหนดใน 7 วัน</SectionTitle>
          <TaskList items={week.map(toItem)} today={today} showPeople />
        </Card>
      )}
      <Card>
        <SectionTitle>งานรายครู</SectionTitle>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="ตาราง (เลื่อนซ้าย-ขวาได้)">
          <table className="w-full min-w-[32rem] text-sm">
            <thead><tr className="border-b border-line text-left text-muted"><th className="py-2">ครู</th><th className="text-right">ค้าง</th><th className="text-right">เลยกำหนด</th><th className="text-right">ติดปัญหา</th><th className="text-right">เสร็จ</th></tr></thead>
            <tbody>
              {workload.map((w) => (
                <tr key={w.staff_id} className="border-b border-line/60">
                  <td className="py-2">{w.name}</td>
                  <td className="text-right font-semibold">{w.open_tasks}</td>
                  <td className={`text-right ${w.overdue ? "font-bold text-red-700" : ""}`}>{w.overdue}</td>
                  <td className={`text-right ${w.blocked ? "font-bold text-orange-700" : ""}`}>{w.blocked}</td>
                  <td className="text-right text-green-700">{w.done_tasks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

async function AllTasks({ sb, today, group, status }: { sb: SB; today: string; group: number | null; status: string }) {
  const [{ data: groups }, { data: tdata }] = await Promise.all([
    sb.from("work_groups").select("id, name").order("sort"),
    (() => {
      let q = sb.from("tasks").select(TASK_SELECT).order("created_at", { ascending: false }).limit(500);
      if (group) q = q.eq("group_id", group);
      return q;
    })(),
  ]);
  const all = ((tdata ?? []) as unknown as TaskRow[]).map((t) => ({ ...t, overall: overallStatus(t.task_assignees) }));
  const rows = all.filter((t) => status === "cancelled" ? t.cancelled : !t.cancelled && (status === "done" ? t.overall === "done" : status === "open" ? t.overall !== "done" : true));
  const href = (g: number | null, s: string) => `/tasks?t=all${g ? `&g=${g}` : ""}${s !== "open" ? `&s=${s}` : ""}`;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {[{ id: null, name: "ทุกฝ่าย" }, ...((groups ?? []) as { id: number; name: string }[])].map((g) => (
          <Link key={g.id ?? 0} href={href(g.id, status)} aria-current={g.id === group ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${g.id === group ? "bg-teal-700 text-white" : "border border-slate-300 bg-white"}`}>{g.id ? `ฝ่าย${g.name}` : g.name}</Link>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {[["open", "ยังไม่เสร็จ"], ["done", "เสร็จแล้ว"], ["any", "ทั้งหมด"], ["cancelled", "ยกเลิก"]].map(([id, label]) => (
          <Link key={id} href={href(group, id)} aria-current={id === status ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${id === status ? "bg-navy-700 text-white" : "border border-slate-300 bg-white"}`}>{label}</Link>
        ))}
      </div>
      {rows.length ? <TaskList items={rows.map(toItem)} today={today} showPeople /> : <EmptyState title="ไม่มีงานในหมวดนี้" />}
    </>
  );
}

function toItem(t: TaskRow & { overall: TaskStatus }): Item {
  const n = t.task_assignees.length;
  const done = t.task_assignees.filter((a) => a.status === "done").length;
  return {
    id: t.id, title: t.title, priority: t.priority, due: t.due_date, group: t.work_groups?.name, status: t.overall, cancelled: t.cancelled,
    progress: n ? Math.round(t.task_assignees.reduce((s, a) => s + a.progress, 0) / n) : 0,
    faces: t.task_assignees.map((a) => a.staff).filter((x): x is NonNullable<typeof x> => !!x),
    people: t.task_assignees.map((a) => a.staff ? `${a.staff.first_name}` : "").filter(Boolean).join(", ") + (n > 1 ? ` (เสร็จ ${done}/${n})` : ""),
  };
}

type Item = { id: string; title: string; priority: string; due: string | null; group?: string; status: TaskStatus; progress: number; people?: string; faces?: AvatarPerson[]; cancelled?: boolean };

function TaskList({ items, today, showPeople }: { items: Item[]; today: string; showPeople?: boolean }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((t) => {
        const d = dueInfo(t.due, today, t.status === "done");
        const st = TASK_STATUS[t.status];
        return (
          <li key={t.id}>
            <Link href={`/tasks/${t.id}`} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-[0_2px_12px_rgba(30,58,138,0.07)] hover:bg-slate-50">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {t.priority === "urgent" && <Badge tone="red">ด่วน</Badge>}
                  {t.cancelled && <Badge tone="gray">ยกเลิก</Badge>}
                  <span className="font-semibold">{t.title}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                  <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: st.bg, color: st.fg }}>{st.label}{t.status === "doing" ? ` ${t.progress}%` : ""}</span>
                  {!t.cancelled && <Badge tone={d.tone}>{d.text}</Badge>}
                  {t.due && <span>ส่ง {formatThaiDate(t.due)}</span>}
                  {t.group && <span>ฝ่าย{t.group}</span>}
                  {showPeople && t.people && <span>· {t.people}</span>}
                </div>
              </div>
              {showPeople && t.faces && t.faces.length > 0 && <span className="hidden sm:inline-flex"><AvatarStack people={t.faces} max={4} size="sm" /></span>}
              <CaretRight size={20} className="shrink-0 text-slate-400" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
