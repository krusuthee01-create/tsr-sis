// ทดสอบแฟ้มจัดเก็บ: แนะนำกลุ่มงาน ตัวกรองรายการ วันจัดเก็บอัตโนมัติ และโฟลเดอร์บน Drive (ข้อมูลสมมติทั้งหมด)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { matchKeywords, suggestCategory } from "../src/lib/saraban/category.ts";
import { inboxArgs, isInboxFilter, parseArchiveParams } from "../src/lib/saraban/inbox.ts";
import { actionNote, autoCloseOn } from "../src/lib/saraban/book.ts";
import { archivedFileName, archiveFolderSteps, clearDriveSetupCache, moveFile } from "../src/lib/saraban/drive.ts";

test("suggestCategory: คำในเรื่องมาก่อน ไม่พบใช้หน่วยงานเดิม ไม่มีข้อมูลคืน null", () => {
  const s = suggestCategory("การเร่งรัดการเบิกจ่ายเงินงบประมาณรายจ่ายประจำปี พ.ศ.2570");
  assert.equal(s?.category, "budget");
  assert.match(s!.reason, /งบประมาณ/);
  assert.equal(suggestCategory("การขับเคลื่อนการยกระดับผลสัมฤทธิ์ทางการเรียนคณิตศาสตร์")?.category, "academic");
  assert.equal(suggestCategory("ประกาศรายชื่อผู้ได้รับเครื่องราชอิสริยาภรณ์ข้าราชการครู")?.category, "personnel");
  assert.equal(suggestCategory("ประชาสัมพันธ์โครงการป้องกันยาเสพติด")?.category, "general");
  // ไม่พบคำ: ใช้หมวดของหน่วยงานเดิม
  const org = suggestCategory("ขอเชิญร่วมงาน", "personnel");
  assert.equal(org?.category, "personnel");
  assert.match(org!.reason, /หน่วยงานนี้/);
  // พบคำและตรงกับหน่วยงานเดิม: บอกทั้งสองเหตุผล
  assert.match(suggestCategory("เบิกจ่ายงบประมาณ", "budget")!.reason, /หน่วยงานนี้/);
  assert.equal(suggestCategory("ขอเชิญร่วมงาน"), null);
  assert.equal(suggestCategory(""), null);
});

test("matchKeywords: ตัวย่ออังกฤษต้องเป็นคำแยก", () => {
  assert.deepEqual(matchKeywords("ผลการสอบ NT ปีการศึกษา 2569").academic?.includes("NT"), true);
  assert.equal(matchKeywords("PRINTER เสีย").academic, undefined);
  assert.deepEqual(matchKeywords("o-net").academic, ["O-NET"]);
});

test("inboxArgs / parseArchiveParams: ตรวจค่าตัวกรอง", () => {
  assert.equal(isInboxFilter("archive"), true);
  assert.equal(isInboxFilter("bogus"), false);
  assert.deepEqual(inboxArgs({ q: "  ", filter: "archive", year: 2569, month: 11, category: "budget" }, 50.7), {
    p_q: "  ", p_filter: "archive", p_offset: 50, p_year: 2569, p_month: 11, p_category: "budget",
  });
  assert.deepEqual(inboxArgs({ q: "", filter: "active" }, 0), { p_q: null, p_filter: "active", p_offset: 0, p_year: null, p_month: null, p_category: null });
  assert.equal(inboxArgs({ q: "", filter: "archive", category: "none" }, 0)?.p_category, "none");
  for (const bad of [{ q: 1, filter: "all" }, { q: "", filter: "x" }, { q: "", filter: "all", month: 13 }, { q: "", filter: "all", year: 99 },
    { q: "", filter: "all", category: "bogus" }]) {
    assert.equal(inboxArgs(bad, 0), null, JSON.stringify(bad));
  }
  assert.equal(inboxArgs({ q: "", filter: "all" }, "0"), null);
  assert.deepEqual(parseArchiveParams({ y: "2569", m: "11", c: "academic" }), { year: 2569, month: 11, category: "academic" });
  assert.deepEqual(parseArchiveParams({ y: "0", m: "13", c: "bogus" }), { year: null, month: null, category: null });
  assert.deepEqual(parseArchiveParams({}), { year: null, month: null, category: null });
});

