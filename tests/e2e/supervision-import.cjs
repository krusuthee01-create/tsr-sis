// E2E: นิเทศภายใน รอบ 2 — นำเข้าจากไฟล์ระบบเดิม (สมมติ) → นำเข้าซ้ำไม่เพิ่ม → รายงานสรุป/ส่งออก Excel → พิมพ์แบบบันทึกรายคน
// ข้อมูลสมมติทั้งหมด · รันหลัง supervision.cjs (ใช้ผู้ใช้ชุดเดียวกัน)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const XLSX = require("xlsx");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const DIR = process.env.SHOT_DIR || "/tmp/tsr-shots";
const SHOT = DIR + "/supimport-";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };
const step = (s) => console.log("▶", s);
async function waitSql(q, want, ms = 20000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) { v = sql(q); if (v === want) return v; await new Promise((r) => setTimeout(r, 300)); }
  return v;
}
const errors = [];
async function login(browser, user, mobile) {
  const ctx = await browser.newContext({ ...(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } }), serviceWorkers: "block", acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${user}: ${e.message}`));
  await page.goto(BASE + "/login");
  await page.fill("#username", user);
  await page.fill("#password", "pass1234");
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/sis/login"));
  return page;
}

const d = (iso, h = 0) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), h));
const snap = JSON.stringify([
  { id: "EVA_1", topic: "สภาพห้องเรียนสมมติ", sub: "ห้องสะอาด" }, { id: "EVA_2", topic: "สภาพห้องเรียนสมมติ", sub: "มุมการเรียนรู้" },
  { id: "EVB_1", topic: "พฤติกรรมครูสมมติ", sub: "เตรียมการสอน" },
]);
const sheets = {
  Bookings: [
    ["Timestamp", "BookingID", "TeacherID", "TeacherName", "Date", "Time", "Period", "Department", "Room", "Subject", "Status", "SubjectCode", "SupervisorID", "AcademicYear", "Term", "AdminNote", "UpdatedAt", "DeletedAt", "DeletedBy"],
    [d("2026-06-04"), "BKX1", "T1", "นางครูดี  ตั้งใจ", d("2026-06-08", 14), 0.97, 1, "ภาษาไทย", "ป.1/1", "หน่วยสมมติที่ 1", "COMPLETED", "ท11101", "S1", 2569, 1, "", "", "", ""],
    [d("2026-06-05"), "BKX2", "T2", "นายครูสอง ทดสอบ", d("2026-07-01"), 11 / 24, 0, "คณิตศาสตร์", "ป.2/1", "เศษส่วนสมมติ", "COMPLETED", "", "S1", 2569, 1, "", "", "", ""],
    [d("2026-06-06"), "BKX3", "T2", "นายครูสอง ทดสอบ", d("2026-07-02"), "", 2, "คณิตศาสตร์", "ป.2/1", "ยกเลิก", "CANCELLED", "", "", 2569, 1, "ย้ายวัน", "", d("2026-06-07"), "admin"],
    [d("2026-06-06"), "BKX4", "T3", "นางไม่มี ในทะเบียนสมมติ", d("2026-07-03"), "", 3, "ศิลปะ", "ป.3/1", "วาดภาพ", "COMPLETED", "", "S1", 2569, 1, "", "", "", ""],
  ],
  Evaluations: [
    ["Timestamp", "EvalID", "TeacherID", "Subject", "TotalScore", "Rating", "Strengths", "Improvements", "Suggestions", "Evaluator", "ChecklistJSON", "BookingID", "SupervisorID", "UpdatedAt", "Status", "RawScore", "MaxScore", "Percent", "SectionScoresJSON", "QuestionSnapshotJSON", "SubmissionID", "PublishedAt", "PublishedBy"],
    [d("2026-06-08"), "EVX1", "T1", "ภาษาไทยสมมติ", 12, "ดีมาก", "จุดเด่นสมมติจากระบบเดิม", "ควรพัฒนาสมมติ", "ข้อเสนอแนะสมมติ", "นายสมชาย ผู้บริหาร",
      JSON.stringify([{ id: "EVA_1", score: 5 }, { id: "EVA_2", score: 4 }, { id: "EVB_1", score: 3 }]), "BKX1", "S1", "", "PUBLISHED", 12, 15, 80, "[]", snap, "", d("2026-06-08"), "S1"],
    [d("2026-07-01"), "EVX2", "T2", "คณิตศาสตร์สมมติ", 9, "ดีเยี่ยม", "ดีสมมติ", "", "", "นายสมชาย ผู้บริหาร",
      JSON.stringify([{ id: "EVA_1", score: 3 }, { id: "EVA_2", score: 3 }, { id: "EVB_1", score: 3 }]), "BKX2", "S1", "", "PUBLISHED", 9, 15, 60, "[]", snap, "", d("2026-07-01"), "S1"],
    [d("2026-07-03"), "EVX4", "T3", "ศิลปะสมมติ", 15, "ดีเยี่ยม", "-", "-", "-", "นายสมชาย ผู้บริหาร",
      JSON.stringify([{ id: "EVA_1", score: 5 }, { id: "EVA_2", score: 5 }, { id: "EVB_1", score: 5 }]), "BKX4", "S1", "", "PUBLISHED", 15, 15, 100, "[]", snap, "", d("2026-07-03"), "S1"],
    [d("2026-05-20"), "EVOLD1", "T1", "ภาษาไทยสมมติ", 9, "ดีเยี่ยม", "ผลเดิมสมมติ", "", "", "นายสมชาย ผู้บริหาร",
      JSON.stringify([{ topic: "ด้านเดิมสมมติ", sub: "ข้อเดิม 1", score: 5 }, { topic: "ด้านเดิมสมมติ", sub: "ข้อเดิม 2", score: 4 }])],
  ],
  Submissions: [
    ["Timestamp", "SubmissionID", "TeacherID", "TeacherName", "PlanLink", "MediaLink", "VideoLink", "Note", "BookingID", "PhotoLinksJSON", "ReviewStatus", "ReviewNote", "UpdatedAt", "Version", "ParentSubmissionID", "IsLatest"],
    [d("2026-06-28"), "SUBX1", "T2", "นายครูสอง ทดสอบ", "https://drive.google.com/file/d/planfake1234567/view", "", "https://youtu.be/fakevideo", "-", "", "[]", "PENDING_REVIEW", "", "", 1, "", ""],
  ],
  TeachingPhotos: [
    ["Timestamp", "PhotoID", "TeacherID", "TeacherName", "Subject", "Img1", "Img2", "Img3", "Img4", "BookingID", "Description", "FolderID", "FileIDsJSON", "UpdatedAt", "DeletedAt", "DeletedBy"],
    [d("2026-06-08"), "PICX1", "T1", "นางครูดี ตั้งใจ", "ภาษาไทย", "https://drive.google.com/file/d/photofake000001/view", "https://drive.google.com/file/d/photofake000002/view", "", "", "BKX1", "", "", "", "", "", ""],
  ],
  // ชีตที่ต้องไม่ถูกอ่าน (ระบบเดิมเก็บรหัสผ่าน)
  Users: [["Username", "Password", "Role", "Name"], ["fakeuser", "รหัสลับสมมติ999", "teacher", "ชื่อในชีตผู้ใช้สมมติ"]],
};

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), name);
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  sql("delete from supervision_bookings where legacy_id like 'sup:%'");
  const browser = await chromium.launch();
  const p = await login(browser, "director.test");

  step("เลือกไฟล์ระบบเดิม → สรุป + จับคู่ชื่อ");
  await p.goto(BASE + "/supervision/settings");
  await p.getByRole("link", { name: "นำเข้าจากระบบเดิม" }).click();
  await p.waitForURL(/\/supervision\/import/);
  await p.waitForLoadState("networkidle");
  await p.setInputFiles("#sup-import-file", { name: "legacy-supervision.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer });
  await p.getByText("1. จับคู่ชื่อครูและผู้นิเทศ").waitFor();
  const body = await p.locator("main").innerText();
  if (process.env.DBG) { console.log(body.slice(0, 1500)); await p.screenshot({ path: SHOT + "dbg.png", fullPage: true }); }
  ok(/4\s*รายการนิเทศ/.test(body), "รายการนิเทศ 4 (จอง 3 + ผลเดิมไม่มีการจอง 1)");
  ok(body.includes("ยกเลิก 1"), "ข้ามการจองที่ยกเลิก");
  ok(!body.includes("รหัสลับสมมติ999") && !body.includes("ชื่อในชีตผู้ใช้สมมติ"), "ไม่อ่านชีต Users");
  ok(await p.getByRole("combobox", { name: "บุคลากรสำหรับ นางไม่มี ในทะเบียนสมมติ" }).count() === 1, "ชื่อที่ไม่อยู่ในทะเบียนให้ผู้ดูแลเลือก");
  ok(body.includes("เอกสาร/อัลบั้มที่ระบบเดิมไม่ได้ผูกกับการจอง (1)"), "เอกสารไม่ระบุการจอง ผูกกับวันที่ใกล้ที่สุด");
  await p.screenshot({ path: SHOT + "preview.png", fullPage: true });

  step("นำเข้า (ข้ามครูที่ไม่อยู่ในทะเบียน)");
  await p.getByRole("button", { name: /^นำเข้า 3 รายการ/ }).click();
  await p.getByText("นำเข้าเรียบร้อย").or(p.locator("main [role=alert]")).first().waitFor({ timeout: 30000 });
  if (await p.locator("main [role=alert]").count()) console.log("ALERT:", await p.locator("main [role=alert]").first().innerText());
  ok(sql("select count(*) from supervision_bookings where legacy_id like 'sup:%'") === "3", "เพิ่มรายการนิเทศ 3");
  ok(sql("select count(*) from supervision_evaluations e join supervision_bookings b on b.id = e.booking_id where b.legacy_id like 'sup:%' and e.status = 'published'") === "3", "ผลการนิเทศประกาศแล้ว 3");
  ok(sql("select legacy_format::text || '|' || percent from supervision_evaluations e join supervision_bookings b on b.id = e.booking_id where b.legacy_id = 'sup:EVOLD1'") === "true|90.00", "ผลรูปแบบเดิม → ประวัติ (legacy) 90%");
  ok(sql("select to_char(start_time,'HH24:MI') || '|' || (supervisor_id is not null)::text from supervision_bookings where legacy_id = 'sup:BKX1'") === "08:30|true", "เวลาเดิมผิด → ใช้เวลาคาบ 1 · ผูกผู้นิเทศตามชื่อ");
  ok(sql("select to_char(start_time,'HH24:MI') || '-' || to_char(end_time,'HH24:MI') || '|' || video_url || '|' || doc_status from supervision_bookings where legacy_id = 'sup:BKX2'") === "11:00-12:00|https://youtu.be/fakevideo|passed", "นอกคาบใช้เวลาจากไฟล์ · คลิป · เอกสารผ่าน");
  ok(sql("select count(*) from supervision_files f join supervision_bookings b on b.id = f.booking_id where b.legacy_id like 'sup:%'") === "3", "ลิงก์แผน 1 + ภาพ 2");
  ok(sql("select scores::text from supervision_evaluations e join supervision_bookings b on b.id = e.booking_id where b.legacy_id = 'sup:BKX1'") === '{"1.1": 5, "1.2": 4, "2.1": 3}', "คะแนนรายข้อตรงรหัสใหม่");

  step("นำเข้าซ้ำ → ไม่เพิ่ม · รายการที่แก้ในระบบใหม่ไม่ถูกทับ");
  const id1 = sql("select id from supervision_bookings where legacy_id = 'sup:BKX1'");
  sql(`insert into supervision_events (booking_id, owner_id, action, note) select id, staff_id, 'acknowledge', 'ทดสอบ' from supervision_bookings where id = '${id1}'`);
  sql(`update supervision_bookings set topic = 'แก้ในระบบใหม่' where id = '${id1}'`);
  await p.reload(); await p.waitForLoadState("networkidle");
  await p.setInputFiles("#sup-import-file", { name: "legacy-supervision.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer });
  await p.getByRole("button", { name: /^นำเข้า 3 รายการ/ }).click();
  await p.getByText("นำเข้าเรียบร้อย").waitFor({ timeout: 30000 });
  ok((await p.locator("main").innerText()).includes("เพิ่มใหม่ 0"), "นำเข้าซ้ำไม่เพิ่มรายการ");
  ok(sql("select count(*) from supervision_bookings where legacy_id like 'sup:%'") === "3", "ยังมี 3 รายการ");
  ok(sql(`select topic from supervision_bookings where id = '${id1}'`) === "แก้ในระบบใหม่", "ไม่ทับรายการที่แก้ไขในระบบใหม่");

  step("หน้ารายละเอียด: ประวัติการนำเข้า + ภาพจาก Drive เดิม");
  const id2 = sql("select id from supervision_bookings where legacy_id = 'sup:BKX2'");
  await p.goto(BASE + `/supervision/${id2}`);
  ok(await p.getByText("นำเข้าจากระบบเดิม", { exact: true }).count() >= 1, "ประวัติแสดง 'นำเข้าจากระบบเดิม'");

  step("พิมพ์แบบบันทึกการนิเทศรายคน (A4)");
  await p.goto(BASE + `/supervision/${id1}`);
  await p.getByRole("link", { name: "พิมพ์แบบบันทึก" }).click();
  await p.waitForURL(/\/print$/);
  await p.getByText("แบบบันทึกการนิเทศการจัดการเรียนรู้ในชั้นเรียน").waitFor();
  const printText = await p.locator("article").innerText();
  ok((printText.match(/✓/g) ?? []).length === 3, "ติ๊กคะแนน 3 ข้อ");
  ok(printText.includes("ร้อยละ 80") && printText.includes("ดีมาก"), "สรุปร้อยละและระดับ");
  ok(printText.includes("ภาพกิจกรรมการนิเทศ") && await p.locator("article img[alt^='ภาพกิจกรรม']").count() === 2, "หน้าภาพกิจกรรม 2 ภาพ");
  await p.emulateMedia({ media: "print" });
  await p.screenshot({ path: SHOT + "print.png", fullPage: true });
  await p.pdf({ path: SHOT + "print.pdf", format: "A4" });
  await p.emulateMedia({ media: "screen" });

  step("รายงานสรุปทั้งปี + ส่งออก Excel");
  await p.goto(BASE + "/supervision?t=overview");
  await p.getByRole("link", { name: "รายงานผลนิเทศ" }).click();
  await p.waitForURL(/\/supervision\/report/);
  await p.selectOption("#rep-term", "2569");
  await p.getByRole("button", { name: "แสดง" }).click();
  await p.waitForURL(/p=2569$/);
  const rep = await p.locator("article").innerText();
  ok(rep.includes("ปีการศึกษา 2569 (ภาคเรียนที่ 1–2)"), "ช่วงทั้งปี");
  ok(rep.includes("นายครูสอง ทดสอบ") && rep.includes("นางครูดี ตั้งใจ"), "รายชื่อผู้รับการนิเทศ");
  ok(rep.includes("ไม่รวมผลจากแบบประเมินรูปแบบเดิม 1 ครั้ง"), "แยกผลรูปแบบเดิมออกจากสถิติรายด้าน");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "ส่งออก Excel" }).click()]);
  const xf = DIR + "/supimport-report.xlsx";
  await dl.saveAs(xf);
  const out = XLSX.read(fs.readFileSync(xf));
  ok(out.SheetNames.join(",") === "สรุปรายบุคคล,รายด้าน (ร้อยละ),รายข้อ,ยังไม่ได้นิเทศ", "Excel 4 ชีต");
  const sumRows = XLSX.utils.sheet_to_json(out.Sheets["สรุปรายบุคคล"], { header: 1 });
  ok(sumRows.length >= 4, `ชีตสรุปมีข้อมูล (${sumRows.length - 1} แถว)`);
  await p.emulateMedia({ media: "print" });
  await p.pdf({ path: SHOT + "report.pdf", format: "A4" });
  await p.screenshot({ path: SHOT + "report.png", fullPage: true });

  step("มือถือ: หน้านำเข้า/รายงานไม่ล้นจอ");
  const m = await login(browser, "director.test", true);
  for (const u of ["/supervision/import", "/supervision/report", `/supervision/${id1}/print`]) {
    await m.goto(BASE + u); await m.waitForLoadState("networkidle");
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 1, `${u} กว้างพอดีจอ (${over}px)`);
  }

  step("สิทธิ์: ครูเปิดหน้านำเข้า/รายงานไม่ได้");
  const t = await login(browser, "teacher2.test");
  await t.goto(BASE + "/supervision/import");
  ok(!t.url().includes("/import"), "ครูถูกพากลับจากหน้านำเข้า");
  await t.goto(BASE + "/supervision/report");
  ok(!t.url().includes("/report"), "ครูถูกพากลับจากหน้ารายงาน");

  ok(errors.length === 0, `ไม่มี error ในหน้าเว็บ ${errors.join(" | ")}`);
  await browser.close();
  console.log("✅ ผ่านทั้งหมด");
})().catch((e) => { console.error(e); process.exit(1); });
