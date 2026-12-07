"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { withBase } from "@/lib/base-path";
import { pushToStaff } from "@/lib/saraban/push";
import { DriveSetupError, driveFolderId, getFileMeta, trashFile } from "@/lib/saraban/drive";
import { knownFolderId } from "@/lib/saraban/drive-folders";
import { MAX_UPLOAD_BYTES } from "@/lib/saraban/types";
import { isRound, isSubStatus, ROUND_INFO, type ScoreInput } from "@/lib/pa";
import type { PaImportPayload } from "@/lib/pa-import";
import { paFolderSteps, paFormFolderSteps } from "./folders";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type SB = Awaited<ReturnType<typeof supabaseServer>>;

const thai = (m: string | undefined, fallback: string) => (m && /[฀-๿]/.test(m) ? m : fallback);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const okYear = (y: unknown): y is number => Number.isInteger(y) && (y as number) >= 2500 && (y as number) <= 2700;

function refresh(...extra: string[]) {
  revalidatePath("/pa");
  for (const p of extra) revalidatePath(p);
  revalidatePath("/");
}

/** แจ้งเตือนบนมือถือ (หลังตอบกลับผู้ใช้แล้ว) */
function notify(ids: (string | null | undefined)[], title: string, body: string, url: string, exclude?: string | null) {
  const to = [...new Set(ids.filter((x): x is string => Boolean(x) && x !== exclude))];
  if (!to.length) return;
  after(async () => {
    await pushToStaff(to, { title, body, url: withBase(url) }).catch((e) => console.error("pa push", (e as Error).message));
  });
}

async function myName(sb: SB) {
  const { data } = await sb.rpc("my_profile");
  const p = data as { id?: string; first_name?: string } | null;
  return { id: p?.id ?? null, first: p?.first_name ?? "ครู" };
}

async function staffIdOfSubmission(sb: SB, id: string) {
  const { data } = await sb.from("pa_submissions").select("staff_id, round, title").eq("id", id).maybeSingle();
  return data as { staff_id: string; round: string; title: string } | null;
}

// ---------------------------------------------------------------------
// ตั้งค่า
// ---------------------------------------------------------------------
export type SettingsInput = {
  is_current: boolean; is_open: boolean;
  pa1_mode: string; pa1_start: string; pa1_end: string;
  pa2_mode: string; pa2_start: string; pa2_end: string;
  pa3_mode: string; pa3_start: string; pa3_end: string;
};

