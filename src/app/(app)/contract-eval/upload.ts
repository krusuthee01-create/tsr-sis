// อัปโหลดไฟล์หลักฐานจากเบราว์เซอร์ตรงเข้า Google Drive (ฝั่งเบราว์เซอร์เท่านั้น)
import { withBase } from "@/lib/base-path";
import { safeMessage } from "@/lib/saraban/book";
export { PA_ACCEPT as CT_ACCEPT, checkPaFile as checkCtFile } from "../pa/upload";

/** ขอ URL อัปโหลด → PUT ไฟล์เข้า Drive → คืนรหัสไฟล์ (ผิดพลาด throw Error ภาษาไทย) */
export async function uploadCtFile(file: File, round: string): Promise<string> {
  const s = await fetch(withBase("/contract-eval/api/upload-session"), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ round, name: file.name, size: file.size }),
  }).catch(() => null);
  const sj = (await s?.json().catch(() => null)) as { uploadUrl?: string; mime?: string; error?: string } | null;
  if (!s?.ok || !sj?.uploadUrl) throw new Error(safeMessage(sj?.error, "เปิดการอัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่"));
  const put = await fetch(sj.uploadUrl, { method: "PUT", headers: { "Content-Type": sj.mime ?? "application/octet-stream" }, body: file }).catch(() => null);
  const pj = (await put?.json().catch(() => null)) as { id?: string } | null;
  if (!put?.ok || !pj?.id) throw new Error(`${file.name}: อัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่`);
  return pj.id;
}
