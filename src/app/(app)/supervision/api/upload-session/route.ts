import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { createUploadSession, DriveSetupError, getDriveSetup } from "@/lib/saraban/drive";
import { folderResolver } from "@/lib/saraban/drive-folders";
import { MAX_UPLOAD_BYTES } from "@/lib/saraban/types";
import { attachmentMime } from "@/lib/saraban/attachments";
import { FILE_KINDS, isSupFileKind } from "@/lib/supervision";
import { supFolderSteps } from "../../folders";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// แผน/เอกสาร: PDF Word PowerPoint รูปภาพ · ภาพกิจกรรม: รูปภาพเท่านั้น
const DOC_EXT = /\.(pdf|docx?|pptx?|jpe?g|png)$/i;
const PHOTO_EXT = /\.(jpe?g|png)$/i;

/** เปิด resumable upload session ของ Google Drive ให้เบราว์เซอร์อัปโหลดไฟล์นิเทศตรง — body: {bookingId, kind, name, size} */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { bookingId?: unknown; kind?: unknown; name?: unknown; size?: unknown } | null;
  const id = typeof body?.bookingId === "string" ? body.bookingId : "";
  const kind = body?.kind;
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 160) : "";
  const size = typeof body?.size === "number" ? body.size : NaN;
  if (!UUID.test(id) || !isSupFileKind(kind) || !name || !Number.isInteger(size) || size <= 0) return NextResponse.json({ error: "ข้อมูลไฟล์ไม่ถูกต้อง" }, { status: 400 });
  if (size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "ไฟล์ใหญ่เกิน 30 MB" }, { status: 413 });
  if (!(kind === "photo" ? PHOTO_EXT : DOC_EXT).test(name)) {
    return NextResponse.json({ error: kind === "photo" ? "ภาพกิจกรรมรองรับเฉพาะ JPG/PNG" : "รองรับเฉพาะ PDF Word PowerPoint และรูปภาพ" }, { status: 400 });
  }
  const mime = attachmentMime(name) ??
    (/\.pptx$/i.test(name) ? "application/vnd.openxmlformats-officedocument.presentationml.presentation" : /\.ppt$/i.test(name) ? "application/vnd.ms-powerpoint" : null);
  if (!mime) return NextResponse.json({ error: "ชนิดไฟล์ไม่รองรับ" }, { status: 400 });

  const sb = await supabaseServer();
  const [{ data: allowed }, { data: b }, { data: me }] = await Promise.all([
    sb.rpc("sup_can_upload", { p_id: id, p_kind: kind }),
    sb.from("supervision_bookings").select("year, term, subject_label").eq("id", id).maybeSingle(),
    sb.rpc("my_profile"),
  ]);
  const profile = me as { id?: string; prefix?: string | null; first_name?: string; last_name?: string } | null;
  if (allowed !== true || !b || !profile?.id) {
    return NextResponse.json({ error: kind === "photo" ? "อัปโหลดภาพได้ตั้งแต่วันนิเทศ และไม่เกิน 4 ภาพ" : "ไม่มีสิทธิ์อัปโหลดไฟล์ของรายการนี้" }, { status: 403 });
  }
  const who = `${profile.prefix ?? ""}${profile.first_name ?? ""} ${profile.last_name ?? ""}`.trim();
  const driveName = `นิเทศ ${b.term}-${b.year} ${FILE_KINDS[kind]} ${who} - ${name}`.slice(0, 250);
  const origin = req.headers.get("origin") || new URL(req.url).origin;
  try {
    const setup = await getDriveSetup();
    const parentId = await folderResolver(setup.folderId, { firstParent: setup.mode === "oauth" ? "root" : setup.folderId })(
      supFolderSteps(b.year as number, b.term as number, profile.id, who),
    );
    const uploadUrl = await createUploadSession({
      name: driveName, size, mime, origin, parentId,
      appProperties: { bookingId: id, kind: "supervision", fileKind: kind, uploader: profile.id },
    });
    return NextResponse.json({ uploadUrl, mime });
  } catch (e) {
    console.error("supervision upload-session", e);
    if (e instanceof DriveSetupError) return NextResponse.json({ error: e.message }, { status: 503 });
    return NextResponse.json({ error: "เปิดการอัปโหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
  }
}
