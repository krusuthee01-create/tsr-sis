import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildAll, buildReport, chunkRows, compareLevel, gradeFor, levelFor2568, normalizeGrade, parseSlipHash, readLegacy, slipHash,
  type LegacyScore, type LegacySubject,
} from "../src/lib/report-card.ts";

// ข้อมูลสมมติทั้งหมด
const sub = (id: string, grade: string, name: string, type: string, category: string, credits: number | null, max = 100, sort = 1): LegacySubject =>
  ({ id, code: id, name, grade, category, type, credits, max, sort, active: true });
const sc = (subjectId: string, score: number, grade: string, level = "", term = 1): LegacyScore =>
  ({ studentId: "S1", subjectId, year: 2569, term, score, grade, level, active: true });

test("เกณฑ์ช่วงคะแนนต่อเนื่อง (79.38 → 3.5, 49.99 → 0)", () => {
  assert.equal(gradeFor(79.38), "3.5");
  assert.equal(gradeFor(80), "4");
  assert.equal(gradeFor(49.99), "0");
  assert.equal(levelFor2568(74.5), "ชำนาญ");
  assert.equal(levelFor2568(64), "พัฒนา");
  assert.equal(compareLevel("เชี่ยวชาญ", "ชำนาญ"), "สูงกว่าเกณฑ์");
  assert.equal(compareLevel("พัฒนา", "ชำนาญ"), "ควรพัฒนา");
});

test("normalizeGrade รองรับเลขไทยและชื่อเต็ม", () => {
  assert.equal(normalizeGrade("ประถมศึกษาปีที่ ๓"), "ป.3");
  assert.equal(normalizeGrade("ป. 4/1"), "ป.4");
  assert.equal(normalizeGrade("อนุบาลปีที่ 2"), "อ.2");
});

test("ป.4–6: เฉลี่ยถ่วงหน่วยกิต ตัดทศนิยม · กิจกรรมที่ยังไม่บันทึกแสดง - · ติดตาม ไม่ผ่าน", () => {
  const subjects = [
    sub("TH", "ป.4", "ภาษาไทย", "BASIC", "รายวิชาพื้นฐาน", 4),
    sub("MA", "ป.4", "คณิตศาสตร์", "BASIC", "รายวิชาพื้นฐาน", 4),
    sub("AR", "ป.4", "ศิลปะ", "BASIC", "รายวิชาพื้นฐาน", 1),
    sub("EN", "ป.4", "ภาษาอังกฤษเพื่อการสื่อสาร 4", "ADDITIONAL", "รายวิชาเพิ่มเติม", 1),
    sub("GU", "ป.4", "แนะแนว", "LEARNER_ACTIVITY", "กิจกรรมพัฒนาผู้เรียน", null),
    sub("SC", "ป.4", "ลูกเสือ-ยุวกาชาด", "LEARNER_ACTIVITY", "กิจกรรมพัฒนาผู้เรียน", null),
  ];
  const d = buildReport("ป.4", 1, subjects, [
    sc("TH", 85, "4"), sc("MA", 72, "3"), sc("AR", 66, "2.5"), sc("EN", 90, "4"), sc("GU", 100, "ไม่ผ่าน"),
  ]);
  assert.equal(d.mode, "p46");
  // (4*4 + 3*4 + 2.5*1 + 4*1) / 10 = 3.45
  assert.equal(d.summary.gpa, 3.45);
  assert.equal(d.summary.average, 78.25);
  assert.equal(d.summary.level, "3.5");
  assert.equal(d.summary.creditsRegistered, 10);
  assert.deepEqual(d.groups.map((g) => g.name), ["รายวิชาพื้นฐาน", "รายวิชาเพิ่มเติม", "กิจกรรมพัฒนาผู้เรียน"]);
  assert.deepEqual(d.groups[0].rows.map((r) => r.name), ["ภาษาไทย", "คณิตศาสตร์", "ศิลปะ"]);
  const scout = d.groups[2].rows.find((r) => r.name === "ลูกเสือ-ยุวกาชาด")!;
  assert.equal(scout.pending, true);
  assert.equal(scout.grade, "-");
  assert.deepEqual(d.flags, [{ name: "แนะแนว", grade: "ไม่ผ่าน" }]);
  assert.equal(d.summary.complete, true);
});

