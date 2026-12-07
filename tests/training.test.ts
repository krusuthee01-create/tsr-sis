// รายงานการพัฒนาตนเอง: ปีงบประมาณ แปลงข้อมูล 2 ระบบเดิม จับคู่ชื่อ และตัดรายการซ้ำ (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { dedupeTrainings, fiscalRange, fiscalYearOf, legacyA, legacyB, matchStaff, similarity, sheetRows } from "../src/lib/training.ts";
import { termOfDate } from "../src/lib/work.ts";

test("ปีงบประมาณ ต.ค.–ก.ย.", () => {
  assert.equal(fiscalYearOf("2025-09-30"), 2568);
  assert.equal(fiscalYearOf("2025-10-01"), 2569);
  assert.equal(fiscalYearOf("2026-09-30"), 2569);
  assert.deepEqual(fiscalRange(2569), { from: "2025-10-01", to: "2026-09-30" });
  assert.deepEqual(termOfDate("2026-01-15"), { year: 2568, term: 2 });
});

test("ความคล้ายของหัวข้อ", () => {
  assert.equal(similarity("อบรม AI", "อบรม  AI"), 1);
  assert.ok(similarity("การอบรมเชิงปฏิบัติการสร้างสื่อ", "อบรมเชิงปฏิบัติการสร้างสื่อดิจิทัล") > 0.6);
  assert.ok(similarity("ประชุมผู้ปกครอง", "อบรมวิทยาการคำนวณ") < 0.3);
});

const A = {
  RecordID: "REC-1", Timestamp: "16/05/2026 16:39:07", UserID: "", FullName: "นางสาวทดสอบ  ใจดี", Department: "วิทยาศาสตร์",
  DocNo: "ที่ 1/2569", ActivityType: "อบรม", Organization: "หน่วยงานสมมติ", Topic: "อบรมการสร้างสื่อดิจิทัล", Format: "ออนไซต์",
  Hours: "8", Location: "ห้องประชุม", StartDate: "08/05/2569", EndDate: "08/05/2569", Takeaways: "สาระ", Benefits: "-",
  ImageUrls: "https://drive.google.com/file/d/AAAAAAAAAAAA/view,https://drive.google.com/file/d/BBBBBBBBBBBB/view",
  DocUrl: "", Status: "อนุมัติ", PdfUrl: "https://drive.google.com/file/d/CCCCCCCCCCCC/view",
};

test("แปลงแถวระบบ A (ปี พ.ศ. ในวันที่ → ค.ศ.)", () => {
  const r = legacyA(A)!;
  assert.equal(r.legacy_id, "trainA:REC-1");
  assert.equal(r.start_date, "2026-05-08");
  assert.equal(r.status, "approved");
  assert.equal(r.learning_area, "วิทยาศาสตร์และเทคโนโลยี");
  assert.equal(r.details.benefits, undefined);
  assert.deepEqual(r.files.map((f) => f.name), ["ภาพกิจกรรม 1", "ภาพกิจกรรม 2", "แบบรายงาน (PDF จากระบบเดิม)"]);
  assert.equal(legacyA({ ...A, StartDate: "" }), null);
});

const B = {
  id: "1747000000000", dateStart: "2026-05-08", dateEnd: "", title: "การอบรมการสร้างสื่อดิจิทัล", type: null, location: null,
  organizer: "หน่วยงานสมมติ", hours: 6, status: "approved", evidence: "https://example.com/post/1", knowledge: "ความรู้",
  images: '["DDDDDDDDDDDD","EEEEEEEEEEEE"]', reporter: "นางสาวทดสอบ ใจดี", bookNumber: "", locationDetail: "", benefits: "",
};

test("แปลงแถวระบบ B", () => {
  const r = legacyB(B)!;
  assert.equal(r.media_type, null);
  assert.equal(r.end_date, "2026-05-08");
  assert.equal(r.files[0].url, "https://drive.google.com/file/d/DDDDDDDDDDDD/view");
  assert.equal(r.details.evidence_url, "https://example.com/post/1");
  assert.equal(legacyB({ ...B, images: "{เสีย" })!.files.length, 0);
  assert.equal(legacyB({ ...B, reporter: "ไม่ระบุชื่อ" }), null);
});

test("จับคู่ชื่อครู: ตรงกัน / พิมพ์ผิดเล็กน้อย / ไม่พบ", () => {
  const staff = [{ id: "s1", name: "นางสาววลัยพร ทดลอง" }, { id: "s2", name: "นายสมชาย ตัวอย่าง" }];
  assert.deepEqual(matchStaff("นางสาว วลัยพร   ทดลอง", staff), { id: "s1", guess: false });
  assert.deepEqual(matchStaff("นางสาวววลัยพร ทดลอง", staff), { id: "s1", guess: true });
  assert.deepEqual(matchStaff("นางใครก็ไม่รู้ นามสมมติ", staff), { id: null, guess: false });
});

test("ตัดรายการซ้ำระหว่าง 2 ระบบ และเติมข้อมูลที่ขาด", () => {
  const a = legacyA({ ...A, ImageUrls: "" })!;
  const b = legacyB({ ...B, type: "อบรม" })!;
  const other = legacyB({ ...B, id: "1747000000001", title: "ประชุมวิชาการประจำปี" })!;
  const later = legacyB({ ...B, id: "1747000000002", dateStart: "2026-06-01" })!;
  const staffOf = (n: string) => (n.includes("ทดสอบ") ? "s1" : null);
  const res = dedupeTrainings([a, b, other, later], staffOf);
  assert.equal(res.merged.length, 1);
  assert.equal(res.maybe.length, 1);
  assert.deepEqual(res.items.map((i) => i.legacy_id).sort(), ["trainA:REC-1", "trainB:1747000000001", "trainB:1747000000002"]);
  const merged = res.items.find((i) => i.legacy_id === "trainA:REC-1")!;
  assert.equal(merged.details.evidence_url, "https://example.com/post/1");
  assert.equal(merged.files.filter((f) => f.name.startsWith("ภาพกิจกรรม")).length, 2);
  assert.equal(res.items.find((i) => i.legacy_id === "trainB:1747000000002")!.media_type, "อื่นๆ"); // ระบบ B ไม่ระบุประเภท
  // ผู้ดูแลยืนยันว่าคู่ที่ไม่แน่ใจเป็นรายการเดียวกัน
  const res2 = dedupeTrainings([a, b, other, later], staffOf, new Set([res.maybe[0].key]));
  assert.equal(res2.items.length, 2);
  // ไม่ได้จับคู่ครู → ข้าม
  assert.equal(dedupeTrainings([a], () => null).items.length, 0);
});

test("ตารางชีตเป็นรายการ", () => {
  assert.deepEqual(sheetRows([["id", "title"], [1, "x"]]), [{ id: 1, title: "x" }]);
  assert.deepEqual(sheetRows(null), []);
});
