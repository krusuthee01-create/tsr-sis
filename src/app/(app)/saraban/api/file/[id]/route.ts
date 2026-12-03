import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { DriveSetupError, streamFile } from "@/lib/saraban/drive";
import { fileHeaders } from "@/lib/saraban/attachments";

/** สาเหตุที่พบบ่อยเมื่อดึงไฟล์จาก Drive (แสดงผู้ใช้/ผู้ดูแล) */
const DRIVE_STATUS_TEXT: Record<number, string> = {
  401: "สิทธิ์เข้า Google Drive ใช้ไม่ได้ ผู้ดูแลระบบกด \"เชื่อมต่อใหม่\" ในหน้าตั้งค่าสารบรรณ",
  403: "Google Drive ไม่อนุญาตให้ระบบเปิดไฟล์นี้ (สิทธิ์ถูกจำกัดหรือเกินโควตา) ผู้ดูแลระบบลองกด \"เชื่อมต่อใหม่\"",
  404: "ไม่พบไฟล์ใน Google Drive (ไฟล์อาจถูกลบหรือย้ายออกจากโฟลเดอร์ของระบบ)",
  429: "Google Drive ใช้งานถี่เกินไป ลองใหม่ในอีกสักครู่",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * ส่ง PDF ตามสิทธิ์: อ่านแถว saraban_files ด้วย client ของผู้ใช้ (RLS ตาม can_view_book)
 * ไม่เห็นแถว = 404 (ไม่บอกว่ามีไฟล์อยู่) — เห็นแล้วจึงส่งต่อจาก Drive
 * แต่ละเวอร์ชันไม่เปลี่ยนเนื้อหา จึง cache แบบ immutable (private: เฉพาะเบราว์เซอร์ของผู้ใช้)
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
  const sb = await supabaseServer();
  // ไฟล์หนังสือรับ หรือสำเนาหนังสือส่ง (RLS ของแต่ละตาราง)
  const { data: inFile } = await sb.from("saraban_files").select("drive_file_id, name").eq("id", id).maybeSingle();
  const file = inFile ?? (await sb.from("saraban_out_files").select("drive_file_id, name").eq("id", id).maybeSingle()).data;
  if (!file) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });

  let reason = "";
  const upstream = await streamFile(file.drive_file_id).catch((e) => {
    console.error("saraban file", e);
    // ข้อความตั้งค่า (เช่น การเชื่อมต่อหมดอายุ) เป็นภาษาไทยที่แสดงผู้ใช้ได้
    reason = e instanceof DriveSetupError ? e.message : "ขอสิทธิ์จาก Google ไม่สำเร็จ";
    return null;
  });
  if (!upstream?.ok || !upstream.body) {
    if (upstream) {
      const text = await upstream.text().catch(() => "");
      console.error("saraban file: drive", upstream.status, text.slice(0, 300));
      reason = DRIVE_STATUS_TEXT[upstream.status] ?? `Google Drive ตอบกลับ ${upstream.status}`;
    }
    return NextResponse.json({ error: "เปิดไฟล์จาก Google Drive ไม่สำเร็จ", reason }, { status: 502 });
  }

  // PDF/ภาพเปิดในเบราว์เซอร์ · Word/Excel (สิ่งที่ส่งมาด้วย) ดาวน์โหลด
  const { contentType, disposition } = fileHeaders(file.name);
  const headers = new Headers({
    "Content-Type": contentType,
    "Cache-Control": "private, max-age=31536000, immutable",
    "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    "X-Content-Type-Options": "nosniff",
  });
  // fetch คลายการบีบอัดให้แล้ว: content-length ของต้นทางเป็นขนาดก่อนคลาย จึงคัดลอกเฉพาะเมื่อไม่ได้บีบอัด
  const len = upstream.headers.get("content-length");
  if (len && !upstream.headers.get("content-encoding")) headers.set("Content-Length", len);
  return new Response(upstream.body, { status: 200, headers });
}