test("ตัดทศนิยม ไม่ปัด: 3.666… → 3.66", () => {
  const subjects = [sub("A", "ป.5", "ภาษาไทย", "BASIC", "รายวิชาพื้นฐาน", 1), sub("B", "ป.5", "คณิตศาสตร์", "BASIC", "รายวิชาพื้นฐาน", 1), sub("C", "ป.5", "ศิลปะ", "BASIC", "รายวิชาพื้นฐาน", 1)];
  const d = buildReport("ป.5", 1, subjects, [sc("A", 80, "4"), sc("B", 80, "4"), sc("C", 70, "3")]);
  assert.equal(d.summary.gpa, 3.66);
});

test("ป.1–3: ระดับที่คาดหวังตามกลุ่ม · ความสามารถ 8 ด้าน (ป.3 เหลือ 4)", () => {
  const subjects = [
    sub("TH", "ป.2", "วิชาภาษาไทย", "LEARNING_AREA", "ความสามารถพื้นฐานด้านการเรียนรู้", 7),
    sub("MA", "ป.2", "วิชาคณิตศาสตร์", "LEARNING_AREA", "ความสามารถพื้นฐานด้านการเรียนรู้", 7),
    sub("SC", "ป.2", "วิชาวิทยาศาสตร์และสิ่งแวดล้อม", "LEARNING_AREA", "ความสามารถด้านการประยุกต์ใช้ในชีวิตประจำวัน", 1),
    sub("GU", "ป.2", "กิจกรรมแนะแนว", "LEARNER_ACTIVITY", "กิจกรรมพัฒนาผู้เรียน (รวม 40 ชม./ปี)", null),
  ];
  const scores = [sc("TH", 82, "4", "เชี่ยวชาญ"), sc("MA", 62, "2", "พัฒนา"), sc("SC", 66, "2.5", "พัฒนา"), sc("GU", 100, "ผ่าน", "ผ่าน")];
  const d = buildReport("ป.2", 1, subjects, scores);
  assert.equal(d.mode, "p13");
  const th = d.groups[0].rows[0], ma = d.groups[0].rows[1], sci = d.groups[1].rows[0];
  assert.equal(th.expected, "ชำนาญ");
  assert.equal(th.development, "สูงกว่าเกณฑ์");
  assert.equal(ma.development, "ควรพัฒนา");
  assert.equal(sci.expected, "พัฒนา");
  assert.equal(sci.development, "ตามเกณฑ์");
  assert.equal(d.groups[2].name, "กิจกรรมพัฒนาผู้เรียน (รวม 40 ชม./ปี)");
  assert.equal(d.abilities!.items.length, 8);
  const write = d.abilities!.items.find((a) => a.key === "WRITE")!;
  assert.equal(write.actual, "เชี่ยวชาญ");
  assert.equal(d.abilities!.items.find((a) => a.key === "ECON")!.actual, "-");
  assert.equal(d.abilities!.activityResult, "ผ่าน");
  assert.equal(d.abilities!.desirableResult, "ผ่าน");
  const p3 = buildReport("ป.3", 1, subjects.map((s) => ({ ...s, grade: "ป.3" })), scores);
  assert.equal(p3.abilities!.items.length, 4);
  assert.equal(p3.abilities!.items[3].key, "APPLIED");
});

