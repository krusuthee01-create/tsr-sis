import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { createUploadSession, DriveSetupError, getDriveSetup } from "@/lib/saraban/drive";
import { folderResolver } from "@/lib/saraban/drive-folders";
import { MAX_UPLOAD_BYTES } from "@/lib/saraban/types";
import { attachmentMime } from "@/lib/saraban/attachments";
import { isRound } from "@/lib/pa";
import { paFolderSteps, paFormFolderSteps } from "../../folders";

const EXT = /\.(pdf|docx?|xlsx?|pptx?|jpe?g|png)$/i;
const OFFICE: Record<string, string> = {
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ppt: "application/vnd.ms-powerpoint",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
};

/**
 * เปิด resumable upload session ของ Google Drive ให้เบราว์เซอร์อัปโหลดตรง
 * body: {target: "submission", year, round, name, size} (ครูส่งงาน) | {target: "form", name, size} (ผู้ดูแล: แบบฟอร์ม)
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { target?: unknown; year?: unknown; round?: unknown; name?: unknown; size?: unknown } | null;
  const target = body?.target === "form" ? "form" : "submission";
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 160) : "";
  const size = typeof body?.size === "number" ? body.size : NaN;
  const year = typeof body?.year === "number" ? body.year : NaN;
  if (!name || !Number.isInteger(size) || size <= 0) return NextResponse.json({ error: "ข้อมูลไฟล์ไม่ถูกต้อง" }, { status: 400 });
  if (target === "submission" && (!Number.isInteger(year) || !isRound(body?.round))) return NextResponse.json({ error: "ข้อมูลไฟล์ไม่ถูกต้อง" }, { status: 400 });
  if (size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "ไฟล์ใหญ่เกิน 30 MB" }, { status: 413 });
  if (!EXT.test(name)) return NextResponse.json({ error: "รองรับเฉพาะ PDF Word Excel PowerPoint และรูปภาพ" }, { status: 400 });
  const ext = name.split(".").pop()!.toLowerCase();
  const mime = attachmentMime(name) ?? OFFICE[ext] ?? null;
  if (!mime) return NextResponse.json({ error: "ชนิดไฟล์ไม่รองรับ" }, { status: 400 });

  const sb = await supabaseServer();
  const { data: me } = await sb.rpc("my_profile");
  const profile = me as { id?: string; prefix?: string | null; first_name?: string; last_name?: string } | null;
  if (!profile?.id) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  const who = `${profile.prefix ?? ""}${profile.first_name ?? ""} ${profile.last_name ?? ""}`.trim();
  if (target === "submission") {
    const { data: closed } = await sb.rpc("pa_can_submit", { p_year: year, p_round: body!.round });
    if (closed) return NextResponse.json({ error: String(closed) }, { status: 403 });
  } else {
    const { data: admin } = await sb.rpc("pa_is_admin");
    if (admin !== true) return NextResponse.json({ error: "ทำได้เฉพาะผู้ดูแลระบบ วPA" }, { status: 403 });
  }
  const round = String(body?.round ?? "");
  const driveName = (target === "form" ? `แบบฟอร์ม วPA - ${name}` : `วPA ${year} ${round} ${who} - ${name}`).slice(0, 250);
  const origin = req.headers.get("origin") || new URL(req.url).origin;
  try {
    const setup = await getDriveSetup();
    const parentId = await folderResolver(setup.folderId, { firstParent: setup.mode === "oauth" ? "root" : setup.folderId })(
      target === "form" ? paFormFolderSteps() : paFolderSteps(year, profile.id, who),
    );
    const uploadUrl = await createUploadSession({
      name: driveName, size, mime, origin, parentId,
      appProperties: { kind: "pa", target, year: String(Number.isInteger(year) ? year : ""), round, uploader: profile.id },
    });
    return NextResponse.json({ uploadUrl, mime });
  } catch (e) {
    console.error("pa upload-session", e);
    if (e instanceof DriveSetupError) return NextResponse.json({ error: e.message }, { status: 503 });
    return NextResponse.json({ error: "เปิดการอัปโหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
  }
}
