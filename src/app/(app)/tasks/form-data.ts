import { supabaseServer } from "@/lib/supabase/server";
import type { GroupOpt, StaffOpt } from "./task-form";

/** รายชื่อครูที่ยังปฏิบัติงาน และฝ่ายพร้อมหัวหน้าฝ่าย สำหรับฟอร์มมอบหมายงาน */
export async function taskFormData(): Promise<{ staff: StaffOpt[]; groups: GroupOpt[] }> {
  const sb = await supabaseServer();
  const [{ data: s }, { data: g }] = await Promise.all([
    sb.from("staff").select("id, prefix, first_name, last_name").eq("active", true).order("first_name"),
    sb.from("work_groups").select("id, name, head_staff_id").order("sort"),
  ]);
  return {
    staff: (s ?? []).map((r) => ({ id: r.id as string, name: `${r.prefix ?? ""}${r.first_name} ${r.last_name}` })),
    groups: (g ?? []).map((r) => ({ id: r.id as number, name: r.name as string, head: (r.head_staff_id as string | null) ?? null })),
  };
}
