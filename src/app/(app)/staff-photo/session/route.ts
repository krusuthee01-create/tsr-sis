import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { createUploadSession, DriveSetupError, getDriveSetup } from "@/lib/saraban/drive";
import { folderResolver } from "@/lib/saraban/drive-folders";
import { isStaffId, PHOTO_MAX_BYTES, photoFileName, photoFolderSteps } from "@/lib/staff-photo";

/**
 * เปิด resumable upload session ของ Google Drive สำหรับรูปโปรไฟล์ (เบราว์เซอร์ PUT ไฟล์ตรงเข้า Drive)
 * body: {staff, size} — อัปโหลดได้เฉพาะรูปของตนเอง หรือผู้ดูแลระบบอัปโหลดแทน
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { staff?: unknown; size?: unknown } | null;
  const staffId = body?.staff;
  const size = typeof body?.size === "number" ? body.size : NaN;
  if (!isStaffId(staffId) || !Number.isInteger(size) || size <= 0) return NextResponse.json({ error: "ข้อมูลรูปไม่ถูกต้อง" }, { status: 400 });
  if (size > PHOTO_MAX_BYTES) return NextResponse.json({ error: "รูปมีขนาดใหญ่เกินไป" }, { status: 413 });

  const sb = await supabaseServer();
  const { data: me } = await sb.rpc("my_profile");
  const profile = me as { id?: string; roles?: string[]; approved?: boolean; active?: boolean } | null;
  if (!profile?.id || !profile.approved || !profile.active) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  if (staffId !== profile.id && !profile.roles?.includes("admin")) {
    return NextResponse.json({ error: "เปลี่ยนได้เฉพาะรูปของตนเอง หรือผู้ดูแลระบบ" }, { status: 403 });
  }
  const { data: who } = await sb.from("staff").select("prefix, first_name, last_name").eq("id", staffId).maybeSingle();
  if (!who) return NextResponse.json({ error: "ไม่พบบุคลากร" }, { status: 404 });
  const name = `${who.prefix ?? ""}${who.first_name} ${who.last_name}`.trim();

  const origin = req.headers.get("origin") || new URL(req.url).origin;
  try {
    const setup = await getDriveSetup();
    const parentId = await folderResolver(setup.folderId, { firstParent: setup.mode === "oauth" ? "root" : setup.folderId })(photoFolderSteps());
    const uploadUrl = await createUploadSession({
      name: photoFileName(name), size, mime: "image/jpeg", origin, parentId,
      appProperties: { kind: "staff_photo", staff: staffId, uploader: profile.id },
    });
    return NextResponse.json({ uploadUrl });
  } catch (e) {
    console.error("staff photo session", e);
    const msg = e instanceof DriveSetupError
      ? "ยังไม่ได้เชื่อมต่อ Google Drive — ผู้ดูแลต้องเชื่อมต่อที่หน้าตั้งค่าสารบรรณก่อน"
      : "เปิดการอัปโหลดกับ Google Drive ไม่สำเร็จ ลองใหม่อีกครั้ง";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
