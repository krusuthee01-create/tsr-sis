import { test } from "node:test";
import assert from "node:assert/strict";
import { calculate, effectiveDate, increment, isCivilTeacher, nameKey, normalizeResult, pool, rankFor, warnings, type SalaryBase } from "../src/lib/salary.ts";

// ฐานตามตาราง ก.ค.ศ. (ข้อมูลสาธารณะ) · ตัวเลขเงินเดือนในไฟล์นี้เป็นค่าสมมติ
const K3: SalaryBase = { rank: "คศ.3", seq: 3, lower_min: 19860, lower_max: 40270, lower_base: 37200, upper_min: 40280, upper_max: 58390, upper_base: 49330 };
const K2: SalaryBase = { rank: "คศ.2", seq: 2, lower_min: 16190, lower_max: 30200, lower_base: 30200, upper_min: 30210, upper_max: 41620, upper_base: 35270 };

test("อันดับจากวิทยฐานะและตำแหน่ง", () => {
  assert.equal(rankFor("ครู", "ชำนาญการพิเศษ"), "คศ.3");
  assert.equal(rankFor("ครู คศ.2", "ชำนาญการ"), "คศ.2");
  assert.equal(rankFor("รองผู้อำนวยการ", "ชำนาญการ"), "คศ.2");
  assert.equal(rankFor("ครู", "ครู คศ.1"), "คศ.1");
  assert.equal(rankFor("ครู", ""), "คศ.1");
  assert.equal(rankFor("ครูผู้ช่วย", null), "ครูผู้ช่วย");
  assert.equal(rankFor("ครู", "เชี่ยวชาญ"), "คศ.4");
  assert.equal(rankFor("ครู", "เชี่ยวชาญพิเศษ"), "คศ.5");
  assert.equal(rankFor("ครูอัตราจ้าง", ""), null);
  assert.equal(rankFor("พนักงานราชการ", ""), null);
});

test("ข้าราชการครูที่เข้ารอบอัตโนมัติ", () => {
  assert.ok(isCivilTeacher("ครู"));
  assert.ok(isCivilTeacher("รองผู้อำนวยการ"));
  assert.ok(isCivilTeacher("ครูผู้ช่วย"));
  assert.ok(!isCivilTeacher("ครูอัตราจ้าง"));
  assert.ok(!isCivilTeacher("ครูพี่เลี้ยงเด็กพิการ"));
  assert.ok(!isCivilTeacher("ผู้อำนวยการโรงเรียนสมมติ"));
  assert.ok(!isCivilTeacher("เจ้าหน้าที่ธุรการ"));
  assert.ok(!isCivilTeacher(null));
});

test("ปัดขึ้นเป็นหลักสิบ", () => {
  assert.equal(increment(49330, 2.97), 1470); // 1,465.10 → 1,470
  assert.equal(increment(35270, 2.97), 1050); // 1,047.52 → 1,050
  assert.equal(increment(50000, 3), 1500);    // ลงตัวพอดี ไม่ปัดเพิ่ม
  assert.equal(increment(37200, 2.84), 1060); // 1,056.48 → 1,060
  assert.equal(increment(49330, 0), 0);
});

test("เลือกฐานช่วงบน/ล่าง และเงินเดือนใหม่", () => {
  const up = calculate(K3, 53360, 2.97);
  assert.equal(up.band, "upper"); assert.equal(up.base, 49330);
  assert.equal(up.inc, 1470); assert.equal(up.newSalary, 54830); assert.equal(up.specialPay, 0);
  assert.equal(up.raw, 1465.1);
  const low = calculate(K3, 40270, 3);
  assert.equal(low.band, "lower"); assert.equal(low.base, 37200);
  assert.equal(calculate(K3, 40280, 3).band, "upper"); // ขั้นต่ำช่วงบนพอดี = ช่วงบน
  assert.equal(calculate(K2, 33550, 2.97).inc, 1050);
});

test("เงินเดือนเต็มขั้น: ส่วนเกินเป็นค่าตอบแทนพิเศษ", () => {
  const near = calculate(K3, 58000, 2);
  assert.equal(near.inc, 990); assert.equal(near.newSalary, 58390); assert.equal(near.specialPay, 600);
  const full = calculate(K3, 58390, 2);
  assert.equal(full.newSalary, 58390); assert.equal(full.specialPay, 990);
});

