// ประทับลายน้ำไฟล์วิจัยที่ดาวน์โหลดผ่านคำขอที่อนุมัติแล้ว (ฝั่งเซิร์ฟเวอร์ · ทดสอบด้วย node ได้)
// ลายน้ำมีเลขอ้างอิงคำขอ + วันที่ดาวน์โหลด — ไม่พิมพ์ชื่อ/ข้อมูลติดต่อของผู้ขอลงไฟล์ (PDPA) แต่ย้อนหาผู้ขอได้จากเลขอ้างอิง
import { createHash, randomBytes } from "node:crypto";
import { degrees, PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { WATERMARK_DIAGONAL, WATERMARK_FOOTER } from "./watermark-images.ts";

/** รหัสในลิงก์ติดตามคำขอ (สุ่ม 24 ไบต์) และค่าแฮชที่เก็บในฐานข้อมูล */
export function newRequestToken(): { token: string; hash: string } {
  const token = randomBytes(24).toString("base64url");
  return { token, hash: tokenHash(token) };
}
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export const isToken = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{32}$/.test(v);

/** ประทับลายน้ำทุกหน้า: ข้อความทแยงกลางหน้า (จาง) + แถบท้ายหน้า (ข้อความไทย + เลขอ้างอิง/วันที่) */
export async function watermarkPdf(bytes: Uint8Array, opts: { ref: string; date: string }): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const diag = await doc.embedPng(Buffer.from(WATERMARK_DIAGONAL.png, "base64"));
  const foot = await doc.embedPng(Buffer.from(WATERMARK_FOOTER.png, "base64"));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const latin = `Ref. ${opts.ref} · ${opts.date} · TSR-SIS`.replace(/·/g, "-");
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    // ทแยงกลางหน้า กว้าง ~85% ของเส้นทแยง
    const angle = Math.atan2(height, width);
    const dw = Math.hypot(width, height) * 0.8;
    const dh = dw * (WATERMARK_DIAGONAL.h / WATERMARK_DIAGONAL.w);
    const cx = width / 2, cy = height / 2;
    page.drawImage(diag, {
      x: cx - (dw / 2) * Math.cos(angle) + (dh / 2) * Math.sin(angle),
      y: cy - (dw / 2) * Math.sin(angle) - (dh / 2) * Math.cos(angle),
      width: dw, height: dh, rotate: degrees((angle * 180) / Math.PI), opacity: 0.12,
    });
    // แถบท้ายหน้า
    const fw = Math.min(width - 40, 520);
    const fh = fw * (WATERMARK_FOOTER.h / WATERMARK_FOOTER.w);
    page.drawRectangle({ x: 0, y: 0, width, height: fh + 16, color: rgb(1, 1, 1), opacity: 0.85 });
    page.drawImage(foot, { x: (width - fw) / 2, y: 10, width: fw, height: fh, opacity: 0.85 });
    const size = 7;
    const tw = font.widthOfTextAtSize(latin, size);
    page.drawText(latin, { x: (width - tw) / 2, y: 3, size, font, color: rgb(0.25, 0.25, 0.3) });
  }
  doc.setProducer("TSR-SIS");
  doc.setSubject(`Ref. ${opts.ref}`);
  return doc.save();
}
