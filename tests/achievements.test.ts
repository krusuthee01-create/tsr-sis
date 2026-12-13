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
