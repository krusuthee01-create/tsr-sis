// อัปโหลดไฟล์งานจากเบราว์เซอร์ตรงเข้า Google Drive แล้วบันทึกกับงาน (ฝั่งเบราว์เซอร์เท่านั้น)
import { withBase } from "@/lib/base-path";
import { safeMessage } from "@/lib/saraban/book";
import { MAX_UPLOAD_BYTES } from "@/lib/saraban/types";
import { attachmentMime } from "@/lib/saraban/attachments";
import { compressImage } from "@/lib/image-compress";
import { finalizeWorkUpload } from "./actions";

export const WORK_ACCEPT = ".pdf,.jpg,.jpeg,.png,.doc,.docx";

export function checkWorkFile(f: File): string | null {
  if (!/\.(pdf|jpe?g|png|docx?)$/i.test(f.name)) return `${f.name}: รองรับเฉพาะ PDF รูปภาพ (JPG/PNG) และ Word`;
  if (!(f.size > 0)) return `${f.name}: ไฟล์ว่างเปล่า`;
  if (f.size > MAX_UPLOAD_BYTES) return `${f.name}: ไฟล์ใหญ่เกิน 30 MB`;
  return null;
}

/** ขอ URL อัปโหลด → PUT ไฟล์เข้า Drive → บันทึก — ผิดพลาด throw Error ข้อความภาษาไทย */
export async function uploadWorkFile(submissionId: string, file: File): Promise<void> {
  const s = await fetch(withBase("/work/api/upload-session"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ submissionId, name: file.name, size: file.size }),
  }).catch(() => null);
  const sj = (await s?.json().catch(() => null)) as { uploadUrl?: string; error?: string } | null;
  if (!s?.ok || !sj?.uploadUrl) throw new Error(safeMessage(sj?.error, "เปิดการอัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่"));
  const put = await fetch(sj.uploadUrl, { method: "PUT", headers: { "Content-Type": attachmentMime(file.name) ?? "application/pdf" }, body: file }).catch(() => null);
  const pj = (await put?.json().catch(() => null)) as { id?: string } | null;
  if (!put?.ok || !pj?.id) throw new Error(`${file.name}: อัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่`);
  const fin = await finalizeWorkUpload(submissionId, pj.id);
  if (!fin.ok) throw new Error(fin.error);
}

/** ภาพถ่ายจากมือถือ (เกิน 500 KB) ย่อเป็น JPEG ก่อนอัปโหลด — ใช้กับภาพกิจกรรมของรายงานพัฒนาตนเอง */
export async function shrinkPhoto(file: File): Promise<File> {
  if (!/\.(jpe?g|png)$/i.test(file.name) || file.size <= 500 * 1024) return file;
  const blob = await compressImage(file, 450 * 1024).catch(() => null);
  return blob ? new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : file;
}
