"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { withBase } from "@/lib/base-path";
import { pushToStaff } from "@/lib/saraban/push";
import { DriveSetupError, driveFolderId, getFileMeta, trashFile } from "@/lib/saraban/drive";
import { knownFolderId } from "@/lib/saraban/drive-folders";
import { MAX_UPLOAD_BYTES } from "@/lib/saraban/types";
import { WORK_KINDS, isWorkKind, workFolderSteps, type ImportItem, type LegacyMediaItem, type LegacyResearchItem } from "@/lib/work";
import type { TrainingImportItem } from "@/lib/training";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type WorkInput = {
  kind: string; year: number; term: number; learning_area: string; subject_code: string; title: string; grade_label: string; note: string;
  /** เฉพาะสื่อการเรียนรู้ */
  media_type?: string; media_url?: string;
  /** เฉพาะงานวิจัย */
  abstract?: string; tags?: string;
  /** เฉพาะรายงานการพัฒนาตนเอง (ประเภทกิจกรรมใช้ media_type) */
  start_date?: string; end_date?: string; hours?: string;
  doc_no?: string; organizer?: string; format?: string; location?: string; takeaways?: string; benefits?: string; evidence_url?: string;
};

const thai = (m: string | undefined, fallback: string) => (m && /[฀-๿]/.test(m) ? m : fallback);

