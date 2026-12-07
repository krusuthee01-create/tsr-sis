import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { DriveSetupError, streamFile } from "@/lib/saraban/drive";
import { fileHeaders } from "@/lib/saraban/attachments";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ส่งไฟล์นิเทศตามสิทธิ์ (RLS ของ supervision_files) · ไฟล์จากระบบเดิมส่งต่อไปลิงก์ Google Drive */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
  const sb = await supabaseServer();
  const { data: file } = await sb.from("supervision_files").select("drive_file_id, external_url, name").eq("id", id).maybeSingle();
  if (!file) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
  if (!file.drive_file_id && file.external_url) return NextResponse.redirect(file.external_url, 302);

  let reason = "";
  const upstream = await streamFile(file.drive_file_id as string).catch((e) => {
    console.error("supervision file", e);
    reason = e instanceof DriveSetupError ? e.message : "ขอสิทธิ์จาก Google ไม่สำเร็จ";
    return null;
  });
  if (!upstream?.ok || !upstream.body) {
    if (upstream) reason = upstream.status === 404 ? "ไม่พบไฟล์ใน Google Drive (อาจถูกลบ)" : `Google Drive ตอบกลับ ${upstream.status}`;
    return NextResponse.json({ error: "เปิดไฟล์จาก Google Drive ไม่สำเร็จ", reason }, { status: 502 });
  }
  const { contentType, disposition } = fileHeaders(file.name);
  const headers = new Headers({
    "Content-Type": contentType,
    "Cache-Control": "private, max-age=31536000, immutable",
    "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    "X-Content-Type-Options": "nosniff",
  });
  const len = upstream.headers.get("content-length");
  if (len && !upstream.headers.get("content-encoding")) headers.set("Content-Length", len);
  return new Response(upstream.body, { status: 200, headers });
}
