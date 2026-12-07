// อัปโหลดไฟล์นิเทศจากเบราว์เซอร์ตรงเข้า Google Drive แล้วบันทึกกับรายการ (ฝั่งเบราว์เซอร์เท่านั้น)
import { withBase } from "@/lib/base-path";
import { safeMessage } from "@/lib/saraban/book";
import { MAX_UPLOAD_BYTES } from "@/lib/saraban/types";
import type { SupFileKind } from "@/lib/supervision";
import { shrinkPhoto } from "../work/upload";
import { finalizeSupUpload } from "./actions";

export const DOC_ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png";
export const PHOTO_ACCEPT = ".jpg,.jpeg,.png";

export function checkSupFile(f: File, kind: SupFileKind): string | null {
  const re = kind === "photo" ? /\.(jpe?g|png)$/i : /\.(pdf|docx?|pptx?|jpe?g|png)$/i;
  if (!re.test(f.name)) return `${f.name}: ${kind === "photo" ? "รองรับเฉพาะรูปภาพ JPG/PNG" : "รองรับเฉพาะ PDF Word PowerPoint และรูปภาพ"}`;
  if (!(f.size > 0)) return `${f.name}: ไฟล์ว่างเปล่า`;
  if (f.size > MAX_UPLOAD_BYTES) return `${f.name}: ไฟล์ใหญ่เกิน 30 MB`;
  return null;
}

/** ขอ URL อัปโหลด → PUT ไฟล์เข้า Drive → บันทึก — ผิดพลาด throw Error ข้อความภาษาไทย */
export async function uploadSupFile(bookingId: string, kind: SupFileKind, original: File): Promise<void> {
  const file = kind === "photo" ? await shrinkPhoto(original) : original;
  const s = await fetch(withBase("/supervision/api/upload-session"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bookingId, kind, name: file.name, size: file.size }),
  }).catch(() => null);
  const sj = (await s?.json().catch(() => null)) as { uploadUrl?: string; mime?: string; error?: string } | null;
  if (!s?.ok || !sj?.uploadUrl) throw new Error(safeMessage(sj?.error, "เปิดการอัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่"));
  const put = await fetch(sj.uploadUrl, { method: "PUT", headers: { "Content-Type": sj.mime ?? "application/octet-stream" }, body: file }).catch(() => null);
  const pj = (await put?.json().catch(() => null)) as { id?: string } | null;
  if (!put?.ok || !pj?.id) throw new Error(`${file.name}: อัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่`);
  const fin = await finalizeSupUpload(bookingId, kind, pj.id);
  if (!fin.ok) throw new Error(fin.error);
}