/** ครูสร้าง (ร่าง) หรือแก้ไขรายละเอียดงาน — สื่อแบบลิงก์ถูกส่งให้ตรวจทันที (แจ้ง ผอ.) */
export async function saveWork(id: string | null, input: WorkInput): Promise<Result<{ id: string; status: string }>> {
  if (!id && !isWorkKind(input.kind)) return { ok: false, error: "ประเภทงานไม่ถูกต้อง" };
  const url = (input.media_url ?? "").trim();
  if (url && !/^https?:\/\/\S+$/i.test(url)) return { ok: false, error: "ลิงก์สื่อไม่ถูกต้อง (ต้องขึ้นต้นด้วย https://)" };
  const sb = await supabaseServer();
  const before = id ? (await sb.from("work_submissions").select("status").eq("id", id).maybeSingle()).data : null;
  const { data, error } = await sb.rpc("work_save", { p_id: id, p: { ...input, media_url: url } });
  if (error || typeof data !== "string") return { ok: false, error: thai(error?.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  const { data: after_ } = await sb.from("work_submissions").select("status, kind, title, staff_id").eq("id", data).maybeSingle();
  const was = (before?.status as string | undefined) ?? "draft";
  if (after_?.status === "pending" && (was === "draft" || was === "returned")) {
    notifyDirectors(sb, data, after_.staff_id as string, after_.kind as string, after_.title as string, was === "returned");
  }
  revalidatePath("/work");
  revalidatePath("/library");
  revalidatePath("/training");
  return { ok: true, id: data, status: (after_?.status as string) ?? "draft" };
}

/** แจ้ง ผอ. เมื่อมีงานส่งใหม่/ส่งงานที่แก้ไขแล้ว (ทำหลังตอบกลับผู้ใช้) */
function notifyDirectors(sb: Awaited<ReturnType<typeof supabaseServer>>, submissionId: string, staffId: string, kindId: string, title: string, resubmit: boolean) {
  after(async () => {
    const [{ data: dirs }, { data: me }] = await Promise.all([sb.rpc("task_director_ids"), sb.rpc("my_profile")]);
    const ids = ((dirs ?? []) as string[]).filter((d) => d !== staffId);
    if (!ids.length) return;
    const kind = isWorkKind(kindId) ? WORK_KINDS[kindId].label : "งาน";
    const who = (me as { first_name?: string } | null)?.first_name ?? "ครู";
    await pushToStaff(ids, {
      title: resubmit ? `${who} ส่ง${kind}ที่แก้ไขแล้ว` : `${who} ส่ง${kind}`,
      body: title, url: withBase(`/work/${submissionId}`),
    }).catch((e) => console.error("work push failed", (e as Error).message));
  });
}

/** หลังเบราว์เซอร์อัปโหลดเข้า Drive แล้ว: ตรวจว่าไฟล์เป็นของงานนี้จริง แล้วบันทึก (งานร่าง/ส่งคืน → รอตรวจ และแจ้ง ผอ.) */
export async function finalizeWorkUpload(submissionId: string, driveFileId: string): Promise<Result<{ fileId: string }>> {
  if (typeof submissionId !== "string" || typeof driveFileId !== "string" || !driveFileId) return { ok: false, error: "ข้อมูลไฟล์ไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const [{ data: staffId }, { data: allowed }, { data: before }] = await Promise.all([
    sb.rpc("my_staff_id"),
    sb.rpc("work_can_upload", { p_id: submissionId }),
    sb.from("work_submissions").select("status, kind, title, year, term").eq("id", submissionId).maybeSingle(),
  ]);
  if (typeof staffId !== "string") return { ok: false, error: "กรุณาเข้าสู่ระบบ" };
  if (allowed !== true || !before) return { ok: false, error: "ไม่มีสิทธิ์อัปโหลดไฟล์ของงานนี้" };

  let meta;
  const folders: string[] = [];
  try {
    const rootId = await driveFolderId();
    folders.push(rootId);
    // โฟลเดอร์ของงานนี้ (สร้างไว้ตอนเปิดการอัปโหลด) — ชื่อครูในขั้นสุดท้ายไม่มีผลกับ path
    if (isWorkKind(before.kind)) {
      const steps = workFolderSteps(before.year as number, before.term as number, before.kind, staffId, "-");
      const own = await knownFolderId(rootId, steps[steps.length - 1].path);
      if (own) folders.push(own);
    }
    meta = await getFileMeta(driveFileId);
  } catch (e) {
    if (e instanceof DriveSetupError) return { ok: false, error: e.message };
    return { ok: false, error: "ไม่พบไฟล์ที่อัปโหลด กรุณาอัปโหลดใหม่" };
  }
  const p = meta.appProperties;
  if (!meta.parents.some((p) => folders.includes(p)) || p.submissionId !== submissionId || p.kind !== "work" || p.uploader !== staffId) {
    return { ok: false, error: "ไฟล์ไม่ตรงกับงานนี้ กรุณาอัปโหลดใหม่" };
  }
  if (meta.size <= 0 || meta.size > MAX_UPLOAD_BYTES) return { ok: false, error: "ขนาดไฟล์ไม่ถูกต้อง (ต้องไม่เกิน 30 MB)" };

  const admin = supabaseAdmin();
  const shortName = meta.name.includes(" - ") ? meta.name.slice(meta.name.indexOf(" - ") + 3) : meta.name;
  const { data: fileId, error } = await admin.rpc("work_add_file", {
    p_id: submissionId, p_drive_file_id: meta.id, p_name: shortName, p_size: meta.size, p_actor: staffId,
  });
  if (error || typeof fileId !== "string") {
    console.error("work_add_file", error);
    return { ok: false, error: error?.code === "23505" ? "ไฟล์นี้บันทึกไว้แล้ว" : thai(error?.message, "บันทึกไฟล์ไม่สำเร็จ กรุณาลองใหม่") };
  }
  // ส่งงานใหม่/ส่งงานที่แก้ไขแล้ว: แจ้ง ผอ.
  if (before.status === "draft" || before.status === "returned") {
    notifyDirectors(sb, submissionId, staffId, before.kind as string, before.title as string, before.status === "returned");
  }
  revalidatePath("/work");
  return { ok: true, fileId };
}

/** ครูลบไฟล์ (ก่อนอนุมัติ) — ไฟล์ใน Drive ย้ายลงถังขยะ */
export async function removeWorkFile(fileId: string): Promise<Result> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("work_remove_file", { p_file: fileId });
  if (error) return { ok: false, error: thai(error.message, "ลบไฟล์ไม่สำเร็จ") };
  if (typeof data === "string" && data) after(() => trashFile(data).catch((e) => console.error("work trash", (e as Error).message)));
  revalidatePath("/work");
  return { ok: true };
}

/** ลบงาน (เจ้าของก่อนอนุมัติ หรือ ผอ.) */
export async function deleteWork(id: string): Promise<Result> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("work_delete", { p_id: id });
  if (error) return { ok: false, error: thai(error.message, "ลบไม่สำเร็จ") };
  const files = (data ?? []) as string[];
  if (files.length) after(async () => { for (const f of files) await trashFile(f).catch((e) => console.error("work trash", (e as Error).message)); });
  revalidatePath("/work");
  revalidatePath("/training");
  return { ok: true };
}

