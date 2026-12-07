// นิเทศภายใน: ข้อคำถาม คะแนนรวม/รายด้าน ระดับ และขั้นถัดไป (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { formQuestions, nextStep, periodText, ratingOf, scoreSummary } from "../src/lib/supervision.ts";

const items = [{ topic: "ด้าน ก", subs: ["ข้อ 1", "ข้อ 2"] }, { topic: "ด้าน ข", subs: ["ข้อ 3"] }];

test("รหัสข้อคำถาม หัวข้อ.ข้อ (ตรงกับ sup_form_questions)", () => {
  assert.deepEqual(formQuestions(items).map((q) => q.id), ["1.1", "1.2", "2.1"]);
  assert.equal(formQuestions(items)[2].topic, "ด้าน ข");
});

test("คะแนนรวม รายด้าน และระดับ", () => {
  const q = formQuestions(items);
  const s = scoreSummary(q, { "1.1": 5, "1.2": 4, "2.1": 3 });
  assert.equal(s.raw, 12);
  assert.equal(s.max, 15);
  assert.equal(s.percent, 80);
  assert.equal(s.rating, "ดีมาก");
  assert.deepEqual(s.sections.map((x) => [x.topic, x.score, x.max, x.percent]), [["ด้าน ก", 9, 10, 90], ["ด้าน ข", 3, 5, 60]]);
});

test("ยังให้คะแนนไม่ครบ: คิดเฉพาะข้อที่ตอบ ค่าผิดช่วงไม่นับ", () => {
  const s = scoreSummary(formQuestions(items), { "1.1": 5, "1.2": 9 });
  assert.equal(s.answered, 1);
  assert.equal(s.total, 3);
  assert.equal(s.percent, 100);
  assert.equal(scoreSummary(formQuestions(items), {}).percent, null);
});

test("เกณฑ์ระดับ (ตั้งค่าได้)", () => {
  assert.equal(ratingOf(90), "ดีเยี่ยม");
  assert.equal(ratingOf(89.99), "ดีมาก");
  assert.equal(ratingOf(70), "ดี");
  assert.equal(ratingOf(69), "พอใช้");
  assert.equal(ratingOf(85, { excellent: 85, very_good: 75, good: 60 }), "ดีเยี่ยม");
});

test("ขั้นถัดไปตามบทบาท", () => {
  const b = { status: "confirmed", doc_status: null, obs_date: "2026-12-10" };
  assert.match(nextStep(b, "2026-12-07", "owner")!, /ส่งแผน/);
  assert.equal(nextStep({ ...b, doc_status: "passed" }, "2026-12-07", "owner"), "รอวันนิเทศ");
  assert.match(nextStep({ ...b, doc_status: "passed" }, "2026-12-10", "owner")!, /ภาพกิจกรรม/);
  assert.match(nextStep({ ...b, doc_status: "pending" }, "2026-12-07", "supervisor")!, /ตรวจเอกสาร/);
  assert.match(nextStep({ ...b, doc_status: "passed" }, "2026-12-11", "supervisor")!, /บันทึกผล/);
  assert.match(nextStep({ status: "completed", doc_status: "passed", obs_date: "2026-12-10" }, "2026-12-11", "owner")!, /รับทราบ/);
  assert.equal(nextStep({ status: "completed", doc_status: "passed", obs_date: "2026-12-10", acknowledged: true }, "2026-12-11", "owner"), null);
});

test("ข้อความคาบ/เวลา", () => {
  assert.equal(periodText(2, "09:30:00", "10:30:00"), "คาบ 2 · 09:30–10:30 น.");
  assert.equal(periodText(null, "15:30:00", "16:00:00"), "นอกคาบ · 15:30–16:00 น.");
});