test("autoCloseOn: อ่านครบ + 7 วัน หรือวันถัดจากวันกำหนด", () => {
  const rec = (...ts: (string | null)[]) => ts.map((read_at) => ({ read_at }));
  const assigned = { status: "assigned" as const, due_date: null };
  // อ่านครบวันที่ 30 พ.ย. (เวลาไทย) → 7 ธ.ค.
  assert.equal(autoCloseOn(assigned, rec("2026-11-20T03:00:00Z", "2026-11-30T03:00:00Z"), []), "2026-12-07");
  // 23:30 น. UTC ของ 29 = 06:30 น. ของวันที่ 30 ตามเวลาไทย
  assert.equal(autoCloseOn(assigned, rec("2026-11-29T23:30:00Z"), []), "2026-12-07");
  assert.equal(autoCloseOn(assigned, rec("2026-11-30T03:00:00Z", null), []), null, "ยังอ่านไม่ครบ");
  assert.equal(autoCloseOn(assigned, [], []), null, "ไม่มีผู้รับ");
  assert.equal(autoCloseOn({ status: "closed", due_date: null }, rec("2026-11-30T03:00:00Z"), []), null);
  assert.equal(autoCloseOn(assigned, rec("2026-11-30T03:00:00Z"), [{ action: "reopen" }]), null, "นำกลับแล้วไม่จัดเก็บเอง");
  // กำหนดส่ง 2 ธ.ค. → จัดเก็บ 3 ธ.ค. (ก่อนครบ 7 วัน)
  assert.equal(autoCloseOn({ status: "assigned", due_date: "2026-12-02" }, rec("2026-11-30T03:00:00Z"), []), "2026-12-03");
  // เลยกำหนดก่อนอ่านครบ → จัดเก็บวันที่อ่านครบ
  assert.equal(autoCloseOn({ status: "assigned", due_date: "2026-11-01" }, rec("2026-11-30T03:00:00Z"), []), "2026-11-30");
});

test("actionNote: กลุ่มงานแสดงเป็นชื่อ", () => {
  assert.equal(actionNote("categorize", "budget"), "งบประมาณ");
  assert.equal(actionNote("reopen", "ต้องรายงานเพิ่ม"), "ต้องรายงานเพิ่ม");
  assert.equal(actionNote("categorize", null), null);
});

test("archiveFolderSteps / archivedFileName", () => {
  assert.deepEqual(archiveFolderSteps(2569, "budget").map((s) => s.path), ["archive", "archive/2569", "archive/2569/budget"]);
  assert.equal(archiveFolderSteps(2569, "budget")[2].name, "2 กลุ่มบริหารงบประมาณ");
  assert.equal(archiveFolderSteps(2569, "bogus")[2].path, "archive/2569/other");
  assert.throws(() => archiveFolderSteps(25, "budget"), /ปี/);
  assert.equal(archivedFileName(12, 2569, "scan.pdf"), "รับ 0012-2569 scan.pdf");
  assert.equal(archivedFileName(12, 2569, "รับ 0012-2569 scan.pdf"), "รับ 0012-2569 scan.pdf", "ไม่เติมซ้ำ");
});

test("moveFile (โหมดจำลอง): เปลี่ยนโฟลเดอร์และชื่อ ไม่พบไฟล์ = missing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "saraban-archive-"));
  const saved = { fake: process.env.SARABAN_DRIVE_FAKE_DIR, vercel: process.env.VERCEL_ENV, deploy: process.env.DEPLOY_ENV };
  process.env.SARABAN_DRIVE_FAKE_DIR = dir;
  delete process.env.VERCEL_ENV;
  delete process.env.DEPLOY_ENV;
  clearDriveSetupCache();
  try {
    writeFileSync(join(dir, "f1.json"), JSON.stringify({ id: "f1", name: "a.pdf", size: 1, parents: ["root"], appProperties: {} }));
    assert.equal(await moveFile("f1", "folderX", "รับ 0001-2569 a.pdf"), "moved");
    const meta = JSON.parse(readFileSync(join(dir, "f1.json"), "utf8"));
    assert.deepEqual(meta.parents, ["folderX"]);
    assert.equal(meta.name, "รับ 0001-2569 a.pdf");
    assert.equal(await moveFile("nope", "folderX"), "missing");
    await assert.rejects(moveFile("../x", "folderX"), /รหัสไฟล์/);
  } finally {
    process.env.SARABAN_DRIVE_FAKE_DIR = saved.fake ?? "";
    if (!saved.fake) delete process.env.SARABAN_DRIVE_FAKE_DIR;
    if (saved.vercel) process.env.VERCEL_ENV = saved.vercel;
    if (saved.deploy) process.env.DEPLOY_ENV = saved.deploy;
    clearDriveSetupCache();
    rmSync(dir, { recursive: true, force: true });
  }
});