test("วงเงิน 3%", () => {
  const p = pool([{ old_salary: 50000, inc_amount: 1500 }, { old_salary: 30000, inc_amount: 1000 }], 3);
  assert.equal(p.total, 80000); assert.equal(p.limit, 2400); assert.equal(p.used, 2500); assert.equal(p.left, -100);
  assert.equal(p.usedPct, 3.13);
});

test("คำเตือนรายแถว", () => {
  assert.deepEqual(warnings({ old_salary: 53360, percent: 2.97, inc_amount: 1470, new_salary: 54830, rank: "คศ.3" }, K3), []);
  assert.ok(warnings({ old_salary: 53360, percent: 7, inc_amount: 3460, new_salary: 56820 }, K3).some((w) => w.includes("เกิน 6")));
  assert.ok(warnings({ old_salary: 53360, percent: 2.97, inc_amount: 1460, new_salary: 54820 }, K3).some((w) => w.includes("คำนวณได้")));
  assert.ok(warnings({ old_salary: 53360, percent: 2, inc_amount: 1000, new_salary: 54000 }, K3).includes("ตัวเลขไม่สมดุล"));
  assert.ok(warnings({ old_salary: 1, percent: 2, inc_amount: 1, new_salary: 2, rank: null }, null).includes("ยังไม่ระบุอันดับ"));
});

test("วันที่มีผล ระดับผลเดิม และคีย์ชื่อ", () => {
  assert.equal(effectiveDate(2569, 1), "2026-04-01");
  assert.equal(effectiveDate(2569, 2), "2026-10-01");
  assert.equal(normalizeResult("ปรับปรุง"), "ต้องปรับปรุง");
  assert.equal(normalizeResult(" ดีเด่น "), "ดีเด่น");
  assert.equal(normalizeResult("เยี่ยม"), null);
  assert.equal(nameKey("นางสาวสมมติ  นามสกุล"), "สมมตินามสกุล");
  assert.equal(nameKey("ว่าที่ร้อยตรี นายจำลอง ทดสอบ"), "จำลองทดสอบ");
});

import { parseLegacy } from "../src/lib/salary-import.ts";

test("นำเข้าจากระบบเดิม: อ่านเฉพาะคอลัมน์ที่ใช้ ไม่ส่งรหัสผ่านออกมา", () => {
  // ข้อมูลสมมติ (เลขอ้างอิงและรหัสผ่านเป็นค่าปลอม)
  const teachers = [
    ["ID", "Name", "Position", "Standing", "Phone", "Password"],
    ["1000000000001", "นางสาวสมมติ ทดสอบ", "ครู คศ.3", "ชำนาญการพิเศษ", "", "fake-pass-1"],
    ["1000000000002", "นายจำลอง ตัวอย่าง", "ครู", "ชำนาญการ", "", "fake-pass-2"],
  ];
  const scores = [
    ["ID", "Year", "Round", "OldSalary", "Percent", "NewSalary", "Result", "BaseSalary", "IncAmount"],
    ["1000000000001", 2569, 1, 53360, 2.97, 54830, "ดีเด่น", 49330, 1470],
    ["1000000000002", 2569, 1, 33550, 2.97, 34600, "ปรับปรุง", 35270, 1050],
    ["1000000000002", 2569, 1, 33550, 2.97, 34600, "ดีเด่น", 35270, 1050],
    ["9999999999999", 2569, 1, 30000, 3, 30900, "ดี", 30200, 900],
    ["1000000000001", 2569, 2, 54830, 3, 99999, "ดีเด่น", 49330, 1480],
  ];
  const { rows, issues } = parseLegacy(teachers, scores);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].key, "สมมติทดสอบ");
  assert.equal(rows[0].rank, "คศ.3");
  assert.equal(rows[1].rank, "คศ.2");
  assert.equal(rows[1].result, "ต้องปรับปรุง");
  assert.ok(!JSON.stringify(rows).includes("fake-pass"), "ต้องไม่มีรหัสผ่าน");
  assert.ok(!JSON.stringify(rows).includes("1000000000001"), "ต้องไม่มีเลขอ้างอิง");
  assert.ok(issues.some((x) => x.includes("ซ้ำ")));
  assert.ok(issues.some((x) => x.includes("ไม่มีครูคนนั้น")));
  assert.ok(issues.some((x) => x.includes("≠")));
  assert.deepEqual(parseLegacy(null, scores).rows, []);
});
