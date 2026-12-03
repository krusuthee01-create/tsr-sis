// สิ่งที่ส่งมาด้วย: ชนิดไฟล์ที่รับ ตรวจรายการ และ header ตอนส่งไฟล์ (ฟังก์ชันล้วน ทดสอบด้วย node ได้)
import { MAX_UPLOAD_BYTES } from "./types.ts";

export const ATTACH_MAX_FILES = 10;

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
const INLINE = new Set(["application/pdf", "image/jpeg", "image/png"]);

/** ค่า accept ของ input เลือกไฟล์ */
export const ATTACH_ACCEPT = Object.keys(MIME_BY_EXT).map((e) => `.${e}`).join(",");

const UNSUPPORTED = "รองรับเฉพาะ PDF รูปภาพ (JPG/PNG) Word และ Excel";

/** mime ตามนามสกุล (ไม่สนตัวพิมพ์) — ไม่รองรับหรือไม่มีนามสกุลคืน null */
export function attachmentMime(name: string): string | null {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return null;
  return MIME_BY_EXT[name.slice(dot + 1).toLowerCase()] ?? null;
}

export function isAttachmentMime(mime: string): boolean {
  return Object.values(MIME_BY_EXT).includes(mime);
}

/** ตรวจไฟล์ที่เลือก: จำนวน ขนาด ชนิด — ข้อความระบุชื่อไฟล์แรกที่ผิด */
export function checkAttachments(files: { name: string; size: number }[]): { ok: true } | { ok: false; error: string } {
  if (files.length > ATTACH_MAX_FILES) return { ok: false, error: `เลือกได้ครั้งละไม่เกิน ${ATTACH_MAX_FILES} ไฟล์` };
  for (const f of files) {
    if (!attachmentMime(f.name)) return { ok: false, error: `${f.name}: ${UNSUPPORTED}` };
    if (!(f.size > 0)) return { ok: false, error: `${f.name}: ไฟล์ว่างเปล่า` };
    if (f.size > MAX_UPLOAD_BYTES) return { ok: false, error: `${f.name}: ไฟล์ใหญ่เกิน 30 MB` };
  }
  return { ok: true };
}

/** header ตอนส่งไฟล์: PDF/ภาพเปิดในเบราว์เซอร์ Word/Excel ดาวน์โหลด · ไม่รู้จัก = PDF (ไฟล์หลักเดิม) */
export function fileHeaders(name: string): { contentType: string; disposition: "inline" | "attachment" } {
  const contentType = attachmentMime(name) ?? "application/pdf";
  return { contentType, disposition: INLINE.has(contentType) ? "inline" : "attachment" };
}
