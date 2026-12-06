// หาโฟลเดอร์ย่อยใน Google Drive ตามลำดับ path (สร้างถ้ายังไม่มี) จำ id ไว้ในตาราง saraban_drive_folders — ฝั่งเซิร์ฟเวอร์เท่านั้น
import { supabaseAdmin } from "../supabase/server";
import { createFolder, folderUsable } from "./drive.ts";

export type FolderStep = { path: string; name: string };

/**
 * rootId = คีย์ของชุดโฟลเดอร์ (โฟลเดอร์หลักที่เชื่อมต่อ) · firstParent = ที่สร้างโฟลเดอร์ขั้นแรก (ค่าเริ่มต้น rootId)
 * verify = ตรวจกับ Drive ว่าโฟลเดอร์ยังอยู่ (ไม่อยู่ในถังขยะ) — ปิดได้เมื่อแค่ต้องการอ่าน id ที่จำไว้
 */
export function folderResolver(rootId: string, opts: { firstParent?: string; verify?: boolean } = {}) {
  const sb = supabaseAdmin();
  const verify = opts.verify ?? true;
  const known = new Map<string, string>();

  async function step(path: string, name: string, parentId: string): Promise<string> {
    const hit = known.get(path);
    if (hit) return hit;
    const { data } = await sb.from("saraban_drive_folders").select("folder_id").eq("root_id", rootId).eq("path", path).maybeSingle();
    let id = (data as { folder_id: string } | null)?.folder_id ?? null;
    if (id && verify && !(await folderUsable(id))) {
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
    known.set(path, id);
    return id;
  }

  return async (steps: FolderStep[]): Promise<string> => {
    let parent = opts.firstParent ?? rootId;
    for (const s of steps) parent = await step(s.path, s.name, parent);
    return parent;
  };
}

/** id ที่จำไว้ของ path (ไม่สร้าง ไม่เรียก Drive) */
export async function knownFolderId(rootId: string, path: string): Promise<string | null> {
  const { data } = await supabaseAdmin().from("saraban_drive_folders").select("folder_id").eq("root_id", rootId).eq("path", path).maybeSingle();
  return (data as { folder_id: string } | null)?.folder_id ?? null;
}
