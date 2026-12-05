"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { withBase } from "@/lib/base-path";
import { pushToStaff } from "@/lib/saraban/push";

type Result = { ok: true; id?: string } | { ok: false; error: string };
export type TaskInput = { id: string | null; title: string; detail: string; group: number | null; priority: string; due: string | null; staff: string[]; sourceBook?: string | null };

/** ผอ. บันทึกงาน แล้วแจ้งเตือนบนมือถือเฉพาะผู้รับผิดชอบที่เพิ่มใหม่ */
export async function saveTask(input: TaskInput): Promise<Result> {
  return storeTask(input, true);
}

/** ผอ. เกษียนหนังสือแล้วสร้างงานติดตามจากหนังสือนั้น (ผู้รับได้แจ้งเตือนจากสารบรรณแล้ว จึงไม่แจ้งซ้ำ) */
export async function taskFromBook(bookId: string, due: string | null, staff: string[], note: string): Promise<Result> {
  const sb = await supabaseServer();
  const { data: b } = await sb.from("saraban_books").select("receive_no, subject, secret, urgency").eq("id", bookId).maybeSingle();
  if (!b) return { ok: false, error: "ไม่พบหนังสือ" };
  const title = (b.secret ? `หนังสือลับ รับที่ ${b.receive_no}` : `${b.subject}`).slice(0, 200);
  return storeTask({ id: null, title, detail: note, group: null, priority: Number(b.urgency) >= 2 ? "urgent" : "normal", due, staff, sourceBook: bookId }, false);
}

async function storeTask(input: TaskInput, notify: boolean): Promise<Result> {
  if (!input.title.trim()) return { ok: false, error: "กรุณาใส่ชื่องาน" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("save_task", {
    p_id: input.id, p_title: input.title, p_detail: input.detail, p_group: input.group, p_priority: input.priority,
    p_due: input.due || null, p_staff: input.staff, p_source_book: input.sourceBook ?? null,
  });
  if (error) return { ok: false, error: error.message };
  const res = data as { id: string; new_staff: string[] };
  if (notify && res.new_staff?.length) {
    const due = input.due ? ` · ส่ง ${new Date(input.due + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short" })}` : "";
    after(() => pushToStaff(res.new_staff, { title: input.priority === "urgent" ? "งานด่วนจาก ผอ." : "งานใหม่จาก ผอ.", body: input.title.trim() + due, url: withBase(`/tasks/${res.id}`) })
      .catch((e) => console.error("task push failed", (e as Error).message)));
  }
  revalidatePath("/tasks");
  return { ok: true, id: res.id };
}

/** ผู้รับผิดชอบรายงานความคืบหน้า (ติดปัญหา/เสร็จ แจ้ง ผอ.) */
export async function reportTask(taskId: string, status: string, progress: number, note: string, files: string[]): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("report_task", { p_task: taskId, p_status: status, p_progress: Math.round(progress), p_note: note.trim() || null, p_files: files });
  if (error) return { ok: false, error: error.message };
  if (status === "blocked" || status === "done") {
    const [{ data: t }, { data: dirs }, { data: me }] = await Promise.all([
      sb.from("tasks").select("title, created_by").eq("id", taskId).maybeSingle(),
      sb.rpc("task_director_ids"),
      sb.rpc("my_profile"),
    ]);
    const ids = [...new Set([...(((dirs ?? []) as string[])), ...(t?.created_by ? [t.created_by as string] : [])])].filter((id) => id !== (me as { id?: string } | null)?.id);
    if (t && ids.length) {
      const who = me ? `${(me as { first_name: string }).first_name}` : "ครู";
      after(() => pushToStaff(ids, { title: status === "done" ? `${who} ทำงานเสร็จแล้ว` : `${who} แจ้งติดปัญหา`, body: t.title as string, url: withBase(`/tasks/${taskId}`) })
        .catch((e) => console.error("task push failed", (e as Error).message)));
    }
  }
  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks");
  return { ok: true };
}

export async function commentTask(taskId: string, note: string): Promise<Result> {
  if (!note.trim()) return { ok: false, error: "กรุณาพิมพ์ข้อความ" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("comment_task", { p_task: taskId, p_note: note.trim() });
  if (error) return { ok: false, error: error.message };
  // แจ้งผู้เกี่ยวข้องคนอื่นในงาน (ผู้รับผิดชอบ + ผอ.)
  const [{ data: t }, { data: as }, { data: dirs }, { data: me }] = await Promise.all([
    sb.from("tasks").select("title").eq("id", taskId).maybeSingle(),
    sb.from("task_assignees").select("staff_id").eq("task_id", taskId),
    sb.rpc("task_director_ids"),
    sb.rpc("my_profile"),
  ]);
  const myId = (me as { id?: string } | null)?.id;
  const ids = [...new Set([...(as ?? []).map((a) => a.staff_id as string), ...((dirs ?? []) as string[])])].filter((id) => id !== myId);
  if (t && ids.length) {
    after(() => pushToStaff(ids, { title: `ความเห็นใหม่: ${t.title as string}`, body: note.trim().slice(0, 120), url: withBase(`/tasks/${taskId}`) })
      .catch((e) => console.error("task push failed", (e as Error).message)));
  }
  revalidatePath(`/tasks/${taskId}`);
  return { ok: true };
}

export async function cancelTask(taskId: string, cancel: boolean): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("cancel_task", { p_id: taskId, p_cancel: cancel });
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks");
  return { ok: true };
}
