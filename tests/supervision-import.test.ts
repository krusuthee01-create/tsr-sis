// นำเข้านิเทศจากระบบเดิม (ข้อมูลสมมติทั้งหมด)
import { test } from "node:test";
import assert from "node:assert/strict";
import { legacyEvaluation, legacyTime, parseSupervision } from "../src/lib/supervision-import.ts";

const serial = (iso: string, h = 0) => (Date.parse(iso + "T00:00:00Z") / 86400000) + 25569 + h / 24;
const snap = JSON.stringify([
  { id: "A_1", topic: "ด้านหนึ่ง", sub: "ข้อ ก" }, { id: "A_2", topic: "ด้านหนึ่ง", sub: "ข้อ ข" }, { id: "B_1", topic: "ด้านสอง", sub: "ข้อ ค" },
]);
const check = JSON.stringify([{ id: "B_1", score: 3 }, { id: "A_2", score: 4 }, { id: "A_1", score: 5 }]);

const sheets: Record<string, Record<string, unknown>[]> = {
  Bookings: [
    { BookingID: "BK1", TeacherID: "T1", TeacherName: "นางสมมติ ทดสอบ", Date: serial("2026-06-08", 14), Time: 0.97, Period: 1, Department: "ภาษาไทย", Room: "ป.1/1", Subject: "หน่วยที่ 1", Status: "COMPLETED", SupervisorID: "S1", AcademicYear: 2569, Term: 1, Timestamp: serial("2026-06-04") },
    { BookingID: "BK2", TeacherID: "T2", TeacherName: "นายจำลอง ตัวอย่าง", Date: serial("2026-07-01"), Time: 11 / 24, Period: 0, Department: "คณิตศาสตร์", Room: "ป.2/1", Subject: "เศษส่วน", Status: "PENDING", AcademicYear: 2569, Term: 1 },
    { BookingID: "BK3", TeacherID: "T2", TeacherName: "นายจำลอง ตัวอย่าง", Date: serial("2026-07-02"), Status: "CANCELLED", DeletedAt: serial("2026-07-01") },
    { BookingID: "BK4", TeacherID: "T2", TeacherName: "นายจำลอง ตัวอย่าง", Date: serial("2026-07-03"), Status: "DELETED", DeletedAt: serial("2026-07-01") },
  ],
  Evaluations: [
    { EvalID: "EV1", BookingID: "BK1", TeacherID: "T1", Subject: "ภาษาไทย", Rating: "ดีมาก", Strengths: "ดี", Improvements: "-", Evaluator: "นางผู้นิเทศ สมมติ", SupervisorID: "S1", ChecklistJSON: check, QuestionSnapshotJSON: snap, Status: "PUBLISHED", Timestamp: serial("2026-06-08") },
    { EvalID: "EV2", TeacherID: "T1", Subject: "ภาษาไทย", Evaluator: "นางผู้นิเทศ สมมติ", Rating: "ดีเยี่ยม", Timestamp: serial("2026-05-20"),
      ChecklistJSON: JSON.stringify([{ topic: "เก่า", sub: "ข้อ 1", score: 5 }, { topic: "เก่า", sub: "ข้อ 2", score: 4 }]) },
  ],
  Submissions: [
    { SubmissionID: "SUB1", TeacherID: "T1", TeacherName: "นางสมมติ ทดสอบ", Timestamp: serial("2026-06-07"), PlanLink: "https://drive.google.com/file/d/plan1234567/view", VideoLink: "https://example.com/a,https://youtu.be/abc", Note: "-" },
  ],
  TeachingPhotos: [
    { PhotoID: "P1", TeacherID: "T1", BookingID: "BK1", Img1: "https://drive.google.com/file/d/img1234567890/view", FileIDsJSON: JSON.stringify(["img1234567890", "img0987654321"]) },
    { PhotoID: "P2", TeacherID: "T9", TeacherName: "ไม่มี การจอง", Timestamp: serial("2026-06-08"), Img1: "https://drive.google.com/file/d/zzz1234567890/view" },
  ],
};

test("เวลาเดิม: รับเฉพาะช่วงเวลาเรียน", () => {
  assert.equal(legacyTime(11 / 24), "11:00");
  assert.equal(legacyTime(0.97), null);
  assert.equal(legacyTime("08:35"), "08:35");
});

test("ผลประเมิน: เปลี่ยนรหัสเป็น ด้าน.ข้อ และคะแนนตรงข้อ", () => {
  const e = legacyEvaluation(sheets.Evaluations[0])!;
  assert.deepEqual(e.questions.map((q) => q.id), ["1.1", "1.2", "2.1"]);
  assert.deepEqual(e.scores, { "1.1": 5, "1.2": 4, "2.1": 3 });
  assert.equal(e.percent, 80);
  assert.equal(e.legacy_format, false);
  assert.equal(e.improvements, null);
  const old = legacyEvaluation(sheets.Evaluations[1])!;
  assert.equal(old.legacy_format, true);
  assert.equal(old.percent, 90);
});

test("รวมทุกชีต: ข้ามที่ยกเลิก/ลบ สร้างรายการจากผลเดิม ผูกเอกสาร/ภาพ", () => {
  const r = parseSupervision((n) => sheets[n] ?? []);
  assert.deepEqual(r.skipped, { cancelled: 1, deleted: 1, badRows: 0 });
  assert.equal(r.items.length, 3);
  const b1 = r.items.find((i) => i.legacy_id === "sup:BK1")!;
  assert.equal(b1.status, "completed");
  assert.equal(b1.obs_date, "2026-06-08");
  assert.equal(b1.start_time, null, "เวลาเดิมผิด → ใช้เวลาคาบ");
  assert.equal(b1.supervisor_name, "นางผู้นิเทศ สมมติ");
  assert.equal(b1.video_url, "https://youtu.be/abc");
  assert.equal(b1.files.filter((f) => f.kind === "plan").length, 1);
  assert.equal(b1.files.filter((f) => f.kind === "media").length, 1, "ลิงก์อื่นเป็นสื่อประกอบ");
  assert.equal(b1.files.filter((f) => f.kind === "photo").length, 2, "รหัสภาพซ้ำนับครั้งเดียว");
  const b2 = r.items.find((i) => i.legacy_id === "sup:BK2")!;
  assert.equal(b2.status, "pending");
  assert.equal(b2.period, 0);
  assert.equal(b2.start_time, "11:00");
  const old = r.items.find((i) => i.source === "evaluation")!;
  assert.equal(old.owner, "นางสมมติ ทดสอบ");
  assert.equal(old.obs_date, "2026-05-20");
  assert.equal(r.guessed.length, 1, "เอกสารไม่ระบุการจอง ผูกกับวันที่ใกล้ที่สุด");
  assert.equal(r.unlinked.length, 1);
});
