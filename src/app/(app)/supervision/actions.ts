"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { withBase } from "@/lib/base-path";
import { pushToStaff } from "@/lib/saraban/push";
import { DriveSetupError, driveFolderId, getFileMeta, trashFile } from "@/lib/saraban/drive";
import { knownFolderId } from "@/lib/saraban/drive-folders";
import { MAX_UPLOAD_BYTES } from "@/lib/saraban/types";
import { isSupFileKind } from "@/lib/supervision";
import type { SupLegacyItem } from "@/lib/supervision-import";
import { supFolderSteps } from "./folders";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type SB = Awaited<ReturnType<typeof supabaseServer>>;

const thai = (m: string | undefined, fallback: string) => (m && /[฀-๿]/.test(m) ? m : fallback);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function refresh(id?: string) {
  revalidatePath("/supervision");
  if (id) revalidatePath(`/supervision/${id}`);
  revalidatePath("/");
}

/** แจ้งเตือนบนมือถือ (หลังตอบกลับผู้ใช้แล้ว) */
function notify(ids: (string | null | undefined)[], title: string, body: string, bookingId: string, exclude?: string | null) {
  const to = [...new Set(ids.filter((x): x is string => Boolean(x) && x !== exclude))];
  if (!to.length) return;
  after(async () => {
    await pushToStaff(to, { title, body, url: withBase(`/supervision/${bookingId}`) }).catch((e) => console.error("supervision push", (e as Error).message));
  });
}

async function bookingInfo(sb: SB, id: string) {
  const { data } = await sb.from("supervision_bookings")
    .select("id, staff_id, supervisor_id, obs_date, subject_label, room_label, teacher:staff!supervision_bookings_staff_id_fkey(first_name)")
    .eq("id", id).maybeSingle();
  return data as unknown as { id: string; staff_id: string; supervisor_id: string | null; obs_date: string; subject_label: string; room_label: string; teacher: { first_name: string } | null } | null;
}

const dateTH = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });

export type BookingInput = {
  staff_id?: string; obs_date: string; period: string; start_time?: string; end_time?: string;
  classroom_id?: string; room_label: string; subject_id?: string; subject_label: string; learning_area?: string; topic?: string;
  supervisor_id?: string; admin_note?: string;
};

/** จอง/แก้ไขการจอง — ใหม่: แจ้งผู้ประสานงาน · ผู้ประสานงานเลือกผู้นิเทศ: แจ้งครูและผู้นิเทศ */
export async function saveBooking(id: string | null, input: BookingInput): Promise<Result<{ id: string }>> {
  const sb = await supabaseServer();
  const [{ data: me }, before] = await Promise.all([sb.rpc("my_staff_id"), id ? bookingInfo(sb, id) : Promise.resolve(null)]);
  const { data, error } = await sb.rpc("sup_save_booking", { p_id: id, p: input });
  if (error || typeof data !== "string") return { ok: false, error: thai(error?.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  const b = await bookingInfo(sb, data);
  if (b) {
    const when = `${b.subject_label} ${b.room_label} · ${dateTH(b.obs_date)}`;
    if (b.supervisor_id && b.supervisor_id !== before?.supervisor_id) {
      notify([b.staff_id], "การจองนิเทศได้รับอนุมัติ", when, data, me as string);
      notify([b.supervisor_id], `ได้รับมอบหมายนิเทศ ${b.teacher?.first_name ?? "ครู"}`, when, data, me as string);
    } else if (!b.supervisor_id && b.staff_id === me) {
      const { data: coords } = await sb.rpc("sup_coordinator_ids");
      notify((coords ?? []) as string[], id ? `${b.teacher?.first_name ?? "ครู"} แก้ไขการจองนิเทศ` : `${b.teacher?.first_name ?? "ครู"} จองนิเทศ`, when, data, me as string);
    }
  }
  refresh(data);
  return { ok: true, id: data };
}

/** ผู้ประสานงาน: อนุมัติ + มอบหมาย / เปลี่ยนผู้นิเทศ / ส่งกลับ */
export async function decideBooking(id: string, approve: boolean, supervisorId: string | null, note: string): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, error: "ไม่พบรายการ" };
  const sb = await supabaseServer();
  const [{ data: me }, before] = await Promise.all([sb.rpc("my_staff_id"), bookingInfo(sb, id)]);
  const { error } = await sb.rpc("sup_decide", { p_id: id, p_approve: approve, p_supervisor: approve ? supervisorId : null, p_note: note });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  if (before) {
    const when = `${before.subject_label} ${before.room_label} · ${dateTH(before.obs_date)}`;
    if (approve) {
      if (before.supervisor_id !== supervisorId) {
        notify([before.staff_id], before.supervisor_id ? "เปลี่ยนผู้นิเทศ" : "การจองนิเทศได้รับอนุมัติ", when, id, me as string);
        notify([supervisorId], `ได้รับมอบหมายนิเทศ ${before.teacher?.first_name ?? "ครู"}`, when, id, me as string);
      }
    } else {
      notify([before.staff_id], "การจองนิเทศถูกส่งกลับให้แก้ไข", note, id, me as string);
    }
  }
  refresh(id);
  return { ok: true };
}

