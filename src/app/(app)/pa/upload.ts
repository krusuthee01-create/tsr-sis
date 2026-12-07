// อัปโหลดไฟล์ วPA จากเบราว์เซอร์ตรงเข้า Google Drive แล้วบันทึก (ฝั่งเบราว์เซอร์เท่านั้น)
import { withBase } from "@/lib/base-path";
import { safeMessage } from "@/lib/saraban/book";
import { MAX_UPLOAD_BYTES } from "@/lib/saraban/types";

export const PA_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png";

export function checkPaFile(f: File): string | null {
  if (!/\.(pdf|docx?|xlsx?|pptx?|jpe?g|png)$/i.test(f.name)) return `${f.name}: รองรับเฉพาะ PDF Word Excel PowerPoint และรูปภาพ`;
  if (!(f.size > 0)) return `${f.name}: ไฟล์ว่างเปล่า`;
  if (f.size > MAX_UPLOAD_BYTES) return `${f.name}: ไฟล์ใหญ่เกิน 30 MB`;
  return null;
}

/** ขอ URL อัปโหลด → PUT ไฟล์เข้า Drive → คืนรหัสไฟล์ใน Drive (ผิดพลาด throw Error ข้อความภาษาไทย) */
export async function uploadToDrive(file: File, target: { target: "submission"; year: number; round: string } | { target: "form" }): Promise<string> {
  const s = await fetch(withBase("/pa/api/upload-session"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...target, name: file.name, size: file.size }),
  }).catch(() => null);
  const sj = (await s?.json().catch(() => null)) as { uploadUrl?: string; mime?: string; error?: string } | null;
  if (!s?.ok || !sj?.uploadUrl) throw new Error(safeMessage(sj?.error, "เปิดการอัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่"));
  const put = await fetch(sj.uploadUrl, { method: "PUT", headers: { "Content-Type": sj.mime ?? "application/octet-stream" }, body: file }).catch(() => null);
  const pj = (await put?.json().catch(() => null)) as { id?: string } | null;
  if (!put?.ok || !pj?.id) throw new Error(`${file.name}: อัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่`);
  return pj.id;
}
