// ที่อยู่ภาพกิจกรรม: ไฟล์ที่อัปโหลดในระบบใหม่ผ่านเซิร์ฟเวอร์ · ลิงก์ Google Drive จากระบบเดิมใช้ภาพย่อของ Drive
import { withBase } from "@/lib/base-path";
import { driveFileId } from "@/lib/work";

export type SupFileRow = { id: string; kind: string; name: string; drive_file_id: string | null; external_url: string | null };

export function photoSrc(f: SupFileRow, size = 800) {
  if (f.drive_file_id) return withBase(`/supervision/api/file/${f.id}`);
  const id = driveFileId(f.external_url);
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w${size}` : f.external_url ?? "";
}
