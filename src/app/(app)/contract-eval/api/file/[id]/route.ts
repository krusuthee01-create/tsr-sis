import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { DriveSetupError, streamFile } from "@/lib/saraban/drive";
import { fileHeaders } from "@/lib/saraban/attachments";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ส่งไฟล์หลักฐานตามสิทธิ์ (RLS: เจ้าของ กรรมการของครูท่านนั้น ผู้ดูแล) */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
  const sb = await supabaseServer();
  const { data: file } = await sb.from("ct_files").select("drive_file_id, file_name").eq("id", id).maybeSingle();
  if (!file) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
  let reason = "";
  const upstream = await streamFile(file.drive_file_id as string).catch((e) => {
    console.error("ct file", e);
    reason = e instanceof DriveSetupError ? e.message : "ขอสิทธิ์จาก Google ไม่สำเร็จ";
    return null;
  });
  if (!upstream?.ok || !upstream.body) {
    if (upstream) reason = upstream.status === 404 ? "ไม่พบไฟล์ใน Google Drive (อาจถูกลบ)" : `Google Drive ตอบกลับ ${upstream.status}`;
    return NextResponse.json({ error: "เปิดไฟล์จาก Google Drive ไม่สำเร็จ", reason }, { status: 502 });
  }
  const name = (file.file_name as string | null) || "เอกสาร.pdf";
  const { contentType, disposition } = fileHeaders(name);
  const headers = new Headers({
    "Content-Type": contentType,
    "Cache-Control": "private, max-age=31536000, immutable",
    "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(name)}`,
    "X-Content-Type-Options": "nosniff",
  });
  const len = upstream.headers.get("content-length");
  if (len && !upstream.headers.get("content-encoding")) headers.set("Content-Length", len);
  return new Response(upstream.body, { status: 200, headers });
}