test("อนุบาล: ระดับ 1–3 สองภาค · ภาค 2 ใช้ผลภาค 2", () => {
  const subjects = [
    sub("K1", "อ.1", "1.1 สุขอนามัย", "KINDERGARTEN_COMPETENCY", "1. ด้านสุขภาพทางกาย", null, 3, 1),
    sub("K2", "อ.1", "2.1 แสดงออกทางอารมณ์", "KINDERGARTEN_COMPETENCY", "2. ด้านอารมณ์ จิตใจ และสังคม", null, 3, 2),
  ];
  const t1 = buildReport("อ.1", 1, subjects, [sc("K1", 3, "3"), sc("K2", 1, "1")]);
  assert.equal(t1.mode, "kg");
  assert.equal(t1.kg!.groups.length, 2);
  assert.equal(t1.kg!.term1.average, 2);
  assert.equal(t1.summary.level, "พอใช้");
  assert.deepEqual(t1.flags, [{ name: "2.1 แสดงออกทางอารมณ์", grade: "ควรเสริม" }]);
  const t2 = buildReport("อ.1", 2, subjects, [sc("K1", 3, "3"), sc("K2", 1, "1"), sc("K1", 3, "3", "", 2), sc("K2", 2, "2", "", 2)]);
  assert.equal(t2.kg!.term2.average, 2.5);
  assert.equal(t2.summary.level, "ดีมาก");
  assert.equal(t2.kg!.groups[1].rows[0].t1, 1);
  assert.equal(t2.flags.length, 0);
});

test("readLegacy: อ่านเฉพาะชีตที่ต้องใช้ · ไม่มีชีตแจ้งชัด · buildAll", () => {
  assert.throws(() => readLegacy({ Students: [] }), /Students, Subjects, Scores/);
  const L = readLegacy({
    Students: [
      { studentId: "S1", studentCode: 9001, studentCodeNormalized: 9001, grade: "ป.4", status: "ACTIVE", firstName: "สมมติ" },
      { studentId: "S2", studentCode: 9002, studentCodeNormalized: 9002, grade: "ป.4", status: "ACTIVE" },
    ],
    Subjects: [{ subjectId: "TH", subjectCode: "ท14101", subjectName: "ภาษาไทย", grade: "ป.4", category: "รายวิชาพื้นฐาน", subjectType: "BASIC", credits: 4, maxScore: 100, sortOrder: 1, status: "ACTIVE" }],
    Scores: [
      { studentId: "S1", subjectId: "TH", academicYear: 2569, term: 1, score: 81, grade: 4, status: "ACTIVE" },
      { studentId: "S2", subjectId: "TH", academicYear: 2569, term: 1, score: 40, grade: 0, status: "DELETED" },
    ],
  });
  assert.deepEqual(L.periods, [{ year: 2569, term: 1 }]);
  const rows = buildAll(L, 2569, 1);
  assert.equal(rows.length, 1, "คะแนนที่ถูกลบไม่นับ");
  assert.equal(rows[0].student_code, "9001");
  assert.equal(rows[0].data.summary.gpa, 4);
  assert.ok(!JSON.stringify(rows).includes("สมมติ"), "ไม่ส่งชื่อไปกับข้อมูลนำเข้า");
  assert.deepEqual(buildAll(L, 2569, 2), []);
});

test("ลิงก์ QR ใช้ # และตรวจรูปแบบ", () => {
  assert.equal(slipHash("9001", "012345"), "#9001-012345");
  assert.deepEqual(parseSlipHash("#9001-012345"), { studentCode: "9001", code: "012345" });
  assert.equal(parseSlipHash("#9001-12345"), null);
  assert.equal(parseSlipHash("#<script>-123456"), null);
});

test("แบ่งก้อนนำเข้าตามขนาดไบต์จริง (ไทย 3 ไบต์) ไม่เกิน 1 MB ของ server action", () => {
  const row = (i: number) => ({ student_code: String(9000 + i), note: "ความสามารถพื้นฐานด้านการเรียนรู้".repeat(150) }); // ~14 KB ต่อแถว
  const rows = Array.from({ length: 250 }, (_, i) => row(i));
  const chunks = chunkRows(rows);
  const enc = new TextEncoder();
  assert.equal(chunks.flat().length, 250, "ไม่ตกหล่น");
  for (const c of chunks) {
    assert.ok(enc.encode(JSON.stringify(c)).length < 450_000);
    assert.ok(c.length <= 100);
  }
  assert.equal(chunkRows([{ a: 1 }, { a: 2 }]).length, 1);
  assert.deepEqual(chunkRows([]), []);
});
