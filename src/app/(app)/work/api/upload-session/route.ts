import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { createUploadSession, DriveSetupError, getDriveSetup } from "@/lib/saraban/drive";
import { folderResolver } from "@/lib/saraban/drive-folders";
import { MAX_UPLOAD_BYTES } from "@/lib/saraban/types";
import { attachmentMime } from "@/lib/saraban/attachments";
import { WORK_KINDS, isWorkKind, workFolderSteps } from "@/lib/work";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * เปิด resumable upload session ของ Google Drive ให้เบราว์เซอร์อัปโหลดไฟล์งานตรง
 * body: {submissionId, name, size} → {uploadUrl} · ชื่อไฟล์ใน Drive กำหนดที่นี่ (ประเภท ภาคเรียน ชื่อครู)
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { submissionId?: unknown; name?: unknown; size?: unknown } | null;
  const id = typeof body?.submissionId === "string" ? body.submissionId : "";
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 160) : "";
  const size = typeof body?.size === "number" ? body.size : NaN;
  const mime = attachmentMime(name);
  if (!UUID.test(id) || !name || !Number.isInteger(size) || size <= 0) return NextResponse.json({ error: "ข้อมูลไฟล์ไม่ถูกต้อง" }, { status: 400 });
  if (size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "ไฟล์ใหญ่เกิน 30 MB" }, { status: 413 });
  if (!mime || mime.startsWith("application/vnd.ms-excel") || mime.includes("spreadsheet")) {
    return NextResponse.json({ error: "รองรับเฉพาะ PDF รูปภาพ (JPG/PNG) และ Word" }, { status: 400 });
  }

  const sb = await supabaseServer();
  const [{ data: allowed }, { data: sub }, { data: me }] = await Promise.all([
    sb.rpc("work_can_upload", { p_id: id }),
    sb.from("work_submissions").select("kind, year, term").eq("id", id).maybeSingle(),
    sb.rpc("my_profile"),
  ]);
  const profile = me as { id?: string; prefix?: string | null; first_name?: string; last_name?: string } | null;
  if (allowed !== true || !sub || !profile?.id || !isWorkKind(sub.kind)) return NextResponse.json({ error: "ไม่มีสิทธิ์อัปโหลดไฟล์ของงานนี้" }, { status: 403 });

  const kindLabel = WORK_KINDS[sub.kind].short;
  const who = `${profile.prefix ?? ""}${profile.first_name ?? ""} ${profile.last_name ?? ""}`.trim();
  const driveName = `${kindLabel} ${sub.term}-${sub.year} ${who} - ${name}`.slice(0, 250);
  const origin = req.headers.get("origin") || new URL(req.url).origin;
  try {
    // เก็บในโฟลเดอร์ของงาน: SIS - ส่งแผนฯ/ปีการศึกษา ภาคเรียน/ประเภท/ชื่อครู (โฟลเดอร์หลักอยู่ใน "ไดรฟ์ของฉัน")
    const setup = await getDriveSetup();
    const parentId = await folderResolver(setup.folderId, { firstParent: setup.mode === "oauth" ? "root" : setup.folderId })(
      workFolderSteps(sub.year, sub.term, sub.kind, profile.id, who),
    );
    const uploadUrl = await createUploadSession({
      name: driveName, size, mime, origin, parentId,
      appProperties: { submissionId: id, kind: "work", uploader: profile.id },
    });
    return NextResponse.json({ uploadUrl });
  } catch (e) {
    console.error("work upload-session", e);
    if (e instanceof DriveSetupError) return NextResponse.json({ error: e.message }, { status: 503 });
    return NextResponse.json({ error: "เปิดการอัปโหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
  }
}
