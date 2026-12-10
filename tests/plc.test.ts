// PLC: ชั่วโมง ลิงก์ YouTube ความครบถ้วน การแปลงข้อมูลระบบเดิม (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { legacyTime, parseLegacyPlc } from "../src/lib/plc-import.ts";
import { completeness, durationText, mapLegacy, NEXT_STEP, PLC_ITEMS, plcHours, plcImageSrc, TOPIC_TYPES, youtubeId } from "../src/lib/plc.ts";

test("plcHours ปัดครึ่งชั่วโมง", () => {
  assert.equal(plcHours("15:30", "17:00"), 1.5);
  assert.equal(plcHours("15:30:00", "16:40:00"), 1);
  assert.equal(plcHours("15:30", "16:50"), 1.5);
  assert.equal(plcHours("16:00", "15:00"), null);
  assert.equal(plcHours(null, "15:00"), null);
});

test("youtubeId", () => {
  assert.equal(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://youtu.be/dQw4w9WgXcQ?t=3"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://www.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://example.com/x"), null);
});

test("completeness เตือนข้อว่าง/สั้น และรูปภาพ", () => {
  const r = completeness({ issue: "นักเรียน ป.1 อ่านสะกดคำไม่ได้ 8 คนจาก 25 คน", cause: "สั้น" }, 0);
  assert.equal(r.missing.length, 5);
  assert.deepEqual(r.short, ["2. สาเหตุ"]);
  assert.ok(r.missing.includes("7. รูปภาพประกอบ"));
});

test("ทุกประเภทมีคำถามนำครบ 6 ข้อ · การนิเทศภายในเชื่อมนิเทศได้", () => {
  for (const [k, t] of Object.entries(TOPIC_TYPES)) for (const it of PLC_ITEMS) assert.ok(t.guide[it.key]?.hint, `${k}.${it.key}`);
  assert.equal(TOPIC_TYPES.supervision.label, "การนิเทศภายใน");
  assert.equal(TOPIC_TYPES.supervision.supervision, true);
  assert.equal(NEXT_STEP.problem, "action");
});

test("mapLegacy: PLC-1 / PLC-2 / PLC-3", () => {
  const a = mapLegacy({ FORM_TYPE: "PLC-1", P1_PROBLEM: "อ่านไม่คล่อง", P1_CAUSE: "ขาดการฝึก", P1_SOLUTION: "ฝึกอ่านทุกวัน", P1_TARGET: "อ่านได้", P1_KPI: "ร้อยละ 80", P1_EVAL: "", P1_TARGET_GROUP: "ป.1" });
  assert.equal(a.cycle_step, "problem");
  assert.equal(a.issue, "อ่านไม่คล่อง");
  assert.equal(a.activity, "เป้าหมายที่จะพัฒนา: อ่านได้\nตัวชี้วัดความสำเร็จ: ร้อยละ 80\nกลุ่มเป้าหมาย: ป.1");
  const b = mapLegacy({ FORM_TYPE: "PLC-2", LESSON_TOPIC: "การบวก", P2_PLAN_ELEM: "ครบ", P2_OBJ: "", P2_KPI_ALIGN: "สอดคล้อง", P2_TASK: null, P2_SOL_ACT: "" });
  assert.equal(b.topic_type, "lesson_plan");
  assert.equal(b.issue, "พิจารณาแผนการจัดการเรียนรู้ เรื่อง การบวก");
  assert.deepEqual(b.plan_check, { "0": "ครบ", "2": "สอดคล้อง" });
  const c = mapLegacy({ FORM_TYPE: "PLC-3", P3_PROBLEM: "ป", P3_CAUSE: "ส", P3_SOLUTION: "ว", P3_REFLECT: "สะท้อน" });
  assert.deepEqual([c.cycle_step, c.activity, c.result], ["reflect", "ว", "สะท้อน"]);
});

test("durationText: ชั่วโมง/นาทีจากเวลา หรือจากชั่วโมงที่บันทึก", () => {
  assert.deepEqual(durationText("15:30", "17:15"), { h: 1, m: 45 });
  assert.deepEqual(durationText(null, null, 1.5), { h: 1, m: 30 });
  assert.equal(durationText("16:00", "15:00"), null);
});

test("plcImageSrc: ไฟล์ในระบบ / ภาพย่อ Drive / ไม่รับ path แปลก", () => {
  assert.equal(plcImageSrc("a/1.jpg", { "a/1.jpg": "https://s/x" }), "https://s/x");
  assert.equal(plcImageSrc("https://drive.google.com/file/d/ABCDEFGHIJKL/view", {}, 500), "https://drive.google.com/thumbnail?id=ABCDEFGHIJKL&sz=w500");
  assert.equal(plcImageSrc("javascript:alert(1)", {}), "");
  assert.equal(plcImageSrc("a/2.jpg", {}), "");
});

test("legacyTime: เศษวัน Excel และข้อความ", () => {
  assert.equal(legacyTime(16 / 24), "16:00");
  assert.equal(legacyTime("8.30"), "08:30");
  assert.equal(legacyTime(null), null);
});

test("parseLegacyPlc: ระบบเดิม → รายการนำเข้า (ข้อมูลสมมติ)", () => {
  const serial = (iso: string) => (Date.parse(iso + "T00:00:00Z") / 86400000) + 25569;
  const records = [
    { ID: "PLC-1-2569-0001", FORM_TYPE: "PLC-1", SUBJECT: "ภาษาอังกฤษ", GROUP_NAME: "กลุ่มทดสอบ", ACT_DATE: serial("2569-06-04"), START_TIME: 16 / 24, END_TIME: 17.5 / 24, HOURS: null,
      LESSON_TOPIC: "เรื่องทดสอบ", TEACHER_NAME: "ครูสมมติ หนึ่ง", P1_PROBLEM: "ปัญหา", IMG1: "https://drive.google.com/file/d/ABCDEFGHIJKL/view", IMG2: "javascript:x",
      CREATED_BY: "ครูสมมติ หนึ่ง", TIMESTAMP: serial("2026-06-06"), SIG_RECORDER: "data:image/png;base64,AAAA", PDF_LINK: "https://drive.google.com/x" },
    { ID: "PLC-2-2569-0002", FORM_TYPE: "PLC-2", ACT_DATE: serial("2026-06-05"), P2_PLAN_ELEM: "ครบ", CREATED_BY: "ครูสมมติ สอง" },
    { ID: "X-1", FORM_TYPE: "OTHER", ACT_DATE: serial("2026-06-05") },
  ];
  const members = [
    { MEMBER_ID: "PLC-1-2569-0001-M2", PLC_ID: "PLC-1-2569-0001", FULLNAME: "ครูสมมติ สอง", ROLE_NAME: "Buddy" },
    { MEMBER_ID: "PLC-1-2569-0001-M1", PLC_ID: "PLC-1-2569-0001", FULLNAME: "ครูสมมติ หนึ่ง", ROLE_NAME: "Model Teacher" },
  ];
  const r = parseLegacyPlc(records, members);
  assert.equal(r.items.length, 2);
  assert.equal(r.skipped, 1);
  assert.equal(r.members, 2);
  const a = r.items[0];
  assert.equal(a.act_date, "2026-06-04", "ปี พ.ศ. ในวันที่ถูกแปลง");
  assert.equal(a.start_time, "16:00"); assert.equal(a.end_time, "17:30"); assert.equal(a.hours, 1.5);
  assert.equal(a.learning_area, "ภาษาต่างประเทศ");
  assert.equal(a.title, "เรื่องทดสอบ");
  assert.deepEqual(a.photos, ["https://drive.google.com/file/d/ABCDEFGHIJKL/view"]);
  assert.deepEqual(a.members.map((m) => m.role), ["Model Teacher", "Buddy"]);
  assert.ok(!JSON.stringify(a).includes("base64"), "ไม่นำเข้าลายเซ็น");
  const b = r.items[1];
  assert.equal(b.topic_type, "lesson_plan"); assert.equal(b.cycle_step, "action");
  assert.equal(b.plan_check["0"], "ครบ");
  assert.equal(b.group_name, "-"); assert.equal(b.title, "PLC-2-2569-0002", "ไม่มีชื่อเรื่อง/กลุ่ม ใช้รหัสเดิม");
});

test("parseLegacyPlc: รหัสบันทึกซ้ำในระบบเดิม แยกเป็นคนละบันทึก และแยกชุดสมาชิก", () => {
  const rec = (date: number) => ({ ID: "PLC-3-2569-0009", FORM_TYPE: "PLC-3", ACT_DATE: date, CREATED_BY: "ครูสมมติ" });
  const mem = (n: number, name: string) => ({ MEMBER_ID: `PLC-3-2569-0009-M${n}`, PLC_ID: "PLC-3-2569-0009", FULLNAME: name, ROLE_NAME: null });
  const r = parseLegacyPlc([rec(46170), rec(46171)], [mem(1, "ก"), mem(2, "ข"), mem(1, "ค")]);
  assert.deepEqual(r.items.map((i) => i.legacy_id), ["PLC-3-2569-0009", "PLC-3-2569-0009-2"]);
  assert.deepEqual(r.items.map((i) => i.members.map((m) => m.name).join()), ["ก,ข", "ค"]);
  const one = parseLegacyPlc([rec(46170), rec(46171)], [mem(1, "ก")]);
  assert.deepEqual(one.items.map((i) => i.members.length), [1, 1], "มีชุดเดียว ใช้ร่วมกัน");
});
