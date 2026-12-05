import { redirect } from "next/navigation";
import { getProfile } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { TaskForm } from "../task-form";
import { taskFormData } from "../form-data";

export const metadata = { title: "มอบหมายงาน" };

export default async function NewTaskPage() {
  const profile = await getProfile();
  if (profile?.saraban_role !== "director") redirect("/tasks");
  const { staff, groups } = await taskFormData();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="มอบหมายงาน" module="tasks" back="/tasks" help="tasks" />
      <Card><TaskForm staff={staff} groups={groups} initial={{ id: null, title: "", detail: "", group: null, priority: "normal", due: null, staff: [] }} /></Card>
    </div>
  );
}
