import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { createUploadSession, DriveSetupError, getDriveSetup } from "@/lib/saraban/drive";
import { folderResolver } from "@/lib/saraban/drive-folders";
import { MAX_UPLOAD_BYTES } from "@/lib/saraban/types";
import { attachmentMime } from "@/lib/saraban/attachments";
import { ctFolderSteps } from "../../folders";

const EXT = /\.(pdf|docx?|xlsx?|pptx?|jpe?g|png)$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OFFICE: Record<string, string> = {
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ppt: "application/vnd.ms-powerpoint",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
};

/** เปิด resumable upload ของ Google Drive ให้ครูแนบหลักฐานการประเมินตนเอง · body: {round, name, size} */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { round?: unknown; name?: unknown; size?: unknown } | null;
  const round = typeof body?.round === "string" ? body.round : "";
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 160) : "";
  const size = typeof body?.size === "number" ? body.size : NaN;
  if (!UUID.test(round) || !name || !Number.isInteger(size) || size <= 0) return NextResponse.json({ error: "ข้อมูลไฟล์ไม่ถูกต้อง" }, { status: 400 });
  if (size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "ไฟล์ใหญ่เกิน 30 MB" }, { status: 413 });
  if (!EXT.test(name)) return NextResponse.json({ error: "รองรับเฉพาะ PDF Word Excel PowerPoint และรูปภาพ" }, { status: 400 });
  const ext = name.split(".").pop()!.toLowerCase();
  const mime = attachmentMime(name) ?? OFFICE[ext] ?? null;
  if (!mime) return NextResponse.json({ error: "ชนิดไฟล์ไม่รองรับ" }, { status: 400 });

  const sb = await supabaseServer();
  const { data: me } = await sb.rpc("my_profile");
  const profile = me as { id?: string; prefix?: string | null; first_name?: string; last_name?: string; approved?: boolean; active?: boolean } | null;
  if (!profile?.id || !profile.approved || !profile.active) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  const [{ data: r }, { data: m }] = await Promise.all([
    sb.from("ct_rounds").select("year, status").eq("id", round).maybeSingle(),
    sb.from("ct_members").select("self_status").eq("round_id", round).eq("staff_id", profile.id).maybeSingle(),
  ]);
  if (!r || !m) return NextResponse.json({ error: "ท่านไม่อยู่ในรายชื่อผู้รับการประเมินของรอบนี้" }, { status: 403 });
  if (r.status !== "open" || m.self_status === "submitted") return NextResponse.json({ error: "แนบไฟล์ได้เฉพาะระหว่างประเมินตนเอง" }, { status: 403 });

  const who = `${profile.prefix ?? ""}${profile.first_name ?? ""} ${profile.last_name ?? ""}`.trim();
  const origin = req.headers.get("origin") || new URL(req.url).origin;
  try {
    const setup = await getDriveSetup();
    const parentId = await folderResolver(setup.folderId, { firstParent: setup.mode === "oauth" ? "root" : setup.folderId })(
      ctFolderSteps(r.year as number, profile.id, who),
    );
    const uploadUrl = await createUploadSession({
      name: `ประเมินอัตราจ้าง ${r.year} ${who} - ${name}`.slice(0, 250), size, mime, origin, parentId,
      appProperties: { kind: "ct", round, uploader: profile.id },
    });
    return NextResponse.json({ uploadUrl, mime });
  } catch (e) {
    console.error("ct upload-session", e);
    if (e instanceof DriveSetupError) return NextResponse.json({ error: e.message }, { status: 503 });
    return NextResponse.json({ error: "เปิดการอัปโหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
  }
}
