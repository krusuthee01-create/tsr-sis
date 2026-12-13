import { test } from "node:test";
import assert from "node:assert/strict";
import { headline, publicName, resultText, validate, weight } from "../src/lib/achievements.ts";

test("ข้อความผลที่ได้", () => {
  assert.equal(resultText("gold", null), "เหรียญทอง");
  assert.equal(resultText("other", "ดีเด่น"), "ดีเด่น");
  assert.equal(resultText(null, "ผ่านการประเมิน"), "ผ่านการประเมิน");
  assert.equal(headline({ result: "winner", result_note: null, level: "province" }), "ชนะเลิศ · ระดับจังหวัด");
  assert.equal(headline({ result: null, result_note: null, level: null }), "");
});

test("เรียงระดับสูงก่อน แล้วผลดีก่อน", () => {
  assert.ok(weight({ level: "national", result: "participant" }) > weight({ level: "province", result: "winner" }));
  assert.ok(weight({ level: "province", result: "winner" }) > weight({ level: "province", result: "silver" }));
});

test("ชื่อเผยแพร่นักเรียน: ชื่อจริง + ชั้น เท่านั้น", () => {
  assert.equal(publicName({ kind: "student", name: "ด.ช.สมมติ ทดสอบ", class_label: "ป.6/1" }), "สมมติ (ป.6/1)");
  assert.equal(publicName({ kind: "student", name: "เด็กหญิง จำลอง ทดสอบ", class_label: null }), "จำลอง");
  assert.equal(publicName({ kind: "staff", name: "นางครู ทดสอบ", class_label: null }), "นางครู ทดสอบ");
});

test("ตรวจฟอร์ม", () => {
  const base = { category: "competition", title: "แข่งขัน", award_date: "2026-11-20", people: [], for_school: true };
  assert.equal(validate(base), null);
  assert.match(validate({ ...base, for_school: false }) ?? "", /อย่างน้อย 1 คน/);
  assert.match(validate({ ...base, result: "other", result_note: "" }) ?? "", /ระบุผล/);
  assert.match(validate({ ...base, category: "x" }) ?? "", /ประเภท/);
});

test("นับกลุ่มเจ้าของผลงานและตารางระดับ", async () => {
  const { levelMatrix, ownerGroups, peopleCounts } = await import("../src/lib/achievements.ts");
  const st = (id: string, role = "awardee") => ({ kind: "student" as const, student_id: id, staff_id: null, name: `นักเรียน ${id}`, class_label: "ป.6/1", role });
  const tc = (id: string, role = "awardee") => ({ kind: "staff" as const, student_id: null, staff_id: id, name: `ครู ${id}`, class_label: null, role });
  assert.deepEqual(ownerGroups({ for_school: true }, [st("s1"), tc("t1", "coach")]), ["student", "school"]);
  assert.deepEqual(ownerGroups({ for_school: false }, [tc("t1")]), ["staff"]);
  const people = new Map([["a", [st("s1"), st("s2"), tc("t1", "coach")]], ["b", [tc("t1")]], ["c", [st("s1"), tc("t1", "coach"), tc("t2", "coach")]]]);
  const rows = [{ id: "a", level: "province", for_school: true }, { id: "b", level: null, for_school: false }, { id: "c", level: "province", for_school: false }];
  const m = levelMatrix(rows, people);
  assert.equal(m.student.province, 2);
  assert.equal(m.school.province, 1);
  assert.equal(m.staff.none, 1);
  const c = peopleCounts(rows, people);
  assert.equal(c.students, 2, "นักเรียนไม่ซ้ำ");
  assert.equal(c.staff, 1);
  assert.deepEqual(c.coaches.map((x) => [x.name, x.n]), [["ครู t1", 2], ["ครู t2", 1]]);
});
