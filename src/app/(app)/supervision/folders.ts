// โฟลเดอร์ใน Google Drive ของไฟล์นิเทศ: SIS - นิเทศภายใน/ปีการศึกษา ภาคเรียน/ชื่อครู
export const SUP_DRIVE_ROOT_NAME = "SIS - นิเทศภายใน";

export function supFolderSteps(year: number, term: number, staffId: string, teacherName: string): { path: string; name: string }[] {
  if (!Number.isInteger(year) || year < 2400 || year > 2700 || ![1, 2].includes(term)) throw new Error("ปีการศึกษา/ภาคเรียนไม่ถูกต้อง");
  if (!/^[0-9a-f-]{36}$/i.test(staffId)) throw new Error("ข้อมูลโฟลเดอร์ไม่ถูกต้อง");
  const name = teacherName.replace(/[\\/]/g, " ").trim() || "ไม่ระบุชื่อ";
  return [
    { path: "supervision", name: SUP_DRIVE_ROOT_NAME },
    { path: `supervision/${year}-${term}`, name: `ปีการศึกษา ${year} ภาคเรียนที่ ${term}` },
    { path: `supervision/${year}-${term}/${staffId.toLowerCase()}`, name: name.slice(0, 120) },
  ];
}
