// แดชบอร์ดสารสนเทศแผน/บันทึกหลังสอน (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { pct, formatPct, shareRows, gradeRows, periodLabel, type LessonStats } from "../src/lib/lesson-stats.ts";

const stats: LessonStats = {
  year: 2569, term: null, plan: 414, rec: 246, teachers: 27,
  areas: [
    { name: "ไม่ระบุ", plan: 60, rec: 0 },
    { name: "คณิตศาสตร์", plan: 52, rec: 30 },
    { name: "ภาษาไทย", plan: 302, rec: 216 },
  ],
  grades: [
    { name: "ป.2", plan: 10, rec: 1 }, { name: "ไม่ระบุ", plan: 4, rec: 0 },
    { name: "อ.3", plan: 2, rec: 0 }, { name: "ป.1", plan: 8, rec: 2 }, { name: "อ.1", plan: 1, rec: 0 },
  ],
  periods: [{ year: 2569, term: 2 }, { year: 2569, term: 1 }],
  updated_at: "2026-12-27T02:30:00Z",
};

test("ร้อยละปัดทศนิยม 1 ตำแหน่ง และไม่หารศูนย์", () => {
  assert.equal(pct(52, 414), 12.6);
  assert.equal(pct(1, 3), 33.3);
  assert.equal(pct(0, 0), 0);
  assert.equal(pct(5, 0), 0);
});

test("รูปแบบร้อยละ", () => {
  assert.equal(formatPct(12.6), "12.6%");
  assert.equal(formatPct(5), "5.0%");
  assert.equal(formatPct(100), "100.0%");
});

test("แถวกลุ่มสาระ: เรียงจากแผนมากไปน้อย 'ไม่ระบุ' อยู่ท้าย และร้อยละคิดแยกประเภท", () => {
  const rows = shareRows(stats);
  assert.deepEqual(rows.map((r) => r.name), ["ภาษาไทย", "คณิตศาสตร์", "ไม่ระบุ"]);
  assert.equal(rows[1].planPct, 12.6);
  assert.equal(rows[1].recPct, 12.2);
  assert.equal(rows[2].recPct, 0);
});

test("แถวระดับชั้น: อนุบาลก่อนประถม เรียงตามชั้น 'ไม่ระบุ' อยู่ท้าย", () => {
  assert.deepEqual(gradeRows(stats).map((g) => g.name), ["อ.1", "อ.3", "ป.1", "ป.2", "ไม่ระบุ"]);
});

test("ชื่อช่วงเวลา", () => {
  assert.equal(periodLabel(2569, null), "ทั้งปีการศึกษา 2569");
  assert.equal(periodLabel(2569, 1), "ภาคเรียนที่ 1/2569");
});

test("ไม่มีข้อมูลเลย: แถวว่าง ไม่ล้ม", () => {
  const empty: LessonStats = { ...stats, year: null, plan: 0, rec: 0, teachers: 0, areas: [], grades: [], periods: [], updated_at: null };
  assert.deepEqual(shareRows(empty), []);
  assert.deepEqual(gradeRows(empty), []);
});