export async function saveSettings(year: number, input: SettingsInput): Promise<Result> {
  if (!okYear(year)) return { ok: false, error: "ปีงบประมาณไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("pa_save_settings", { p_year: year, p: input });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  refresh("/pa/settings");
  return { ok: true };
}

export async function seedMembers(year: number): Promise<Result<{ n: number }>> {
  if (!okYear(year)) return { ok: false, error: "ปีงบประมาณไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("pa_seed_members", { p_year: year });
  if (error) return { ok: false, error: thai(error.message, "เพิ่มรายชื่อไม่สำเร็จ") };
  refresh("/pa/settings");
  return { ok: true, n: Number(data ?? 0) };
}

export async function saveMembers(year: number, list: { staff_id: string; evaluate: boolean; learning_area: string }[]): Promise<Result> {
  if (!okYear(year) || !Array.isArray(list) || list.some((m) => !UUID.test(m.staff_id))) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("pa_save_members", { p_year: year, p: list });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  refresh("/pa/settings");
  return { ok: true };
}

export async function saveExternal(input: { id?: number | null; name: string; position: string; organization: string; active: boolean }): Promise<Result<{ id: number }>> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("pa_save_external", { p: input });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  refresh("/pa/settings");
  return { ok: true, id: Number(data) };
}

export type CommitteeInput = Record<"1" | "2" | "3", { staff?: string; external?: number } | null>;

export async function saveCommittee(year: number, staffId: string, input: CommitteeInput): Promise<Result> {
  if (!okYear(year) || !UUID.test(staffId)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data: before } = await sb.from("pa_committees").select("slot, member_staff").eq("year", year).eq("staff_id", staffId);
  const { error } = await sb.rpc("pa_save_committee", { p_year: year, p_staff: staffId, p: input });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  // แจ้งกรรมการที่ได้รับแต่งตั้งใหม่
  const old = new Set(((before ?? []) as { member_staff: string | null }[]).map((b) => b.member_staff));
  const fresh = Object.values(input).map((v) => v?.staff).filter((x): x is string => Boolean(x) && !old.has(x!));
  if (fresh.length) {
    const { data: t } = await sb.from("staff").select("first_name").eq("id", staffId).maybeSingle();
    notify(fresh, "ได้รับแต่งตั้งเป็นกรรมการประเมิน วPA", `ผู้รับการประเมิน: ${(t as { first_name: string } | null)?.first_name ?? "ครู"} · ปีงบประมาณ ${year}`, "/pa?t=evaluate");
  }
  refresh("/pa/settings");
  return { ok: true };
}

// ---------------------------------------------------------------------
// ส่งงาน
// ---------------------------------------------------------------------
export type SubmitInput = { year: number; round: string; title: string; learning_area: string; external_url: string };

async function afterSubmit(sb: SB, input: SubmitInput, id: string) {
  const me = await myName(sb);
  const { data: admins } = await sb.rpc("pa_admin_ids");
  notify((admins ?? []) as string[], `${me.first} ส่ง ${input.round}`, `${input.title} · ปีงบประมาณ ${input.year}`, "/pa?t=review", me.id);
  refresh(`/pa/result/${input.year}/${me.id}`);
  return { ok: true as const, id };
}

/** ส่งงานแบบลิงก์อย่างเดียว */
export async function submitLink(input: SubmitInput): Promise<Result<{ id: string }>> {
  if (!okYear(input.year) || !isRound(input.round)) return { ok: false, error: "กรุณาเลือกปีและรอบการส่งงาน" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("pa_submit", { p: input });
  if (error || typeof data !== "string") return { ok: false, error: thai(error?.message, "ส่งงานไม่สำเร็จ กรุณาลองใหม่") };
  return afterSubmit(sb, input, data);
}

/** ตรวจไฟล์ที่เบราว์เซอร์อัปโหลดเข้า Drive แล้ว ว่าตรงกับผู้ใช้และโฟลเดอร์ */
async function verifyUpload(driveFileId: string, staffId: string, folderPath: string, target: "submission" | "form", extra: Record<string, string>) {
  let meta;
  try {
    const rootId = await driveFolderId();
    const folders = [rootId];
    const own = await knownFolderId(rootId, folderPath);
    if (own) folders.push(own);
    meta = await getFileMeta(driveFileId);
    const p = meta.appProperties;
    if (!meta.parents.some((x) => folders.includes(x)) || p.kind !== "pa" || p.target !== target || p.uploader !== staffId
      || Object.entries(extra).some(([k, v]) => p[k] !== v)) {
      return { error: "ไฟล์ไม่ตรงกับรายการนี้ กรุณาอัปโหลดใหม่" };
    }
  } catch (e) {
    if (e instanceof DriveSetupError) return { error: e.message };
    return { error: "ไม่พบไฟล์ที่อัปโหลด กรุณาอัปโหลดใหม่" };
  }
  if (meta.size <= 0 || meta.size > MAX_UPLOAD_BYTES) return { error: "ขนาดไฟล์ไม่ถูกต้อง (ต้องไม่เกิน 30 MB)" };
  const shortName = meta.name.includes(" - ") ? meta.name.slice(meta.name.indexOf(" - ") + 3) : meta.name;
  return { meta, shortName };
}

/** ส่งงานพร้อมไฟล์ (หลังเบราว์เซอร์อัปโหลดเข้า Drive) */
export async function submitWithFile(input: SubmitInput, driveFileId: string): Promise<Result<{ id: string }>> {
  if (!okYear(input.year) || !isRound(input.round) || typeof driveFileId !== "string" || !driveFileId) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data: staffId } = await sb.rpc("my_staff_id");
  if (typeof staffId !== "string") return { ok: false, error: "กรุณาเข้าสู่ระบบ" };
  const steps = paFolderSteps(input.year, staffId, "-");
  const v = await verifyUpload(driveFileId, staffId, steps[steps.length - 1].path, "submission", { year: String(input.year), round: input.round });
  if ("error" in v) return { ok: false, error: v.error as string };
  const { data, error } = await supabaseAdmin().rpc("pa_submit_core", {
    p_actor: staffId, p: { ...input, drive_file_id: v.meta.id, file_name: v.shortName, size: v.meta.size },
  });
  if (error || typeof data !== "string") {
    await trashFile(v.meta.id).catch(() => undefined);
    return { ok: false, error: error?.code === "23505" ? "ไฟล์นี้บันทึกไว้แล้ว" : thai(error?.message, "ส่งงานไม่สำเร็จ กรุณาลองใหม่") };
  }
  return afterSubmit(sb, input, data);
}

export async function deleteSubmission(id: string): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, error: "ไม่พบรายการ" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("pa_delete_submission", { p_id: id });
  if (error) return { ok: false, error: thai(error.message, "ลบไม่สำเร็จ กรุณาลองใหม่") };
  if (typeof data === "string" && data) after(async () => { await trashFile(data).catch((e) => console.error("pa trash", (e as Error).message)); });
  refresh();
  return { ok: true };
}

