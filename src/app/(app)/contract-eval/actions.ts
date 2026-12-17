"use server";
// ประเมินครูอัตราจ้าง: ทุกการเขียนเรียก RPC (ตรวจสิทธิ์และสถานะในฐานข้อมูล) แล้วแจ้งเตือนผู้เกี่ยวข้อง
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { withBase } from "@/lib/base-path";
import { pushToStaff } from "@/lib/saraban/push";
import { DriveSetupError, driveFolderId, getFileMeta, trashFile } from "@/lib/saraban/drive";
import { knownFolderId } from "@/lib/saraban/drive-folders";
import { MAX_UPLOAD_BYTES } from "@/lib/saraban/types";
import { formErrors, isRecommendation, isRoundStatus, type CtForm, type SelfData } from "@/lib/contract-eval";
import { ctFolderSteps } from "./folders";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type SB = Awaited<ReturnType<typeof supabaseServer>>;

const thai = (m: string | undefined, fallback: string) => (m && /[฀-๿]/.test(m) ? m : fallback);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (x: unknown): x is string => typeof x === "string" && UUID.test(x);
const fail = (error: { message?: string } | null, fallback: string): Result => ({ ok: false, error: thai(error?.message, fallback) });

function refresh() {
  revalidatePath("/contract-eval", "layout");
  revalidatePath("/");
}

function notify(ids: (string | null | undefined)[], title: string, body: string, url: string, exclude?: string | null) {
  const to = [...new Set(ids.filter((x): x is string => Boolean(x) && x !== exclude))];
  if (!to.length) return;
  after(async () => {
    await pushToStaff(to, { title, body, url: withBase(url) }).catch((e) => console.error("ct push", (e as Error).message));
  });
}

async function me(sb: SB): Promise<string | null> {
  const { data } = await sb.rpc("my_staff_id");
  return typeof data === "string" ? data : null;
}

async function adminIds(sb: SB): Promise<string[]> {
  const { data } = await sb.rpc("pa_admin_ids");
  return ((data ?? []) as (string | { pa_admin_ids: string })[]).map((x) => (typeof x === "string" ? x : x.pa_admin_ids));
}

async function staffName(sb: SB, id: string): Promise<string> {
  const { data } = await sb.from("staff").select("prefix, first_name, last_name").eq("id", id).maybeSingle();
  return data ? `${data.prefix ?? ""}${data.first_name} ${data.last_name ?? ""}`.trim() : "ครู";
}

// ---------------------------------------------------------------------
// ผู้ดูแล
// ---------------------------------------------------------------------
export async function saveTemplate(form: CtForm): Promise<Result> {
  const errs = formErrors(form);
  if (errs.length) return { ok: false, error: errs[0] };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("ct_save_template", { p: form });
  if (error) return fail(error, "บันทึกแบบประเมินไม่สำเร็จ");
  refresh();
  return { ok: true };
}

export type RoundInput = { id?: string | null; year: number; title: string; start_date: string; end_date: string; self_due: string };

export async function saveRound(input: RoundInput): Promise<Result<{ id: string }>> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("ct_save_round", { p: input });
  if (error || typeof data !== "string") return { ok: false, error: thai(error?.message, "บันทึกรอบไม่สำเร็จ") };
  refresh();
  return { ok: true, id: data };
}

