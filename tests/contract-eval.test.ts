import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FORM, formErrors, itemKeys, levelOf, totalOf, isRecommendation, suggestRecommendation, type CtForm } from "../src/lib/contract-eval.ts";

const all = (f: CtForm, n: number) => Object.fromEntries(itemKeys(f).map((k) => [k, n]));

test("แบบตั้งต้นถูกต้อง 3 ด้าน 13 ข้อ รวม 100", () => {
  assert.deepEqual(formErrors(DEFAULT_FORM), []);
  assert.equal(DEFAULT_FORM.domains.length, 3);
  assert.equal(itemKeys(DEFAULT_FORM).length, 13);
  assert.equal(DEFAULT_FORM.domains.flatMap((d) => d.items).reduce((s, i) => s + i.weight, 0), 100);
});

test("formErrors จับรหัสซ้ำ น้ำหนักไม่ครบ และด้านว่าง", () => {
  const one = (w: number, key = "a"): CtForm => ({ domains: [{ key: "d1", title: "ด้าน", items: [{ key, title: "ข้อ", weight: w }] }] });
  assert.ok(formErrors(one(99)).some((e) => e.includes("100")));
  assert.ok(formErrors({ domains: [{ key: "d1", title: "ด้าน", items: [{ key: "a", title: "ก", weight: 50 }, { key: "a", title: "ข", weight: 50 }] }] }).some((e) => e.includes("ซ้ำ")));
  assert.ok(formErrors({ domains: [{ key: "d1", title: "ด้าน", items: [] }] }).length > 0);
  assert.ok(formErrors({ domains: [] }).length > 0);
  assert.ok(formErrors(null).length > 0);
  assert.deepEqual(formErrors(one(100)), []);
});

test("totalOf: ระดับ 5 = 100 · ระดับ 3 = 60 · ไม่ครบ = null", () => {
  assert.equal(totalOf(DEFAULT_FORM, all(DEFAULT_FORM, 5)), 100);
  assert.equal(totalOf(DEFAULT_FORM, all(DEFAULT_FORM, 3)), 60);
  const partial = all(DEFAULT_FORM, 4);
  delete partial.d3_5;
  assert.equal(totalOf(DEFAULT_FORM, partial), null);
});

test("levelOf ตามเกณฑ์", () => {
  assert.equal(levelOf(90), "ดีเยี่ยม");
  assert.equal(levelOf(89.99), "ดีมาก");
  assert.equal(levelOf(70), "ดี");
  assert.equal(levelOf(60), "พอใช้");
  assert.equal(levelOf(59.5), "ควรปรับปรุง");
});

test("ข้อเสนอเริ่มต้นตามคะแนน", () => {
  assert.equal(suggestRecommendation(70), "renew");
  assert.equal(suggestRecommendation(69.99), "renew_develop");
  assert.equal(suggestRecommendation(60), "renew_develop");
  assert.equal(suggestRecommendation(59), "not_renew");
  assert.ok(isRecommendation("renew"));
  assert.ok(!isRecommendation("fire"));
});

test("ctFolderSteps: โฟลเดอร์ Drive ตามปีและครู", async () => {
  const { ctFolderSteps } = await import("../src/app/(app)/contract-eval/folders.ts");
  const id = "c7f17719-d569-4232-8d5c-795422348416";
  assert.deepEqual(ctFolderSteps(2569, id, "นางครู/ทดสอบ"), [
    { path: "ct", name: "SIS - ประเมินครูอัตราจ้าง" },
    { path: "ct/2569", name: "ปี 2569" },
    { path: `ct/2569/${id}`, name: "นางครู ทดสอบ" },
  ]);
  assert.throws(() => ctFolderSteps(1999, id, "ก"));
  assert.throws(() => ctFolderSteps(2569, "../x", "ก"));
});

test("เมนูประเมินครูอัตราจ้างเห็นเฉพาะผู้เกี่ยวข้อง", async () => {
  const { navFor } = await import("../src/components/nav-items.ts");
  assert.ok(!navFor(["teacher"]).some((i) => i.href === "/contract-eval"));
  assert.ok(!navFor(["admin"]).some((i) => i.href === "/contract-eval"));
  const item = navFor(["teacher"], ["contract_eval"]).find((i) => i.href === "/contract-eval");
  assert.equal(item?.label, "ประเมินครูอัตราจ้าง");
});
