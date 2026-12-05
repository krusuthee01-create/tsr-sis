import { notFound, redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { TaskForm } from "../../task-form";
import { taskFormData } from "../../form-data";

export const metadata = { title: "แก้ไขงาน" };

export default async function EditTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getProfile();
  if (profile?.saraban_role !== "director") redirect(`/tasks/${id}`);
  const sb = await supabaseServer();
  const { data: t } = await sb.from("tasks").select("id, title, detail, group_id, priority, due_date, source_book_id, task_assignees(staff_id)").eq("id", id).maybeSingle();
  if (!t) notFound();
  const { staff, groups } = await taskFormData();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="แก้ไขงาน" module="tasks" back={`/tasks/${id}`} help="tasks" />
      <Card>
        <TaskForm staff={staff} groups={groups} initial={{
          id: t.id, title: t.title, detail: t.detail ?? "", group: t.group_id, priority: t.priority, due: t.due_date,
          staff: (t.task_assignees as { staff_id: string }[]).map((a) => a.staff_id), sourceBook: t.source_book_id,
        }} />
      </Card>
    </div>
  );
}
