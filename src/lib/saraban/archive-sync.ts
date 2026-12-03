// ย้ายไฟล์ของหนังสือเข้า/ออกแฟ้มจัดเก็บบน Google Drive (ฝั่งเซิร์ฟเวอร์เท่านั้น)
// เข้าแฟ้ม: โฟลเดอร์หลัก/แฟ้มจัดเก็บ/ปี/กลุ่มงาน พร้อมนำหน้าชื่อไฟล์ด้วยเลขรับ · ออกจากแฟ้ม (นำกลับ/ลบ): กลับโฟลเดอร์หลัก
// ย้าย ไม่คัดลอก — id ไฟล์เดิม ระบบเปิดไฟล์ได้ตามเดิม · ไม่สำเร็จ ลองใหม่คืนถัดไป (สูงสุด 5 ครั้ง)
import { supabaseAdmin } from "../supabase/server";
import { archivedFileName, archiveFolderSteps, createFolder, DriveSetupError, folderUsable, getDriveSetup, moveFile } from "./drive.ts";

type QueueRow = {
  book_id: string;
  year: number;
  receive_no: number;
  category: string;
  to_archive: boolean;
  files: { id: string; drive_file_id: string; name: string; kind: string }[];
};

export type SyncResult = { moved: number; failed: number; error?: string };

/** หาโฟลเดอร์ (สร้างถ้ายังไม่มี) — จำโฟลเดอร์ที่ตรวจแล้วในรอบนี้ไว้ */
function folderResolver(rootId: string) {
  const sb = supabaseAdmin();
  const verified = new Map<string, string>();

  async function step(path: string, name: string, parentId: string): Promise<string> {
    const hit = verified.get(path);
    if (hit) return hit;
    const { data } = await sb.from("saraban_drive_folders").select("folder_id").eq("root_id", rootId).eq("path", path).maybeSingle();
    let id = (data as { folder_id: string } | null)?.folder_id ?? null;
    if (id && !(await folderUsable(id))) {
      await sb.from("saraban_drive_folders").delete().eq("root_id", rootId).eq("path", path);
      id = null;
    }
    if (!id) {
      id = await createFolder(name, parentId);
      const { error } = await sb.from("saraban_drive_folders").insert({ root_id: rootId, path, folder_id: id });
      if (error) {
        // อีกงานสร้างไว้พร้อมกัน: ใช้ของที่บันทึกก่อน
        const { data: again } = await sb.from("saraban_drive_folders").select("folder_id").eq("root_id", rootId).eq("path", path).maybeSingle();
        id = (again as { folder_id: string } | null)?.folder_id ?? id;
      }
    }
    verified.set(path, id);
    return id;
  }

  return async (year: number, category: string): Promise<string> => {
    let parent = rootId;
    for (const s of archiveFolderSteps(year, category)) parent = await step(s.path, s.name, parent);
    return parent;
  };
}

/** ย้ายไฟล์ตามคิว (หนังสือที่สถานะแฟ้มจัดเก็บยังไม่ตรงกับ Drive) */
export async function syncDriveArchive(limit = 50): Promise<SyncResult> {
  let rootId: string;
  try {
    rootId = (await getDriveSetup()).folderId;
  } catch (e) {
    return { moved: 0, failed: 0, error: e instanceof DriveSetupError ? e.message : "อ่านการเชื่อมต่อ Google Drive ไม่สำเร็จ" };
  }
  const sb = supabaseAdmin();
  const { data, error } = await sb.rpc("saraban_drive_sync_queue", { p_limit: limit });
  if (error) {
    console.error("saraban_drive_sync_queue", error);
    return { moved: 0, failed: 0, error: "อ่านคิวย้ายไฟล์ไม่สำเร็จ" };
  }
  const folderFor = folderResolver(rootId);
  let moved = 0;
  let failed = 0;
  for (const b of (data ?? []) as QueueRow[]) {
    try {
      const target = b.to_archive ? await folderFor(b.year, b.category) : rootId;
      for (const f of b.files) {
        await moveFile(f.drive_file_id, target, b.to_archive ? archivedFileName(b.receive_no, b.year, f.name) : undefined);
      }
      await sb.rpc("saraban_drive_mark", { p_book: b.book_id, p_archived: b.to_archive, p_ok: true });
      moved++;
    } catch (e) {
      console.error("saraban drive archive", b.book_id, e);
      await sb.rpc("saraban_drive_mark", { p_book: b.book_id, p_archived: b.to_archive, p_ok: false });
      failed++;
      if (e instanceof DriveSetupError) return { moved, failed, error: e.message };
    }
  }
  return { moved, failed };
}