export async function setRoundStatus(id: string, status: string): Promise<Result> {
  if (!isId(id) || !isRoundStatus(status)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("ct_set_round_status", { p_round: id, p_status: status });
  if (error) return fail(error, "เปลี่ยนสถานะไม่สำเร็จ");
  if (status === "open") {
    const { data: ms } = await sb.from("ct_members").select("staff_id").eq("round_id", id);
    notify((ms ?? []).map((m) => m.staff_id as string), "เปิดประเมินการปฏิบัติงานแล้ว", "กรุณาประเมินตนเองและแนบหลักฐาน", "/contract-eval");
  }
  refresh();
  return { ok: true };
}

export async function saveRoundForm(id: string, form: CtForm): Promise<Result> {
  const errs = formErrors(form);
  if (!isId(id) || errs.length) return { ok: false, error: errs[0] ?? "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("ct_save_form", { p_round: id, p: form });
  if (error) return fail(error, "บันทึกแบบประเมินไม่สำเร็จ");
  refresh();
  return { ok: true };
}

export async function seedMembers(id: string): Promise<Result<{ n: number }>> {
  if (!isId(id)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("ct_seed_members", { p_round: id });
  if (error) return { ok: false, error: thai(error.message, "เติมรายชื่อไม่สำเร็จ") };
  refresh();
  return { ok: true, n: Number(data ?? 0) };
}

export async function setMembers(id: string, staffIds: string[]): Promise<Result> {
  if (!isId(id) || !Array.isArray(staffIds) || !staffIds.every(isId)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("ct_set_members", { p_round: id, p_staff: staffIds });
  if (error) return fail(error, "บันทึกรายชื่อไม่สำเร็จ");
  refresh();
  return { ok: true };
}

export async function saveCommittee(id: string, staffId: string, members: string[]): Promise<Result> {
  if (!isId(id) || !isId(staffId) || !Array.isArray(members) || !members.every(isId)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("ct_save_committee", { p_round: id, p_staff: staffId, p_members: members });
  if (error) return fail(error, "บันทึกกรรมการไม่สำเร็จ");
  refresh();
  return { ok: true };
}

export async function returnSelf(id: string, staffId: string, note: string): Promise<Result> {
  if (!isId(id) || !isId(staffId)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("ct_return_self", { p_round: id, p_staff: staffId, p_note: note });
  if (error) return fail(error, "ส่งคืนไม่สำเร็จ");
  notify([staffId], "การประเมินตนเองถูกส่งคืนให้แก้ไข", note || "กรุณาเปิดดูและส่งใหม่", `/contract-eval/self/${id}`);
  refresh();
  return { ok: true };
}

export async function publish(id: string, staffId: string, recommendation: string, comment: string): Promise<Result> {
  if (!isId(id) || !isId(staffId) || !isRecommendation(recommendation)) return { ok: false, error: "กรุณาเลือกข้อเสนอ" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("ct_publish", { p_round: id, p_staff: staffId, p_recommendation: recommendation, p_comment: comment });
  if (error) return fail(error, "ประกาศผลไม่สำเร็จ");
  notify([staffId], "ประกาศผลการประเมินการปฏิบัติงานแล้ว", "เปิดดูผลและกดรับทราบ", `/contract-eval/result/${id}/${staffId}`);
  refresh();
  return { ok: true };
}

export async function unpublish(id: string, staffId: string): Promise<Result> {
  if (!isId(id) || !isId(staffId)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("ct_unpublish", { p_round: id, p_staff: staffId });
  if (error) return fail(error, "ยกเลิกประกาศไม่สำเร็จ");
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// ครู
// ---------------------------------------------------------------------
export async function saveSelf(id: string, payload: SelfData, submit: boolean): Promise<Result> {
  if (!isId(id) || !payload || typeof payload !== "object") return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("ct_save_self", { p_round: id, p: payload, p_submit: !!submit });
  if (error) return fail(error, "บันทึกไม่สำเร็จ กรุณาลองใหม่");
  if (submit) {
    const mine = await me(sb);
    if (mine) {
      const [{ data: cs }, name] = await Promise.all([
        sb.from("ct_committees").select("member_staff").eq("round_id", id).eq("staff_id", mine),
        staffName(sb, mine),
      ]);
      notify((cs ?? []).map((c) => c.member_staff as string), "ครูส่งการประเมินตนเองแล้ว", `${name} รอท่านให้คะแนน`, `/contract-eval/score/${id}/${mine}`, mine);
    }
  }
  refresh();
  return { ok: true };
}

/** บันทึกไฟล์หลักฐานที่เบราว์เซอร์อัปโหลดเข้า Drive แล้ว (ตรวจว่าเป็นไฟล์ของผู้ใช้ในรอบนี้ก่อน) */
export async function addFile(id: string, driveFileId: string, itemKey: string | null): Promise<Result<{ fileId: string }>> {
  if (!isId(id) || typeof driveFileId !== "string" || !/^[A-Za-z0-9_-]{10,128}$/.test(driveFileId)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const mine = await me(sb);
  if (!mine) return { ok: false, error: "กรุณาเข้าสู่ระบบ" };
  const { data: r } = await sb.from("ct_rounds").select("year").eq("id", id).maybeSingle();
  if (!r) return { ok: false, error: "ไม่พบรอบการประเมิน" };
  let meta;
  try {
    const rootId = await driveFolderId();
    const steps = ctFolderSteps(r.year as number, mine, "-");
    const own = await knownFolderId(rootId, steps[steps.length - 1].path);
    meta = await getFileMeta(driveFileId);
    const p = meta.appProperties;
    if (!meta.parents.some((x) => x === rootId || x === own) || p.kind !== "ct" || p.round !== id || p.uploader !== mine) {
      return { ok: false, error: "ไฟล์ไม่ตรงกับรายการนี้ กรุณาอัปโหลดใหม่" };
    }
  } catch (e) {
    if (e instanceof DriveSetupError) return { ok: false, error: e.message };
    return { ok: false, error: "ไม่พบไฟล์ที่อัปโหลด กรุณาอัปโหลดใหม่" };
  }
  if (meta.size <= 0 || meta.size > MAX_UPLOAD_BYTES) return { ok: false, error: "ขนาดไฟล์ไม่ถูกต้อง (ต้องไม่เกิน 30 MB)" };
  const shortName = meta.name.includes(" - ") ? meta.name.slice(meta.name.indexOf(" - ") + 3) : meta.name;
  const { data, error } = await supabaseAdmin().rpc("ct_add_file_core", {
    p_actor: mine, p: { round: id, drive_file_id: meta.id, file_name: shortName, size: meta.size, item_key: itemKey ?? "" },
  });
  if (error || typeof data !== "string") {
    // ไฟล์นี้ผู้ใช้อัปโหลดเอง (ตรวจ uploader แล้ว) จึงย้ายลงถังขยะได้
    await trashFile(meta.id).catch(() => undefined);
    return { ok: false, error: error?.code === "23505" ? "ไฟล์นี้บันทึกไว้แล้ว" : thai(error?.message, "แนบไฟล์ไม่สำเร็จ กรุณาลองใหม่") };
  }
  refresh();
  return { ok: true, fileId: data };
}

export async function deleteFile(fileId: string): Promise<Result> {
  if (!isId(fileId)) return { ok: false, error: "ไม่พบไฟล์" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("ct_delete_file", { p_id: fileId });
  if (error) return fail(error, "ลบไฟล์ไม่สำเร็จ");
  if (typeof data === "string" && data) after(async () => { await trashFile(data).catch((e) => console.error("ct trash", (e as Error).message)); });
  refresh();
  return { ok: true };
}

export async function acknowledge(id: string, note: string): Promise<Result> {
  if (!isId(id)) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("ct_acknowledge", { p_round: id, p_note: note });
  if (error) return fail(error, "บันทึกการรับทราบไม่สำเร็จ");
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// กรรมการ
// ---------------------------------------------------------------------
export async function saveScore(id: string, staffId: string, items: Record<string, number>, comment: string): Promise<Result<{ total: number }>> {
  if (!isId(id) || !isId(staffId) || !items || typeof items !== "object") return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("ct_save_score", { p_round: id, p_staff: staffId, p_items: items, p_comment: comment });
  if (error) return { ok: false, error: thai(error.message, "บันทึกคะแนนไม่สำเร็จ") };
  // กรรมการครบทุกคน → แจ้งผู้ดูแลให้ประกาศผล (นับผ่าน service role เพราะกรรมการเห็นเฉพาะคะแนนของตน)
  const admin = supabaseAdmin();
  const [{ count: nCom }, { count: nScore }] = await Promise.all([
    admin.from("ct_committees").select("slot", { count: "exact", head: true }).eq("round_id", id).eq("staff_id", staffId),
    admin.from("ct_scores").select("slot", { count: "exact", head: true }).eq("round_id", id).eq("staff_id", staffId),
  ]);
  if (nCom && nCom === nScore) {
    const [ids, name] = await Promise.all([adminIds(sb), staffName(sb, staffId)]);
    notify(ids, "กรรมการให้คะแนนครบแล้ว", `${name} พร้อมประกาศผล`, `/contract-eval/result/${id}/${staffId}`, await me(sb));
  }
  refresh();
  return { ok: true, total: Number(data) };
}
