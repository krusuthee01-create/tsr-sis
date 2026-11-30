// ลายเซ็นที่ผู้ใช้อัปโหลดมักเป็นรูปถ่าย/สแกน มีพื้นขาว-เทาและเส้นกรอบติดมา → วางบนหนังสือแล้วเห็นเป็นกล่อง
// ทำให้เหลือเฉพาะ "หมึก": พิกเซลที่สว่าง (พื้น กรอบสีจาง) โปร่งใส · ขอบนุ่มตามความเข้ม · แล้วตัดขอบให้ชิดหมึก
// ไม่มี DOM — ทดสอบได้ (tests/saraban.test.ts) · ฝั่งเบราว์เซอร์เรียกผ่าน cleanSignatureCanvas

/** ความสว่างที่ถือว่าเป็นพื้น/กรอบจาง (0–255) — สูงกว่านี้ = โปร่งใส */
export const BG_LUMA = 200;
/** ความสว่างที่ถือว่าเป็นหมึกเต็ม — ต่ำกว่านี้ = ทึบเต็ม (ระหว่างนี้จางลงตามความสว่าง ขอบเส้นไม่หยัก) */
export const INK_LUMA = 140;

export interface InkBox { x: number; y: number; w: number; h: number }

/**
 * แก้ค่า alpha ของ RGBA ในที่ (ไม่สร้างสำเนา) แล้วคืนกรอบที่ครอบหมึก (null = ไม่พบหมึก)
 * พิกเซลที่โปร่งใสอยู่แล้วคงเดิม
 */
export function keepInk(data: Uint8ClampedArray, width: number, height: number): InkBox | null {
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = data[i + 3];
      if (a === 0) continue;
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      let keep: number;
      if (luma >= BG_LUMA) keep = 0;
      else if (luma <= INK_LUMA) keep = 1;
      else keep = (BG_LUMA - luma) / (BG_LUMA - INK_LUMA);
      const na = Math.round(a * keep);
      data[i + 3] = na;
      if (na > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * เส้นกรอบสีเข้ม (เช่น กรอบดำรอบลายเซ็น) ไม่หายด้วยความสว่าง → ลบแถว/คอลัมน์ริมภาพที่หมึกยาวเกือบเต็มด้าน
 * (เส้นตรงยาว ≥ 90% ของด้าน ภายใน 8% จากขอบ — ลายมือชื่อไม่เป็นเส้นตรงยาวขนาดนั้น)
 */
export function dropFrameLines(data: Uint8ClampedArray, width: number, height: number): void {
  const edgeX = Math.max(1, Math.round(width * 0.08)), edgeY = Math.max(1, Math.round(height * 0.08));
  const ink = (x: number, y: number) => data[(y * width + x) * 4 + 3] > 24;
  const clearRow = (y: number) => { for (let x = 0; x < width; x++) data[(y * width + x) * 4 + 3] = 0; };
  const clearCol = (x: number) => { for (let y = 0; y < height; y++) data[(y * width + x) * 4 + 3] = 0; };
  for (const y of [...Array(edgeY).keys(), ...Array.from({ length: edgeY }, (_, k) => height - 1 - k)]) {
    let n = 0;
    for (let x = 0; x < width; x++) if (ink(x, y)) n++;
    if (n >= width * 0.9) clearRow(y);
  }
  for (const x of [...Array(edgeX).keys(), ...Array.from({ length: edgeX }, (_, k) => width - 1 - k)]) {
    let n = 0;
    for (let y = 0; y < height; y++) if (ink(x, y)) n++;
    if (n >= height * 0.9) clearCol(x);
  }
}

/** กรอบหมึกหลังลบพื้น/เส้นกรอบ (คำนวณใหม่จาก alpha) */
export function inkBox(data: Uint8ClampedArray, width: number, height: number): InkBox | null {
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4 + 3] > 24) {
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** ฝั่งเบราว์เซอร์: ลายเซ็นพร้อมวาง (พื้นโปร่งใส ไม่มีกรอบ ตัดชิดหมึก) — ไม่พบหมึกคืนภาพเดิม */
export function cleanSignatureCanvas(src: ImageBitmap): HTMLCanvasElement | ImageBitmap {
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return src;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  if (!keepInk(img.data, c.width, c.height)) return src;
  dropFrameLines(img.data, c.width, c.height);
  const box = inkBox(img.data, c.width, c.height);
  if (!box) return src;
  ctx.putImageData(img, 0, 0);
  const pad = 2;
  const out = document.createElement("canvas");
  out.width = box.w + pad * 2;
  out.height = box.h + pad * 2;
  out.getContext("2d")!.drawImage(c, box.x, box.y, box.w, box.h, pad, pad, box.w, box.h);
  return out;
}
