import { test } from "node:test";
import assert from "node:assert/strict";
import { PA2_ITEM_IDS, expectedLevel, fiscalYearOf, resultOf, roundStatus, scoreOf, type PaSettings } from "../src/lib/pa.ts";

const all = (lv: number) => Object.fromEntries(PA2_ITEM_IDS.map((id) => [id, lv]));

test("แบบ PA2 มี 15 ตัวชี้วัด", () => {
  assert.equal(PA2_ITEM_IDS.length, 15);
  assert.equal(PA2_ITEM_IDS[0], "1_1");
  assert.equal(PA2_ITEM_IDS[14], "3_3");
});

test("คะแนน: ระดับ 4 ทุกข้อ = 60, ระดับ 3 = 45 + ส่วนที่ 2", () => {
  const a = scoreOf({ workload_ok: true, items: all(4), method: 19, quant: 10, qual: 9.5 });
  assert.deepEqual([a.part1, a.part2, a.total, a.missing.length], [60, 38.5, 98.5, 0]);
  const b = scoreOf({ workload_ok: true, items: all(3), method: 15, quant: 8, qual: 8 });
  assert.equal(b.total, 76);
});

test("คะแนน: บอกสิ่งที่ยังขาด", () => {
  const s = scoreOf({ workload_ok: null, items: { "1_1": 4 }, method: 25, quant: null, qual: 5 });
  assert.equal(s.answered, 1);
  assert.equal(s.missing.length, 4);
});

test("ผ่านเกณฑ์ต้องได้ทุกคน ≥ 70 และเฉลี่ย ≥ 70", () => {
  assert.deepEqual(resultOf([90, 90, 69]), { avg: 83, passed: false });
  assert.deepEqual(resultOf([70, 70, 70]), { avg: 70, passed: true });
  assert.equal(resultOf([90, 90]), null);
});

test("ระดับที่คาดหวังตามวิทยฐานะ", () => {
  assert.equal(expectedLevel("ชำนาญการพิเศษ").level, "ริเริ่ม พัฒนา");
  assert.equal(expectedLevel(null, "ครูชำนาญการ").level, "แก้ไขปัญหา");
  assert.equal(expectedLevel(null, "ครู คศ.1").level, "ปรับประยุกต์");
  assert.equal(expectedLevel("เชี่ยวชาญ").level, "คิดค้น ปรับเปลี่ยน");
});

test("ปีงบประมาณเริ่ม 1 ต.ค.", () => {
  assert.equal(fiscalYearOf("2026-09-30"), 2569);
  assert.equal(fiscalYearOf("2026-10-01"), 2570);
});

test("สถานะรอบ: สวิตช์หลัก ปิด อัตโนมัติ", () => {
  const s: PaSettings = { year: 2570, is_current: true, is_open: true, pa1_mode: "auto", pa1_start: "2026-10-01", pa1_end: "2026-11-30",
    pa2_mode: "closed", pa2_start: null, pa2_end: null, pa3_mode: "open", pa3_start: null, pa3_end: null };
  assert.equal(roundStatus(s, "PA1", "2026-09-30").open, false);
  assert.equal(roundStatus(s, "PA1", "2026-10-15").open, true);
  assert.match(roundStatus(s, "PA1", "2026-12-01").reason, /หมดเขต/);
  assert.equal(roundStatus(s, "PA2", "2026-10-15").open, false);
  assert.equal(roundStatus(s, "PA3", "2026-10-15").open, true);
  assert.equal(roundStatus({ ...s, is_open: false }, "PA3", "2026-10-15").open, false);
});