/** ผอ. บันทึกผลการตรวจ แล้วแจ้งครูเจ้าของงาน */
export async function reviewWork(id: string, status: "approved" | "returned" | "pending", review: { strength?: string; development?: string; suggestion?: string }): Promise<Result> {
  const sb = await supabaseServer();
  const { data: owner, error } = await sb.rpc("work_review", { p_id: id, p_status: status, p_review: review });
  if (error) return { ok: false, error: thai(error.message, "บันทึกผลไม่สำเร็จ") };
  if (typeof owner === "string" && status !== "pending") {
    const { data: w } = await sb.from("work_submissions").select("kind, title").eq("id", id).maybeSingle();
    const kind = w && isWorkKind(w.kind) ? WORK_KINDS[w.kind].label : "งาน";
    after(() => pushToStaff([owner], {
      title: status === "approved" ? `${kind}ได้รับการอนุมัติแล้ว` : `${kind}ถูกส่งคืนให้แก้ไข`,
      body: (w?.title as string) ?? "", url: withBase(`/work/${id}`),
    }).catch((e) => console.error("work push failed", (e as Error).message)));
  }
  revalidatePath("/work");
  revalidatePath("/library");
  revalidatePath("/research");
  revalidatePath("/training");
  return { ok: true };
}

/** นำเข้ารายงานการพัฒนาตนเองจาก 2 ระบบเดิม (ตัดรายการซ้ำที่เบราว์เซอร์แล้ว) */
export async function importTraining(items: TrainingImportItem[]): Promise<Result<{ inserted: number; updated: number }>> {
  if (!Array.isArray(items) || items.length > 500) return { ok: false, error: "ข้อมูลมากเกินไป (ครั้งละไม่เกิน 500 รายการ)" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("training_import", { p: items });
  if (error) return { ok: false, error: thai(error.message, "นำเข้าไม่สำเร็จ") };
  revalidatePath("/training");
  const r = data as { inserted: number; updated: number };
  return { ok: true, inserted: r.inserted, updated: r.updated };
}

/** นำเข้าข้อมูลจากระบบ GAS เดิม (ส่งทีละชุดจากเบราว์เซอร์) */
export async function importWork(items: ImportItem[]): Promise<Result<{ inserted: number; updated: number }>> {
  if (!Array.isArray(items) || items.length > 500) return { ok: false, error: "ข้อมูลมากเกินไป (ครั้งละไม่เกิน 500 รายการ)" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("work_import", { p: items });
  if (error) return { ok: false, error: thai(error.message, "นำเข้าไม่สำเร็จ") };
  revalidatePath("/work");
  const r = data as { inserted: number; updated: number };
  return { ok: true, inserted: r.inserted, updated: r.updated };
}

/** นำเข้าสื่อจากระบบคลังสื่อเดิม (ชีต Media) */
export async function importMedia(items: LegacyMediaItem[]): Promise<Result<{ inserted: number; updated: number }>> {
  if (!Array.isArray(items) || items.length > 500) return { ok: false, error: "ข้อมูลมากเกินไป (ครั้งละไม่เกิน 500 รายการ)" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("media_import", { p: items });
  if (error) return { ok: false, error: thai(error.message, "นำเข้าไม่สำเร็จ") };
  revalidatePath("/work");
  revalidatePath("/library");
  const r = data as { inserted: number; updated: number };
  return { ok: true, inserted: r.inserted, updated: r.updated };
}

/** นำเข้างานวิจัยจากระบบคลังวิจัยเดิม (ชีต Research) */
export async function importResearch(items: LegacyResearchItem[]): Promise<Result<{ inserted: number; updated: number }>> {
  if (!Array.isArray(items) || items.length > 500) return { ok: false, error: "ข้อมูลมากเกินไป (ครั้งละไม่เกิน 500 รายการ)" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("research_import", { p: items });
  if (error) return { ok: false, error: thai(error.message, "นำเข้าไม่สำเร็จ") };
  revalidatePath("/work");
  revalidatePath("/research");
  const r = data as { inserted: number; updated: number };
  return { ok: true, inserted: r.inserted, updated: r.updated };
}

/** ผอ./ผู้ดูแลระบบ พิจารณาคำขอดาวน์โหลดไฟล์วิจัย */
export async function decideResearchRequest(id: string, status: "approved" | "rejected" | "pending", reason: string): Promise<Result> {
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["approved", "rejected", "pending"].includes(status)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("research_request_decide", { p_id: id, p_status: status, p_reason: String(reason ?? "").slice(0, 500) });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ") };
  revalidatePath("/work/requests");
  revalidatePath("/");
  return { ok: true };
}
