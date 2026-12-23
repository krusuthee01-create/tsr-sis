import { test } from "node:test";
import assert from "node:assert/strict";
import { isTypingTarget, keyboardClosed } from "../src/lib/keyboard.ts";

const el = (tagName: string, type = "", isContentEditable = false, readOnly = false) => ({ tagName, type, isContentEditable, readOnly });

test("isTypingTarget: ช่องที่เปิดแป้นพิมพ์บนจอ", () => {
  for (const t of ["text", "search", "email", "url", "tel", "number", "password", "date", "time", ""]) assert.equal(isTypingTarget(el("INPUT", t)), true, t);
  assert.equal(isTypingTarget(el("TEXTAREA")), true);
  assert.equal(isTypingTarget(el("DIV", "", true)), true);
});

test("isTypingTarget: ปุ่ม ช่องติ๊ก และช่องอ่านอย่างเดียวไม่นับ", () => {
  for (const t of ["checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "image", "hidden"]) assert.equal(isTypingTarget(el("INPUT", t)), false, t);
  assert.equal(isTypingTarget(el("BUTTON")), false);
  assert.equal(isTypingTarget(el("SELECT")), false);
  assert.equal(isTypingTarget(el("INPUT", "text", false, true)), false);
  assert.equal(isTypingTarget(null), false);
});

test("keyboardClosed: แป้นพิมพ์ปิดเมื่อพื้นที่มองเห็นกลับมาเกือบเต็มจอ", () => {
  assert.equal(keyboardClosed(844, 844), true);
  assert.equal(keyboardClosed(844, 810), true);
  assert.equal(keyboardClosed(844, 500), false);
});
