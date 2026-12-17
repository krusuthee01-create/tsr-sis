import Link from "next/link";
import { StaffAvatar } from "@/components/staff-avatar";
import { notFound } from "next/navigation";
import { PencilSimple, Paperclip, Tray } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, LinkButton, SectionTitle } from "@/components/ui";
import { formatThaiDate, formatThaiDateTime, todayISO } from "@/lib/thai-date";
import { TASK_STATUS, dueInfo, overallStatus, type TaskStatus } from "@/lib/tasks";
import { ReportForm, CommentForm, CancelButton } from "./task-actions";

export const metadata = { title: "รายละเอียดงาน" };

type Person = { prefix: string | null; first_name: string; last_name: string } | null;
const nameOf = (p: Person) => (p ? `${p.prefix ?? ""}${p.first_name} ${p.last_name}` : "—");

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [profile, sb] = await Promise.all([getProfile(), supabaseServer()]);
  const { data: t } = await sb.from("tasks")
    .select("id, title, detail, priority, due_date, cancelled, created_at, source_book_id, work_groups(name), creator:staff!tasks_created_by_fkey(prefix, first_name, last_name), task_assignees(staff_id, status, progress, done_at, staff(id, prefix, first_name, last_name, photo_file_id))")
    .eq("id", id).maybeSingle();
  if (!t) notFound();
  const { data: ups } = await sb.from("task_updates").select("id, staff_id, status, progress, note, files, created_at, staff(prefix, first_name, last_name)").eq("task_id", id).order("created_at");
  const assignees = (t.task_assignees ?? []) as unknown as { staff_id: string; status: TaskStatus; progress: number; done_at: string | null; staff: Person }[];
  const updates = (ups ?? []) as unknown as { id: string; staff_id: string; status: TaskStatus | null; progress: number | null; note: string | null; files: string[]; created_at: string; staff: Person }[];
  const allFiles = updates.flatMap((u) => u.files);
  const signed = new Map<string, string>();
  if (allFiles.length) {
    const { data } = await sb.storage.from("work-files").createSignedUrls(allFiles, 3600);
    for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl);
  }
  const today = todayISO();
  const isDirector = profile?.saraban_role === "director";
  const mine = assignees.find((a) => a.staff_id === profile?.id);
  const overall = overallStatus(assignees);
  const due = dueInfo(t.due_date, today, overall === "done");
  const group = (t.work_groups as unknown as { name: string } | null)?.name;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader title={t.title} module="tasks" back="/tasks" help="tasks"
        subtitle={<>{group ? `ฝ่าย${group} · ` : ""}มอบหมายโดย {nameOf(t.creator as unknown as Person)} · {formatThaiDate(t.created_at.slice(0, 10))}</>}
        actions={isDirector && !t.cancelled ? <LinkButton href={`/tasks/${id}/edit`} variant="secondary"><PencilSimple size={20} weight="bold" /> แก้ไข</LinkButton> : undefined} />

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {t.cancelled && <Badge tone="gray">ยกเลิกแล้ว</Badge>}
          {t.priority === "urgent" && <Badge tone="red">ด่วน</Badge>}
          <span className="rounded-full px-2.5 py-0.5 text-xs font-bold" style={{ background: TASK_STATUS[overall].bg, color: TASK_STATUS[overall].fg }}>{TASK_STATUS[overall].label}</span>
          {!t.cancelled && <Badge tone={due.tone}>{due.text}</Badge>}
          {t.due_date && <span className="text-sm text-muted">กำหนดส่ง {formatThaiDate(t.due_date, "long")}</span>}
        </div>
        {t.detail && <p className="whitespace-pre-wrap">{t.detail}</p>}
        {t.source_book_id && (
          <Link href={`/saraban/book/${t.source_book_id}`} className="inline-flex items-center gap-2 font-semibold text-navy-700 underline"><Tray size={18} /> เปิดหนังสือต้นเรื่องในสารบรรณ</Link>
        )}
      </Card>

      <Card>
        <SectionTitle>ผู้รับผิดชอบ ({assignees.length})</SectionTitle>
        <ul className="flex flex-col gap-2">
          {assignees.map((a) => (
            <li key={a.staff_id} className="flex flex-wrap items-center gap-2">
              <span className="flex min-w-40 flex-1 items-center gap-2"><StaffAvatar person={a.staff} size="sm" />{nameOf(a.staff)}{a.staff_id === profile?.id ? " (ท่าน)" : ""}</span>
              <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100" aria-hidden><div className="h-full bg-teal-600" style={{ width: `${a.progress}%` }} /></div>
              <span className="w-10 text-right text-sm">{a.progress}%</span>
              <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: TASK_STATUS[a.status].bg, color: TASK_STATUS[a.status].fg }}>{TASK_STATUS[a.status].label}</span>
            </li>
          ))}
        </ul>
      </Card>

      {mine && !t.cancelled && (
        <Card>
          <SectionTitle>รายงานความคืบหน้า</SectionTitle>
          <ReportForm taskId={id} staffId={mine.staff_id} status={mine.status} progress={mine.progress} />
        </Card>
      )}

      <Card>
        <SectionTitle>ความเคลื่อนไหว</SectionTitle>
        {updates.length === 0 && <p className="text-muted">ยังไม่มีการรายงาน</p>}
        <ol className="flex flex-col gap-3">
          {updates.map((u) => (
            <li key={u.id} className="border-l-4 pl-3" style={{ borderColor: u.status ? TASK_STATUS[u.status].fg : "#CBD5E1" }}>
              <p className="text-sm text-muted">{nameOf(u.staff)} · {formatThaiDateTime(u.created_at)}</p>
              {u.status && <p className="font-semibold">{TASK_STATUS[u.status].label}{u.status === "doing" && u.progress != null ? ` ${u.progress}%` : ""}</p>}
              {u.note && <p className="whitespace-pre-wrap">{u.note}</p>}
              {u.files.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-2">
                  {u.files.map((f) => signed.get(f) ? (
                    <a key={f} href={signed.get(f)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-sm font-semibold text-navy-700"><Paperclip size={16} /> {f.split("/").pop()?.replace(/^\d+-/, "")}</a>
                  ) : null)}
                </div>
              )}
            </li>
          ))}
        </ol>
        {(isDirector || mine) && <div className="mt-4"><CommentForm taskId={id} /></div>}
      </Card>

      {isDirector && <CancelButton taskId={id} cancelled={t.cancelled} />}
    </div>
  );
}
