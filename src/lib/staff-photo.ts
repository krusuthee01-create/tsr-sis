// รูปโปรไฟล์ครู: ค่าคงที่และฟังก์ชันคำนวณ (ใช้ได้ทั้งเบราว์เซอร์และเซิร์ฟเวอร์ · import จาก node --test ได้ตรง ห้ามใช้ alias @/)

/** ขนาดรูปที่เก็บ (สี่เหลี่ยมจัตุรัส) และขนาดไฟล์สูงสุดที่รับ */
export const PHOTO_SIZE = 512;
export const PHOTO_MAX_BYTES = 300 * 1024;
export const PHOTO_TARGET_BYTES = 90 * 1024;
export const PHOTO_FOLDER_NAME = "รูปโปรไฟล์ครู";

/** รหัสไฟล์ใน Drive (หรือ uuid ของโหมดจำลอง) — ตรงกับ check ในฐานข้อมูล */
export const PHOTO_ID = /^[A-Za-z0-9_-]{10,128}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isPhotoId(v: unknown): v is string {
  return typeof v === "string" && PHOTO_ID.test(v);
}
export function isStaffId(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

export function photoFolderSteps(): { path: string; name: string }[] {
  return [{ path: "staff-photos", name: PHOTO_FOLDER_NAME }];
}

/** ชื่อไฟล์ใน Drive: รูปโปรไฟล์ - ชื่อ นามสกุล.jpg (ตัดอักขระที่ใช้เป็นตัวแบ่งโฟลเดอร์) */
export function photoFileName(fullName: string): string {
  const n = fullName.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim() || "ไม่ระบุชื่อ";
  return `รูปโปรไฟล์ - ${n.slice(0, 120)}.jpg`;
}

/**
 * พื้นที่ของภาพต้นฉบับที่จะตัดเป็นรูปสี่เหลี่ยมจัตุรัส
 * zoom ≥ 1 (1 = ด้านสั้นพอดีกรอบ), offsetX/offsetY = ตำแหน่งจุดกึ่งกลาง -1..1 (0 = กลางภาพ)
 */
export function cropRect(imgW: number, imgH: number, zoom: number, offsetX: number, offsetY: number): { sx: number; sy: number; size: number } {
  const z = Math.min(4, Math.max(1, Number.isFinite(zoom) ? zoom : 1));
  const size = Math.min(imgW, imgH) / z;
  const clamp = (v: number) => Math.min(1, Math.max(-1, Number.isFinite(v) ? v : 0));
  const maxX = (imgW - size) / 2;
  const maxY = (imgH - size) / 2;
  return {
    sx: Math.round(maxX + clamp(offsetX) * maxX),
    sy: Math.round(maxY + clamp(offsetY) * maxY),
    size: Math.round(size),
  };
}

/**
 * แปลงระยะที่ลากนิ้ว/เมาส์ (px บนกรอบแสดงผล) เป็นการเลื่อน offset
 * ลากไปขวา = ภาพเลื่อนไปขวา = เห็นส่วนซ้ายของภาพมากขึ้น (offset ลดลง)
 */
export function dragOffset(current: number, deltaPx: number, frame: number, imgSide: number, shortSide: number, zoom: number): number {
  const visible = shortSide / Math.max(1, zoom); // ด้านของพื้นที่ที่เห็น (หน่วยภาพต้นฉบับ)
  const max = (imgSide - visible) / 2;
  if (max <= 0) return 0;
  const moved = (deltaPx / frame) * visible; // หน่วยภาพต้นฉบับ
  return Math.min(1, Math.max(-1, current - moved / max));
}

/** อักษรแรกของชื่อ (ข้ามสระนำ/วรรณยุกต์ที่ขึ้นต้นไม่ได้) สำหรับรูปแทนเมื่อยังไม่มีรูป */
export function initialOf(firstName: string | null | undefined): string {
  const s = (firstName ?? "").trim();
  for (const ch of s) {
    if (/[\u0E01-\u0E2E]/.test(ch) || /[A-Za-z0-9]/.test(ch)) return ch.toUpperCase();
  }
  return "?";
}

/** สีพื้นของรูปแทน (คงที่ต่อคน) — ทุกสีตัดกับตัวอักษรสีขาว contrast ≥ 4.5:1 */
export const AVATAR_COLORS = ["#1E3A8A", "#6D28D9", "#0F766E", "#BE185D", "#B45309", "#0369A1", "#15803D", "#9F1239"] as const;

export function avatarColor(seed: string | null | undefined): string {
  const s = seed ?? "";
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

/** ตรวจว่าไฟล์ใน Drive เป็นรูปโปรไฟล์ของบุคลากรคนนี้ที่ระบบเปิด session ให้จริง */
export function photoMetaOk(meta: { size: number; appProperties: Record<string, string> }, staffId: string): string | null {
  if (meta.appProperties.kind !== "staff_photo" || meta.appProperties.staff !== staffId) return "ไฟล์นี้ไม่ใช่รูปโปรไฟล์ที่อัปโหลดจากระบบ";
  if (!(meta.size > 0)) return "อัปโหลดรูปไม่สำเร็จ (ไฟล์ว่างเปล่า)";
  if (meta.size > PHOTO_MAX_BYTES) return "รูปมีขนาดใหญ่เกินไป";
  return null;
}