export async function reviewSubmission(id: string, status: string, note: string): Promise<Result> {
  if (!UUID.test(id) || !isSubStatus(status)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const info = await staffIdOfSubmission(sb, id);
  const { error } = await sb.rpc("pa_review_submission", { p_id: id, p_status: status, p_note: note });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  if (info && status !== "submitted") {
    notify([info.staff_id], status === "acknowledged" ? `${info.round} รับทราบแล้ว` : `${info.round} ถูกส่งกลับให้แก้ไข`,
      status === "returned" ? note : `${ROUND_INFO[info.round as "PA1"].title}: ${info.title}`, "/pa");
  }
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// ประเมิน
// ---------------------------------------------------------------------
export type ScoreSave = ScoreInput & { strengths: string; improvements: string; comments: string };

export async function saveScore(year: number, staffId: string, slot: number, input: ScoreSave): Promise<Result<{ n: number }>> {
  if (!okYear(year) || !UUID.test(staffId) || ![1, 2, 3].includes(slot)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("pa_save_score", { p_year: year, p_staff: staffId, p_slot: slot, p: input });
  if (error) return { ok: false, error: thai(error.message, "บันทึกคะแนนไม่สำเร็จ กรุณาลองใหม่") };
  const n = Number(data ?? 0);
  if (n === 3) {
    const [{ data: admins }, { data: t }] = await Promise.all([sb.rpc("pa_admin_ids"), sb.from("staff").select("first_name").eq("id", staffId).maybeSingle()]);
    const me = await myName(sb);
    notify((admins ?? []) as string[], "กรรมการประเมิน วPA ครบ 3 ท่าน", `${(t as { first_name: string } | null)?.first_name ?? "ครู"} · รอยืนยันผล`, `/pa/evaluate/${year}/${staffId}`, me.id);
  }
  refresh(`/pa/evaluate/${year}/${staffId}`);
  return { ok: true, n };
}

export async function deleteScore(year: number, staffId: string, slot: number): Promise<Result> {
  if (!okYear(year) || !UUID.test(staffId) || ![1, 2, 3].includes(slot)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("pa_delete_score", { p_year: year, p_staff: staffId, p_slot: slot });
  if (error) return { ok: false, error: thai(error.message, "ลบไม่สำเร็จ") };
  refresh(`/pa/evaluate/${year}/${staffId}`);
  return { ok: true };
}

export async function confirmResult(year: number, staffId: string, confirm: boolean): Promise<Result> {
  if (!okYear(year) || !UUID.test(staffId)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = confirm
    ? await sb.rpc("pa_confirm_result", { p_year: year, p_staff: staffId })
    : await sb.rpc("pa_unconfirm_result", { p_year: year, p_staff: staffId });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  if (confirm) notify([staffId], "ผลการประเมิน วPA ยืนยันแล้ว", `ปีงบประมาณ ${year} · เปิดดูผลและพิมพ์ใบสรุป PA3`, `/pa/result/${year}/${staffId}`);
  refresh(`/pa/evaluate/${year}/${staffId}`, `/pa/result/${year}/${staffId}`);
  return { ok: true };
}

export async function acknowledgeResult(year: number): Promise<Result> {
  if (!okYear(year)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("pa_acknowledge_result", { p_year: year });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  refresh();
  revalidatePath("/pa/result", "layout");
  return { ok: true };
}

// ---------------------------------------------------------------------
// แบบฟอร์มดาวน์โหลด
// ---------------------------------------------------------------------
export type FormInput = { title: string; description: string; external_url: string; sort: number };

export async function saveFormLink(input: FormInput): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("pa_save_form", { p: input });
  if (error) return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  refresh("/pa/settings");
  return { ok: true };
}

export async function saveFormFile(input: FormInput, driveFileId: string): Promise<Result> {
  const sb = await supabaseServer();
  const { data: staffId } = await sb.rpc("my_staff_id");
  if (typeof staffId !== "string") return { ok: false, error: "กรุณาเข้าสู่ระบบ" };
  const steps = paFormFolderSteps();
  const v = await verifyUpload(driveFileId, staffId, steps[steps.length - 1].path, "form", {});
  if ("error" in v) return { ok: false, error: v.error as string };
  const { error } = await supabaseAdmin().rpc("pa_save_form_core", { p_actor: staffId, p: { ...input, drive_file_id: v.meta.id, file_name: v.shortName } });
  if (error) {
    await trashFile(v.meta.id).catch(() => undefined);
    return { ok: false, error: thai(error.message, "บันทึกไม่สำเร็จ กรุณาลองใหม่") };
  }
  refresh("/pa/settings");
  return { ok: true };
}

export async function deleteForm(id: number): Promise<Result> {
  if (!Number.isInteger(id)) return { ok: false, error: "ไม่พบรายการ" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("pa_delete_form", { p_id: id });
  if (error) return { ok: false, error: thai(error.message, "ลบไม่สำเร็จ") };
  if (typeof data === "string" && data) after(async () => { await trashFile(data).catch(() => undefined); });
  refresh("/pa/settings");
  return { ok: true };
}

// ---------------------------------------------------------------------
// นำเข้าจากระบบเดิม
// ---------------------------------------------------------------------
export async function importLegacy(payload: PaImportPayload): Promise<Result<{ submissions: number; evaluations: number; members: number }>> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("pa_import", { p: payload });
  if (error) return { ok: false, error: thai(error.message, "นำเข้าไม่สำเร็จ กรุณาลองใหม่") };
  const r = data as { submissions: number; evaluations: number; members: number };
  refresh("/pa/settings");
  return { ok: true, ...r };
}
