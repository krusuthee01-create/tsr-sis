import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_EVIDENCE, paDomainGroups, paFiscalRange, type StaffEvidence } from "../src/lib/evidence.ts";

test("paFiscalRange: ปีงบ 2569 = 1 ต.ค. 2568 ถึง 30 ก.ย. 2569", () => {
  assert.deepEqual(paFiscalRange(2569), { from: "2025-10-01", to: "2026-09-30" });
  assert.deepEqual(paFiscalRange(2570), { from: "2026-10-01", to: "2027-09-30" });
});

test("paDomainGroups แยก 3 ด้านตาม PA2", () => {
  const e: StaffEvidence = {
    ...EMPTY_EVIDENCE,
    lesson_plan: { submitted: 4, approved: 3, returned: 1 },
    training: { count: 2, hours: 12 },
    worklogs: 40,
    supervision: [{ id: "x", date: "2026-01-10", percent: 88, rating: "ดีมาก" }],
  };
  const g = paDomainGroups(e);
  assert.deepEqual(g.map((d) => d.id), ["d1", "d2", "d3"]);
  assert.deepEqual(g[0].cards.map((c) => c.key), ["lesson_plan", "post_teaching", "teaching_media", "supervision"]);
  assert.deepEqual(g[1].cards.map((c) => c.key), ["worklogs"]);
  assert.deepEqual(g[2].cards.map((c) => c.key), ["training", "plc", "achievements"]);
  assert.equal(g[0].cards[0].value, "4 ชิ้น");
  assert.equal(g[0].cards[3].sub, "ล่าสุด 88% (ดีมาก)");
  assert.equal(g[2].cards[0].value, "12 ชม.");
  assert.equal(g[1].cards[0].value, "40 วัน");
});

test("ไม่มีข้อมูล: ทุกการ์ดเป็น 0 ไม่พัง", () => {
  const g = paDomainGroups(EMPTY_EVIDENCE);
  assert.equal(g[0].cards[0].value, "0 ชิ้น");
  assert.equal(g[0].cards[3].sub, "ยังไม่มีผลประกาศ");
});
