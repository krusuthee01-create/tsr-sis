// นำเข้า วPA ระบบเดิม (ข้อมูลสมมติทั้งหมด)
import { test } from "node:test";
import assert from "node:assert/strict";
import { paRows, parsePa, legacyDateTime } from "../src/lib/pa-import.ts";

const sheets: Record<string, unknown[][]> = {
  Teachers: [["id", "name", "position", "homeroom", "phone", "password", "role"], ["T001", "นางสมมติ  ทดสอบ", "ครูชำนาญการ", "ป.1/1", "", "SECRET-1", ""]],
  Submissions: [
    ["id", "date", "name", "subject", "year", "round", "docType", "file", "fileUrl", "status", "externalLink", "teacherId", "note"],
    [1, "2026-05-18 10:00:00", "นางสมมติ ทดสอบ", "ภาษาไทย", 2569, "PA1", "ข้อตกลง", "a.pdf", "https://drive.google.com/file/d/abc", "รับทราบ", "", "", ""],
    ["SUB2", "2026-09-01 09:00:00", "", "ภาษาไทย", 2569, "PA3", "สรุป", "b.pdf", "https://drive.google.com/file/d/def", "ประเมินแล้ว", "", "T001", ""],
    ["SUB3", "2026-09-01 09:00:00", "นางอื่น", "", 2569, "PA9", "x", "", "https://x", "รอตรวจ", "", "", ""],
  ],
  Evaluations: [
    ["subId", "comm1Name", "comm1Score", "comm2Name", "comm2Score", "comm3Name", "comm3Score", "avgScore", "result", "timestamp"],
    ["SUB2", "นายประธาน สมมติ", 95, "นางกรรมการ หนึ่ง", 92, "นางกรรมการ สอง", 90, 92.33, "ผ่านเกณฑ์", "2026-09-11 09:17:00"],
    ["SUBX", "ก", 90, "ข", 90, "ค", 90, 90, "ผ่านเกณฑ์", ""],
  ],
  Settings: [["Key", "Value"], ["isOpen", true], ["adminPassword", "SECRET-2"], ["currentYear", 2570], ["pa1Mode", "open"], ["pa1Start", "2026-10-01"], ["pa2Mode", "closed"]],
};
const read = (n: string) => paRows(sheets[n] ?? null);

test("ไม่อ่านคอลัมน์/แถวรหัสผ่าน", () => {
  assert.equal(JSON.stringify(read("Teachers")).includes("SECRET"), false);
  const r = parsePa(read);
  assert.equal(JSON.stringify(r).includes("SECRET"), false);
});

test("รายการส่ง: ใช้ชื่อจาก teacherId เมื่อไม่มีชื่อ และข้ามแถวที่ผิด", () => {
  const r = parsePa(read);
  assert.equal(r.submissions.length, 2);
  assert.equal(r.submissions[1].owner, "นางสมมติ ทดสอบ");
  assert.equal(r.submissions[0].legacy_id, "pa:1");
  assert.equal(r.submissions[0].acknowledged, true);
  assert.equal(r.skipped.badSubmissions, 1);
});

test("ผลประเมิน: ผูกกับปีและเจ้าของจากรายการส่ง", () => {
  const r = parsePa(read);
  assert.equal(r.evaluations.length, 1);
  assert.deepEqual(r.evaluations[0].members.map((m) => m.total), [95, 92, 90]);
  assert.equal(r.evaluations[0].year, 2569);
  assert.equal(r.skipped.unlinkedEvaluations, 1);
});

test("ตั้งค่า: ปีปัจจุบันและโหมดรอบ", () => {
  const r = parsePa(read);
  assert.equal(r.settings?.year, 2570);
  assert.equal(r.settings?.pa1_start, "2026-10-01");
  assert.equal(r.settings?.pa2_mode, "closed");
});

test("วันเวลา", () => {
  assert.equal(legacyDateTime("2026-05-18 10:00:00"), "2026-05-18T10:00:00+07:00");
});
