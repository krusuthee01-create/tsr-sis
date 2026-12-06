// คลังวิจัย: แปลงข้อมูลเดิม ลิงก์ดาวน์โหลด และลายน้ำ (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { researchGrade, legacyResearchToImport, legacyDownloadUrl } from "../src/lib/work.ts";
import { newRequestToken, tokenHash, isToken, watermarkPdf } from "../src/lib/research/watermark.ts";

test("ระดับชั้นของงานวิจัยเดิม", () => {
  assert.equal(researchGrade("ประถมศึกษาปีที่ 1"), "ป.1");
  assert.equal(researchGrade("ป.3./1"), "ป.3/1");
  assert.equal(researchGrade("ป. 6"), "ป.6");
  assert.equal(researchGrade("อ.2/1"), "อ.2/1");
  assert.equal(researchGrade(""), null);
});

test("แปลงแถวชีต Research", () => {
  const it = legacyResearchToImport({
    ID: "R001", Title: "การพัฒนาทักษะการอ่านด้วยแบบฝึก", Author: "ครูทดสอบ", Grade: "ประถมศึกษาปีที่ 2",
    LearningGroup: "ภาษาไทย", Type: "วิจัยหน้าเดียว", PdfLink: "ไฟล์: https://drive.google.com/file/d/ABCDEFGHIJKLmnop/view",
    Views: "12", Downloads: 3.4, Tags: "การอ่าน", Timestamp: "14/05/2026 10:00:00",
  }, "00000000-0000-0000-0000-000000000001");
  assert.ok(it);
  assert.equal(it.legacy_id, "research:R001");
  assert.equal(it.grade_label, "ป.2");
  assert.equal(it.url, "https://drive.google.com/file/d/ABCDEFGHIJKLmnop/view");
  assert.equal(it.views, 12);
  assert.equal(it.downloads, 3);
  assert.equal(it.year, 2569);
  assert.equal(it.term, 1);
  assert.equal(legacyResearchToImport({ ID: "R2", Title: "", Timestamp: "14/05/2026 10:00:00" }, "x"), null);
});

test("ลิงก์ดาวน์โหลดต้นฉบับ", () => {
  assert.equal(legacyDownloadUrl("https://docs.google.com/document/d/AbCdEfGhIjKl123/edit"), "https://docs.google.com/document/d/AbCdEfGhIjKl123/export?format=pdf");
  assert.equal(legacyDownloadUrl("https://drive.google.com/file/d/ABCDEFGHIJKLmnop/view?usp=sharing"), "https://drive.google.com/uc?export=download&id=ABCDEFGHIJKLmnop");
  assert.equal(legacyDownloadUrl("https://example.com/a.pdf"), null);
  assert.equal(legacyDownloadUrl(null), null);
});

test("รหัสลิงก์คำขอเก็บเฉพาะแฮช", () => {
  const { token, hash } = newRequestToken();
  assert.ok(isToken(token));
  assert.equal(hash, tokenHash(token));
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.ok(!isToken("../etc/passwd"));
  assert.notEqual(newRequestToken().token, token);
});

test("ลายน้ำทุกหน้า ไม่มีข้อมูลผู้ขอ", async () => {
  const src = await PDFDocument.create();
  src.addPage([595, 842]); src.addPage([842, 595]);
  const out = await watermarkPdf(await src.save(), { ref: "R-ABCD1234", date: "2026-12-06" });
  const doc = await PDFDocument.load(out);
  assert.equal(doc.getPageCount(), 2);
  assert.match(doc.getSubject() ?? "", /R-ABCD1234/);
  assert.ok(out.length > 20_000, "มีภาพลายน้ำฝังอยู่");
});
