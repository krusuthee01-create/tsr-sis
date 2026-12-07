// โฟลเดอร์ใน Google Drive ของไฟล์ วPA: SIS - วPA/ปีงบประมาณ/ชื่อครู · แบบฟอร์ม: SIS - วPA/แบบฟอร์ม
export const PA_DRIVE_ROOT_NAME = "SIS - วPA";

export function paFolderSteps(year: number, staffId: string, teacherName: string): { path: string; name: string }[] {
  if (!Number.isInteger(year) || year < 2400 || year > 2700) throw new Error("ปีงบประมาณไม่ถูกต้อง");
  if (!/^[0-9a-f-]{36}$/i.test(staffId)) throw new Error("ข้อมูลโฟลเดอร์ไม่ถูกต้อง");
  const name = teacherName.replace(/[\\/]/g, " ").trim() || "ไม่ระบุชื่อ";
  return [
    { path: "pa", name: PA_DRIVE_ROOT_NAME },
    { path: `pa/${year}`, name: `ปีงบประมาณ ${year}` },
    { path: `pa/${year}/${staffId.toLowerCase()}`, name: name.slice(0, 120) },
  ];
}

export function paFormFolderSteps(): { path: string; name: string }[] {
  return [
    { path: "pa", name: PA_DRIVE_ROOT_NAME },
    { path: "pa/forms", name: "แบบฟอร์มและคู่มือ" },
  ];
}
