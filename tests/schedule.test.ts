// ตารางงาน: ผู้รับแจ้งเตือน ข้อความวันเวลา ชั่วโมง เลขรับหนังสือ ICS (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildIcs, hoursBetween, parseBookNo, pushAudience, whenChanged, whenText } from "../src/lib/schedule.ts";

test("pushAudience: ระบุผู้เกี่ยวข้อง / ทุกคนเฉพาะด่วน / ไม่แจ้งตนเอง", () => {
  const all = ["a", "b", "c"];
  assert.deepEqual(pushAudience({ staff_ids: ["a", "b"], owner_id: "c" }, all, "a"), ["b", "c"]);
  assert.deepEqual(pushAudience({ staff_ids: [], owner_id: "b", urgent: false }, all, "a"), ["b"]);
  assert.deepEqual(pushAudience({ staff_ids: [], owner_id: "b", urgent: true }, all, "a"), ["b", "c"]);
  assert.deepEqual(pushAudience({ staff_ids: [], owner_id: null }, all, null), []);
});

test("whenChanged", () => {
  const e = { title: "x", kind: "meeting", starts_on: "2026-12-10", ends_on: "2026-12-10", start_time: "09:00:00", end_time: null, place: "ห้อง 1", staff_ids: [] };
  assert.equal(whenChanged(null, e), true);
  assert.equal(whenChanged({ ...e, start_time: "09:00" }, e), false);
  assert.equal(whenChanged({ ...e, place: "ห้อง 2" }, e), true);
});

test("whenText / hoursBetween / parseBookNo", () => {
  assert.equal(whenText({ starts_on: "2026-12-10", ends_on: "2026-12-10", start_time: "09:00:00", place: "ห้องประชุม" }), "10 ธ.ค. 69 09:00 น. · ห้องประชุม");
  assert.equal(whenText({ starts_on: "2026-12-10", ends_on: "2026-12-11", start_time: null, place: null }), "10 ธ.ค. 69 – 11 ธ.ค. 69");
  assert.equal(hoursBetween("09:00", "12:20"), 3.5);
  assert.equal(hoursBetween("09:00", null), null);
  assert.equal(hoursBetween("12:00", "09:00"), null);
  assert.deepEqual(parseBookNo("123/2568", 2569), { no: 123, year: 2568 });
  assert.deepEqual(parseBookNo(" 45 ", 2569), { no: 45, year: 2569 });
  assert.equal(parseBookNo("abc", 2569), null);
});

test("buildIcs: เวลา/ทั้งวัน escape และพับบรรทัด", () => {
  const s = buildIcs([
    { id: "1", title: "ประชุม, ครู; ทั้งหมด", detail: "บรรทัด1\nบรรทัด2", kind: "meeting", starts_on: "2026-12-10", ends_on: "2026-12-10", start_time: "09:00:00", end_time: "12:00:00", place: "ห้องประชุม", urgent: true, updated_at: "2026-12-01T03:00:00Z" },
    { id: "2", title: "อบรม".repeat(40), detail: null, kind: "training", starts_on: "2026-12-11", ends_on: "2026-12-12", start_time: null, end_time: null, place: null, urgent: false, updated_at: "2026-12-01T03:00:00Z" },
  ], "ตารางงาน", (k) => k);
  const u = s.replace(/\r\n /g, "");
  assert.match(u, /DTSTART;TZID=Asia\/Bangkok:20261210T090000/);
  assert.match(u, /DTEND;TZID=Asia\/Bangkok:20261210T120000/);
  assert.match(u, /SUMMARY:\[ด่วน\] ประชุม\\, ครู\\; ทั้งหมด/);
  assert.match(u, /DESCRIPTION:บรรทัด1\\nบรรทัด2/);
  assert.match(u, /DTSTART;VALUE=DATE:20261211\r\nDTEND;VALUE=DATE:20261213/);
  for (const line of s.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.ok(s.endsWith("END:VCALENDAR\r\n"));
});

test("ชื่อไฟล์แนบภาษาไทยเข้ารหัส/ถอดกลับได้ และพาธเป็น ASCII", async () => {
  const { encodeFileName, decodeFileName } = await import("../src/lib/schedule.ts");
  const enc = encodeFileName("คำสั่งแต่งตั้ง กรรมการ.pdf");
  assert.match(enc, /^[A-Za-z0-9_-]+$/);
  assert.equal(decodeFileName(`e1/1765000000000-${enc}`), "คำสั่งแต่งตั้ง กรรมการ.pdf");
  assert.equal(decodeFileName("e1/legacy.pdf"), "legacy.pdf");
});
