// โฟลเดอร์ใน Google Drive ของไฟล์หลักฐานประเมินครูอัตราจ้าง: SIS - ประเมินครูอัตราจ้าง/ปี พ.ศ./ชื่อครู
export const CT_DRIVE_ROOT_NAME = "SIS - ประเมินครูอัตราจ้าง";

export function ctFolderSteps(year: number, staffId: string, teacherName: string): { path: string; name: string }[] {
  if (!Number.isInteger(year) || year < 2500 || year > 2700) throw new Error("ปีไม่ถูกต้อง");
  if (!/^[0-9a-f-]{36}$/i.test(staffId)) throw new Error("ข้อมูลโฟลเดอร์ไม่ถูกต้อง");
  const name = teacherName.replace(/[\\/]/g, " ").trim() || "ไม่ระบุชื่อ";
  return [
    { path: "ct", name: CT_DRIVE_ROOT_NAME },
    { path: `ct/${year}`, name: `ปี ${year}` },
    { path: `ct/${year}/${staffId.toLowerCase()}`, name: name.slice(0, 120) },
  ];
}
