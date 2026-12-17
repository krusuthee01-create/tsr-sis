"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { getFileMeta, trashFile } from "@/lib/saraban/drive";
import { isPhotoId, isStaffId, photoMetaOk } from "@/lib/staff-photo";

type Result = { ok: true; fileId: string | null } | { ok: false; error: string };
const thai = (m: string | undefined, fallback: string) => (m && /[฀-๿]/.test(m) ? m : fallback);

/**
 * บันทึกรูปโปรไฟล์ที่อัปโหลดเข้า Drive แล้ว (fileId) หรือลบรูป (fileId = null)
 * ตรวจ metadata ใน Drive ว่าเป็นไฟล์ที่ระบบเปิด session ให้บุคลากรคนนี้จริง แล้วย้ายรูปเดิมลงถังขยะ
 */
export async function saveStaffPhoto(staffId: string, fileId: string | null): Promise<Result> {
  if (!isStaffId(staffId) || (fileId !== null && !isPhotoId(fileId))) return { ok: false, error: "ข้อมูลรูปไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data: me } = await sb.rpc("my_staff_id");
  if (!me) return { ok: false, error: "กรุณาเข้าสู่ระบบ" };
  let uploadedByMe = false;
  if (fileId) {
    const meta = await getFileMeta(fileId).catch(() => null);
    if (!meta) return { ok: false, error: "ไม่พบรูปที่อัปโหลดใน Google Drive ลองใหม่อีกครั้ง" };
    const bad = photoMetaOk(meta, staffId);
    if (bad) return { ok: false, error: bad };
    uploadedByMe = meta.appProperties.uploader === me;
  }
  const { data: old, error } = await sb.rpc("set_staff_photo", { p_staff: staffId, p_file: fileId });
  if (error) {
    // บันทึกไม่ได้: ทิ้งไฟล์ที่ผู้ใช้คนนี้เพิ่งอัปโหลดเอง (ไม่แตะไฟล์ของผู้อื่น แม้ส่งรหัสมา)
    if (fileId && uploadedByMe) await trashFile(fileId).catch(() => {});
    return { ok: false, error: thai(error.message, "บันทึกรูปไม่สำเร็จ") };
  }
  if (typeof old === "string" && old) await trashFile(old).catch((e) => console.error("trash old staff photo", e));
  revalidatePath("/", "layout");
  return { ok: true, fileId };
}
