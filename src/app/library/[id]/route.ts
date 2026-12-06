import { NextResponse } from "next/server";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { DriveSetupError, streamFile } from "@/lib/saraban/drive";
import { fileHeaders } from "@/lib/saraban/attachments";
import { relativeRedirect } from "@/lib/relative-redirect";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * เปิดสื่อจากคลัง (ลิงก์ของ QR Code) — นับยอดชม แล้วส่งต่อไปลิงก์ของสื่อ
 * สื่อที่เป็นไฟล์ใน Drive ของโรงเรียน: ส่งไฟล์ผ่านเซิร์ฟเวอร์ (ไฟล์ใน Drive ไม่ต้องแชร์สาธารณะ)
 * เปิดได้เฉพาะสื่อที่อนุมัติแล้ว
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return notFound();
  const sb = await supabaseServer();
  const { data: url } = await sb.rpc("media_hit", { p_id: id });
  if (typeof url === "string" && /^https?:\/\//i.test(url)) return NextResponse.redirect(url, 302);

  // สื่อแบบไฟล์ (หรือไม่พบ/ยังไม่อนุมัติ)
  const admin = supabaseAdmin();
  const { data: w } = await admin.from("work_submissions").select("id").eq("id", id).eq("kind", "teaching_media").eq("status", "approved").maybeSingle();
  if (!w) return notFound();
  const { data: file } = await admin.from("work_files").select("drive_file_id, external_url, name").eq("submission_id", id).order("created_at").limit(1).maybeSingle();
  if (!file) return notFound();
  if (!file.drive_file_id && file.external_url) return NextResponse.redirect(file.external_url as string, 302);

  const upstream = await streamFile(file.drive_file_id as string).catch((e) => {
    console.error("library file", e instanceof DriveSetupError ? e.message : e);
    return null;
  });
  if (!upstream?.ok || !upstream.body) {
    return new NextResponse("เปิดไฟล์สื่อไม่สำเร็จ กรุณาลองใหม่ภายหลัง", { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const { contentType, disposition } = fileHeaders(file.name as string);
  const headers = new Headers({
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=3600",
    "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name as string)}`,
    "X-Content-Type-Options": "nosniff",
  });
  const len = upstream.headers.get("content-length");
  if (len && !upstream.headers.get("content-encoding")) headers.set("Content-Length", len);
  return new Response(upstream.body, { status: 200, headers });
}

function notFound() {
  return relativeRedirect("/library?missing=1");
}