export async function cancelBooking(id: string, note: string): Promise<Result> {
  const sb = await supabaseServer();
  const [{ data: me }, before] = await Promise.all([sb.rpc("my_staff_id"), bookingInfo(sb, id)]);
  const { error } = await sb.rpc("sup_cancel", { p_id: id, p_note: note });
  if (error) return { ok: false, error: thai(error.message, "ยกเลิกไม่สำเร็จ") };
  if (before) notify([before.staff_id, before.supervisor_id], "ยกเลิกการนิเทศ", `${before.subject_label} ${before.room_label} · ${dateTH(before.obs_date)}`, id, me as string);
  refresh(id);
  return { ok: true };
}

export async function deleteBooking(id: string): Promise<Result> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("sup_delete", { p_id: id });
  if (error) return { ok: false, error: thai(error.message, "ลบไม่สำเร็จ") };
  const files = ((data ?? []) as string[]).filter(Boolean);
  if (files.length) after(async () => { for (const f of files) await trashFile(f).catch(() => undefined); });
  refresh();
  return { ok: true };
}

/** ครูบันทึกลิงก์คลิป/แผนจากคลัง/หมายเหตุ — มีแผนแล้วส่งให้ผู้นิเทศตรวจ */
export async function saveDocs(id: string, input: { video_url: string; plan_work_id: string; doc_note: string }): Promise<Result> {
  const sb = await supabaseServer();
  const before = await sb.from("supervision_bookings").select("doc_status, supervisor_id").eq("id", id).maybeSingle();
  const { error } = await sb.rpc("sup_save_docs", { p_id: id, p: input });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ") };
  await docsSubmittedNotify(sb, id, before.data?.doc_status as string | null);
  refresh(id);
  return { ok: true };
}

async function docsSubmittedNotify(sb: SB, id: string, was: string | null | undefined) {
  const { data } = await sb.from("supervision_bookings").select("doc_status").eq("id", id).maybeSingle();
  if (data?.doc_status === "pending" && was !== "pending") {
    const b = await bookingInfo(sb, id);
    if (b) notify([b.supervisor_id], `${b.teacher?.first_name ?? "ครู"} ส่งเอกสารประกอบการนิเทศ${was === "revision" ? "ที่แก้ไขแล้ว" : ""}`, `${b.subject_label} ${b.room_label} · ${dateTH(b.obs_date)}`, id, b.staff_id);
  }
}

