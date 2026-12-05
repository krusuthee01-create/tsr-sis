"use client";

import { compressionPlan } from "./care";

/** ย่อรูปด้วย canvas เป็น JPEG ไม่เกินประมาณ targetBytes (ลดคุณภาพทีละขั้น แล้วลดขนาดภาพ) — ใช้ก่อนอัปโหลดทุกที่ */
export async function compressImage(file: Blob, targetBytes = 200 * 1024): Promise<Blob> {
  const img = await createImageBitmap(file);
  let { w, h } = compressionPlan(img.width, img.height);
  for (let attempt = 0; attempt < 3; attempt++) {
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
    for (const q of [0.8, 0.65, 0.5, 0.4]) {
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
      if (blob && blob.size <= targetBytes) return blob;
    }
    w = Math.round(w * 0.75); h = Math.round(h * 0.75);
  }
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
  return (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.4)))!;
}
