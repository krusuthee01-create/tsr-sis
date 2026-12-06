// ฟังก์ชันของระบบส่งงานครู (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { gradeLabelOf, normalizeArea, nameKey, legacyDate, legacyToImport, currentTermOf, trackStatus, workFolderSteps, youtubeId, driveFileId, mediaThumb, legacyMediaToImport, termOfDate } from "../src/lib/work.ts";

test("ระดับชั้นจากรหัสวิชา/ชื่อหน่วย", () => {
  assert.equal(gradeLabelOf("แผนที่ 1 เศษส่วน", null, "ค16101"), "ป.6");
  assert.equal(gradeLabelOf("ว 12101"), "ป.2");
  assert.equal(gradeLabelOf("อ.3 แผนที่28 หน่วยสนุกกับตัวเลข"), "อ.3");
  assert.equal(gradeLabelOf("ภาษาไทย ป. 4 หน่วยที่ 2"), "ป.4");
  assert.equal(gradeLabelOf("ปฐมวัย"), null);
});

test("ชื่อกลุ่มสาระและชื่อสำหรับจับคู่", () => {
  assert.equal(normalizeArea(" ภาษาอังกฤษ "), "ภาษาต่างประเทศ");
  assert.equal(normalizeArea("สังคมศึกษา ศาสนาและวัฒนธรรม"), "สังคมศึกษา ศาสนา และวัฒนธรรม");
  assert.equal(normalizeArea(""), null);
  assert.equal(nameKey("นางสาว สมใจ  ใจดี"), "สมใจใจดี");
  assert.equal(nameKey("นายสมชาย ทดสอบ"), "สมชายทดสอบ");
});

test("วันที่จากชีตเดิม (พ.ศ./ค.ศ./serial)", () => {
  assert.equal(legacyDate("14/05/2026 23:00:28"), "2026-05-14T23:00:28+07:00");
  assert.equal(legacyDate("2569-05-17 20:51:57"), "2026-05-17T20:51:57+07:00");
  assert.equal(legacyDate(46156.5), "2026-05-14T12:00:00+07:00");
  assert.equal(legacyDate(""), null);
});

test("แปลงแถวระบบเดิม", () => {
  const it = legacyToImport("lesson_plan", {
    ID: "LES-1", Timestamp: "14/05/2026 23:00:28", SubjectGroup: "วิทยาศาสตร์", SubjectCode: "ว16101", SubjectName: "แผนที่ 1",
    Semester: 1, Year: 2569, FileName: "a.pdf", FileURL: "https://drive.google.com/file/d/x/view", Status: "อนุมัติ",
    Eval1: "-", Strength: '"ดีมาก"', Suggestion: "เห็นควรอนุมัติ", EvaluatedBy: "ผอ.", EvaluatedAt: "2569-05-17 20:51:57",
  }, "sid");
  assert.ok(it);
  assert.equal(it.status, "approved");
  assert.equal(it.grade_label, "ป.6");
  assert.equal(it.learning_area, "วิทยาศาสตร์และเทคโนโลยี");
  assert.deepEqual(it.review, { strength: "ดีมาก", suggestion: "เห็นควรอนุมัติ" });
  assert.equal(it.reviewed_at, "2026-05-17T20:51:57+07:00");
  assert.equal(legacyToImport("post_teaching", { ID: "", Timestamp: "1/1/2026", Year: 2569, Semester: 1 }, "s"), null);
  assert.equal(legacyToImport("post_teaching", { ID: "P", Timestamp: "1/1/2026", Year: 2569, Semester: 1, FileURL: "https://evil.example/x" }, "s")?.file_url, null);
});

test("ภาคเรียนปัจจุบันและสถานะติดตาม", () => {
  const terms = [{ year: 2569, term: 1, start_date: "2026-05-16", end_date: "2026-10-10" }, { year: 2569, term: 2, start_date: "2026-11-01", end_date: "2027-03-31" }];
  assert.deepEqual(currentTermOf(terms, "2026-12-05", 2569), { year: 2569, term: 2 });
  assert.deepEqual(currentTermOf(terms, "2026-10-20", 2569), { year: 2569, term: 1 });
  assert.deepEqual(currentTermOf([], "2026-10-20", 2569), { year: 2569, term: 1 });
  assert.equal(trackStatus(2, 0).label, "ขาดบันทึกฯ สื่อฯ");
  assert.equal(trackStatus(2, 1, 0).label, "ขาดสื่อฯ");
  assert.equal(trackStatus(1, 1, 1).label, "ส่งครบแล้ว");
  assert.equal(trackStatus(0, 3, 1).tone, "amber");
  assert.equal(trackStatus(0, 0).tone, "red");
});

test("โฟลเดอร์ Drive ของงาน: ภาคเรียน → ประเภท → ครู", () => {
  const id = "11111111-2222-3333-4444-555555555555";
  const s = workFolderSteps(2569, 2, "post_teaching", id, "ครูสมมติ ทดสอบ/ระบบ");
  assert.deepEqual(s.map((x) => x.name), ["SIS - ส่งแผนและบันทึกหลังสอน", "ปีการศึกษา 2569 ภาคเรียนที่ 2", "บันทึกหลังสอน", "ครูสมมติ ทดสอบ ระบบ"]);
  assert.equal(s[3].path, `work/2569-2/post_teaching/${id}`);
  assert.throws(() => workFolderSteps(2569, 4, "lesson_plan", id, "x"));
  assert.throws(() => workFolderSteps(2569, 1, "lesson_plan", "../x", "x"));
});

test("คลังสื่อ: ภาพตัวอย่างจากลิงก์ YouTube / Google Drive", () => {
  assert.equal(youtubeId("https://youtu.be/dQw4w9WgXcQ?t=3"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=x"), "dQw4w9WgXcQ");
  assert.equal(youtubeId("https://www.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(mediaThumb("https://youtu.be/dQw4w9WgXcQ"), "https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
  assert.equal(driveFileId("https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view?usp=sharing"), "1AbCdEfGhIjKlMn");
  assert.equal(driveFileId("https://drive.google.com/open?id=1AbCdEfGhIjKlMn"), "1AbCdEfGhIjKlMn");
  assert.equal(driveFileId("https://example.com/file/d/1AbCdEfGhIjKlMn"), null);
  assert.equal(mediaThumb("https://wordwall.net/play/123"), null);
});

test("คลังสื่อ: แปลงแถวชีต Media ของระบบเดิม", () => {
  const sid = "11111111-2222-3333-4444-555555555555";
  const it = legacyMediaToImport({ id: "m_1", title: " เกมนับเลข ", category: "สังคมศึกษาฯ", type: "PDF", link: "ลิงก์ https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view ", creator: "x", views: "3", date: 46230 }, sid);
  assert.ok(it);
  assert.equal(it.legacy_id, "media:m_1");
  assert.equal(it.title, "เกมนับเลข");
  assert.equal(it.learning_area, "สังคมศึกษา ศาสนา และวัฒนธรรม");
  assert.equal(it.media_url, "https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view");
  assert.equal(it.views, 3);
  assert.deepEqual([it.year, it.term], [2569, 1]);
  assert.equal(legacyMediaToImport({ id: "m_2", title: "ไม่มีลิงก์", link: "#", date: 46230 }, sid), null);
  assert.deepEqual(termOfDate("2027-01-10"), { year: 2569, term: 2 });
  assert.deepEqual(termOfDate("2026-11-20"), { year: 2569, term: 2 });
});