/** หลังเบราว์เซอร์อัปโหลดเข้า Drive แล้ว: ตรวจว่าไฟล์เป็นของรายการนี้จริง แล้วบันทึก */
export async function finalizeSupUpload(bookingId: string, kind: string, driveFileId: string): Promise<Result<{ fileId: string }>> {
  if (!UUID.test(bookingId) || !isSupFileKind(kind) || typeof driveFileId !== "string" || !driveFileId) return { ok: false, error: "ข้อมูลไฟล์ไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const [{ data: staffId }, { data: allowed }, { data: before }] = await Promise.all([
    sb.rpc("my_staff_id"),
    sb.rpc("sup_can_upload", { p_id: bookingId, p_kind: kind }),
    sb.from("supervision_bookings").select("year, term, doc_status").eq("id", bookingId).maybeSingle(),
  ]);
  if (typeof staffId !== "string") return { ok: false, error: "กรุณาเข้าสู่ระบบ" };
  if (allowed !== true || !before) return { ok: false, error: "ไม่มีสิทธิ์อัปโหลดไฟล์ของรายการนี้" };

  let meta;
  const folders: string[] = [];
  try {
    const rootId = await driveFolderId();
    folders.push(rootId);
    const steps = supFolderSteps(before.year as number, before.term as number, staffId, "-");
    const own = await knownFolderId(rootId, steps[steps.length - 1].path);
    if (own) folders.push(own);
    meta = await getFileMeta(driveFileId);
  } catch (e) {
    if (e instanceof DriveSetupError) return { ok: false, error: e.message };
    return { ok: false, error: "ไม่พบไฟล์ที่อัปโหลด กรุณาอัปโหลดใหม่" };
  }
  const p = meta.appProperties;
  if (!meta.parents.some((x) => folders.includes(x)) || p.bookingId !== bookingId || p.kind !== "supervision" || p.fileKind !== kind || p.uploader !== staffId) {
    return { ok: false, error: "ไฟล์ไม่ตรงกับรายการนี้ กรุณาอัปโหลดใหม่" };
  }
  if (meta.size <= 0 || meta.size > MAX_UPLOAD_BYTES) return { ok: false, error: "ขนาดไฟล์ไม่ถูกต้อง (ต้องไม่เกิน 30 MB)" };

  const shortName = meta.name.includes(" - ") ? meta.name.slice(meta.name.indexOf(" - ") + 3) : meta.name;
  const { data: fileId, error } = await supabaseAdmin().rpc("sup_add_file", {
    p_id: bookingId, p_kind: kind, p_drive_file_id: meta.id, p_name: shortName, p_size: meta.size, p_actor: staffId,
  });
  if (error || typeof fileId !== "string") {
    console.error("sup_add_file", error);
    await trashFile(meta.id).catch(() => undefined);
    return { ok: false, error: error?.code === "23505" ? "ไฟล์นี้บันทึกไว้แล้ว" : thai(error?.message, "บันทึกไฟล์ไม่สำเร็จ กรุณาลองใหม่") };
  }
  if (kind !== "photo") await docsSubmittedNotify(sb, bookingId, before.doc_status as string | null);
  refresh(bookingId);
  return { ok: true, fileId };
}

export async function removeSupFile(fileId: string, bookingId: string): Promise<Result> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("sup_remove_file", { p_file: fileId });
  if (error) return { ok: false, error: thai(error.message, "ลบไฟล์ไม่สำเร็จ") };
  if (typeof data === "string" && data) after(async () => { await trashFile(data).catch(() => undefined); });
  refresh(bookingId);
  return { ok: true };
}

export async function reviewDocs(id: string, pass: boolean, note: string): Promise<Result> {
  const sb = await supabaseServer();
  const { data: me } = await sb.rpc("my_staff_id");
  const { data, error } = await sb.rpc("sup_review_docs", { p_id: id, p_pass: pass, p_note: note });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ") };
  const b = await bookingInfo(sb, id);
  notify([data as string], pass ? "เอกสารประกอบการนิเทศผ่านการตรวจ" : "ผู้นิเทศให้แก้ไขเอกสารประกอบการนิเทศ", pass ? `${b?.subject_label ?? ""} ${b?.room_label ?? ""}` : note, id, me as string);
  refresh(id);
  return { ok: true };
}

export async function saveEvaluation(id: string, input: { scores: Record<string, number>; strengths: string; improvements: string; suggestions: string }, publish: boolean): Promise<Result> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("sup_save_evaluation", { p_id: id, p: input, p_publish: publish });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  if (publish) {
    const b = await bookingInfo(sb, id);
    notify([data as string], "ประกาศผลการนิเทศแล้ว", `${b?.subject_label ?? ""} ${b?.room_label ?? ""} — เปิดดูผลและกดรับทราบ`, id);
  }
  refresh(id);
  return { ok: true };
}

export async function unpublishEvaluation(id: string, note: string): Promise<Result> {
  const sb = await supabaseServer();
  const { data: me } = await sb.rpc("my_staff_id");
  const { error } = await sb.rpc("sup_unpublish", { p_id: id, p_note: note });
  if (error) return { ok: false, error: thai(error.message, "ไม่สำเร็จ") };
  const b = await bookingInfo(sb, id);
  if (b) notify([b.supervisor_id], "ยกเลิกการประกาศผลนิเทศ — กรุณาแก้ไขแล้วประกาศใหม่", note, id, me as string);
  refresh(id);
  return { ok: true };
}

export async function acknowledge(id: string, note: string): Promise<Result> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("sup_acknowledge", { p_id: id, p_note: note });
  if (error) return { ok: false, error: thai(error.message, "ไม่สำเร็จ") };
  const b = await bookingInfo(sb, id);
  notify([data as string], `${b?.teacher?.first_name ?? "ครู"} รับทราบผลการนิเทศแล้ว`, note || `${b?.subject_label ?? ""} ${b?.room_label ?? ""}`, id);
  refresh(id);
  return { ok: true };
}

// ---------------- ตั้งค่า ----------------
export async function saveForm(id: number | null, input: { name: string; items: { topic: string; subs: string[] }[]; excellent: number; very_good: number; good: number }): Promise<Result<{ id: number }>> {
  if (!input.name?.trim()) return { ok: false, error: "กรุณาตั้งชื่อแบบประเมิน" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("sup_save_form", { p_id: id, p: input });
  if (error || typeof data !== "number") {
    return { ok: false, error: error?.code === "23505" ? "ชื่อแบบประเมินซ้ำกับที่มีอยู่" : error?.code === "23514" ? "เกณฑ์ระดับไม่ถูกต้อง (ดีเยี่ยม > ดีมาก > ดี)" : thai(error?.message, "บันทึกไม่สำเร็จ") };
  }
  revalidatePath("/supervision/settings");
  return { ok: true, id: data };
}

export async function activateForm(id: number): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("sup_activate_form", { p_id: id });
  if (error) return { ok: false, error: thai(error.message, "ไม่สำเร็จ") };
  revalidatePath("/supervision/settings");
  return { ok: true };
}

export async function deleteForm(id: number): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("sup_delete_form", { p_id: id });
  if (error) return { ok: false, error: thai(error.message, "ลบไม่สำเร็จ") };
  revalidatePath("/supervision/settings");
  return { ok: true };
}

export async function setSupervisors(year: number, list: { staff_id: string; duty: string }[]): Promise<Result<{ n: number }>> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("sup_set_supervisors", { p_year: year, p: list });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ") };
  revalidatePath("/supervision/settings");
  revalidatePath("/supervision");
  return { ok: true, n: Number(data) };
}

// ---------------------------------------------------------------------
// นำเข้าจากระบบเดิม (ส่งทีละชุดจากเบราว์เซอร์)
// ---------------------------------------------------------------------
export type SupImportPayload = Omit<SupLegacyItem, "owner" | "teacher_code" | "source" | "supervisor_name"> & { staff_id: string; supervisor_id: string | null };

export async function importSupervision(items: SupImportPayload[]): Promise<Result<{ inserted: number; updated: number; kept: number; evaluations: number; files: number; skipped: number }>> {
  if (!Array.isArray(items) || items.length > 200) return { ok: false, error: "ข้อมูลมากเกินไป (ครั้งละไม่เกิน 200 รายการ)" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("sup_import", { p: items });
  if (error) return { ok: false, error: thai(error.message, "นำเข้าไม่สำเร็จ") };
  refresh();
  const r = data as { inserted: number; updated: number; kept: number; evaluations: number; files: number; skipped: number };
  return { ok: true, ...r };
}
