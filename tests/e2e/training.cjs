// E2E: พัฒนาตนเอง (ครูบันทึกรายงาน + ภาพ → ผอ. อนุมัติ/ส่งคืน → ครูแก้ไขส่งใหม่ → แบบรายงาน/สรุปรายบุคคล/แดชบอร์ด
//       → นำเข้า 2 ระบบเดิมพร้อมตัดรายการซ้ำ) — ข้อมูลสมมติทั้งหมด
// รันหลัง work.cjs (ใช้ผู้ใช้ชุดเดียวกัน) และ next start ที่ตั้ง SARABAN_DRIVE_FAKE_DIR (Drive จำลอง)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const DIR = process.env.SHOT_DIR || "/tmp/tsr-shots";
const SHOT = DIR + "/training-";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };
const errors = [];
const TITLE = "อบรมเชิงปฏิบัติการการจัดการเรียนรู้เชิงรุก";
// PNG 1×1 จุด
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function login(browser, user, mobile) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" } : { viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${user}: ${e.message}`));
  page.on("dialog", (d) => d.accept());
  await page.goto(BASE + "/login");
  await page.fill("#username", user);
  await page.fill("#password", "pass1234");
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/sis/login"));
  return page;
}

async function fillReport(t, { title, start, end, hours }) {
  await t.goto(BASE + "/training/new");
  await t.selectOption("#t-type", "อบรม");
  await t.selectOption("#t-format", "ออนไซต์");
  await t.fill("#t-title", title);
  await t.fill("#t-org", "สำนักงานเขตพื้นที่สมมติ");
  await t.fill("#t-doc", "ที่ สมมติ 123/2569");
  await t.fill("#t-loc", "ห้องประชุมสมมติ");
  await t.fill("#t-start", start);
  if (end) await t.fill("#t-end", end);
  await t.fill("#t-hours", hours);
  await t.fill("#t-take", "เข้าใจแนวคิดการจัดการเรียนรู้เชิงรุก\nได้ฝึกออกแบบกิจกรรม");
  await t.fill("#t-ben", "นำไปปรับใช้ในชั้นเรียน");
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  ok(sql("select count(*) from staff where email = 'teacher.test@users.tsr-sis.local' and approved") === "1", "มีผู้ใช้ทดสอบจาก work.cjs");
  sql("delete from work_submissions where kind = 'training'");
  const teacherId = sql("select id from staff where email = 'teacher.test@users.tsr-sis.local'");
  const teacherName = sql(`select coalesce(prefix,'') || first_name || ' ' || last_name from staff where id = '${teacherId}'`);
  const img = path.join(DIR, "training-photo.png");
  fs.writeFileSync(img, PNG);
  const browser = await chromium.launch();

  console.log("● ครูบันทึกรายงาน (มือถือ)");
  const t = await login(browser, "teacher.test", true);
  await fillReport(t, { title: TITLE, start: "2026-05-08", end: "2026-05-07", hours: "12" });
  await t.getByRole("button", { name: "ส่งรายงาน" }).click();
  ok(await t.locator("#t-end").evaluate((el) => el.validity.rangeUnderflow), "เบราว์เซอร์เตือนวันที่สิ้นสุดก่อนวันเริ่ม");
  ok(sql("select count(*) from work_submissions where kind = 'training'") === "0", "วันที่สิ้นสุดก่อนวันเริ่ม → ไม่บันทึก");
  await t.fill("#t-end", "2026-05-09");
  ok(await t.getByText("ปีงบประมาณ 2569").count() === 1, "แสดงปีงบประมาณจากวันที่เริ่ม");
  await t.setInputFiles("input[type=file]", img);
  await t.screenshot({ path: SHOT + "1-new-mobile.png", fullPage: true });
  ok(await t.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "ฟอร์มไม่ล้นจอมือถือ");
  await t.getByRole("button", { name: "ส่งรายงาน" }).click();
  await t.getByText("ส่งรายงานเรียบร้อยแล้ว").waitFor({ timeout: 20000 });
  const id = sql("select id from work_submissions where kind = 'training'");
  ok(sql(`select status || '|' || fiscal_year || '|' || year || '-' || term || '|' || hours || '|' || end_date from work_submissions where id = '${id}'`) === "pending|2569|2569-1|12.0|2026-05-09",
    "ส่งทันที (รอตรวจ) · ปีงบ 2569 · ภาค 1/2569 · 12 ชม.");
  ok(sql(`select (details->>'organizer') || '|' || (details->>'doc_no') from work_submissions where id = '${id}'`) === "สำนักงานเขตพื้นที่สมมติ|ที่ สมมติ 123/2569", "เก็บรายละเอียด");
  ok(sql(`select count(*) from work_files where submission_id = '${id}'`) === "1", "แนบภาพกิจกรรม");
  ok(sql(`select string_agg(action, ',') from work_events where submission_id = '${id}'`).startsWith("submit"), "ประวัติ: ส่งงาน");
  await t.screenshot({ path: SHOT + "2-detail-mobile.png", fullPage: true });

  console.log("● ครูเห็นรายงานของตนเอง + สรุปรายบุคคล");
  await t.goto(BASE + "/training");
  await t.getByRole("link", { name: TITLE }).waitFor();
  ok(await t.getByRole("link", { name: "สรุปรายบุคคล" }).count() === 0, "ครูไม่เห็นแท็บของผู้บริหาร");
  await t.goto(BASE + `/training/person/${teacherId}?r=fy2569`);
  await t.getByText("สรุปการพัฒนาตนเอง").first().waitFor();
  ok(await t.getByText("1 รายการ · 12 ชั่วโมง").count() === 1, "สรุปรายบุคคลรวมชั่วโมง");
  const other = sql("select id from staff where email = 'director.test@users.tsr-sis.local'");
  const forbidden = await t.goto(BASE + `/training/person/${other}`);
  ok(forbidden.status() === 404, "ครูเปิดสรุปของคนอื่นไม่ได้");

  console.log("● ผอ. อนุมัติ");
  const d = await login(browser, "director.test");
  await d.goto(BASE + "/");
  await d.getByText("รายงานพัฒนาตนเองรอตรวจ").waitFor();
  await d.goto(BASE + "/training?t=queue");
  await d.getByRole("link", { name: TITLE }).click();
  await d.getByRole("button", { name: "+ ทราบ/อนุมัติ" }).click();
  await d.getByRole("button", { name: "อนุมัติ (รับทราบ)" }).click();
  await d.getByText("อนุมัติแล้ว แจ้งครูเรียบร้อย").waitFor();
  ok(sql(`select status from work_submissions where id = '${id}'`) === "approved", "อนุมัติแล้ว");
  await d.screenshot({ path: SHOT + "3-review.png", fullPage: true });

  console.log("● แบบรายงานสำหรับพิมพ์");
  await d.goto(BASE + `/work/${id}/print`);
  await d.getByText("แบบรายงานผลการไปราชการ / การอบรม / การประชุม").waitFor();
  ok(await d.getByText("วันที่ 8 พฤษภาคม 2569 ถึง 9 พฤษภาคม 2569 (รวม 12 ชั่วโมง)").count() === 1, "ระยะเวลาและชั่วโมง");
  ok(await d.getByText("เข้าใจแนวคิดการจัดการเรียนรู้เชิงรุก", { exact: false }).count() === 1, "สิ่งที่ได้รับ");
  ok(await d.getByText("ทราบ เห็นควรนำความรู้ที่ได้รับไปประยุกต์ใช้", { exact: false }).count() === 1, "ความเห็นผู้อำนวยการ");
  ok(await d.locator('img[alt="ภาพกิจกรรม 1"]').count() === 1, "ภาคผนวกภาพกิจกรรม");
  await d.screenshot({ path: SHOT + "4-print.png", fullPage: true });

  console.log("● ส่งคืนแก้ไข → ครูแก้ไขแล้วส่งใหม่");
  await fillReport(t, { title: "ประชุมชี้แจงสมมติ", start: "2025-11-20", hours: "3" });
  await t.selectOption("#t-type", "ประชุม");
  await t.getByRole("button", { name: "ส่งรายงาน" }).click();
  await t.getByText("ส่งรายงานเรียบร้อยแล้ว").waitFor({ timeout: 20000 });
  const id2 = sql("select id from work_submissions where kind = 'training' and title = 'ประชุมชี้แจงสมมติ'");
  ok(sql(`select fiscal_year || '|' || year || '-' || term from work_submissions where id = '${id2}'`) === "2569|2568-2", "พ.ย. 2568 → ปีงบ 2569 · ภาค 2/2568");
  await d.goto(BASE + `/work/${id2}`);
  await d.fill("textarea", "กรุณาเพิ่มสาระสำคัญที่ได้รับ");
  await d.getByRole("button", { name: "ส่งคืนแก้ไข" }).click();
  await d.getByText("ส่งคืนแก้ไขแล้ว").waitFor();
  await t.goto(BASE + `/work/${id2}`);
  await t.getByText("ผู้บริหารส่งคืนให้แก้ไข").waitFor();
  await t.getByRole("link", { name: "แก้ไขรายละเอียด" }).click();
  await t.waitForURL(/\/training\/[0-9a-f-]+\/edit/);
  ok(await t.inputValue("#t-title") === "ประชุมชี้แจงสมมติ", "ฟอร์มแก้ไขมีข้อมูลเดิม");
  await t.fill("#t-take", "สาระสำคัญเพิ่มเติม");
  await t.getByRole("button", { name: "บันทึกการแก้ไข" }).click();
  await t.waitForURL(new RegExp(`/work/${id2}`));
  ok(sql(`select status from work_submissions where id = '${id2}'`) === "pending", "แก้ไขแล้วกลับเป็นรอตรวจ");
  ok(sql(`select string_agg(action, ',' order by id) from work_events where submission_id = '${id2}'`) === "submit,return,resubmit", "ประวัติ: ส่ง → ส่งคืน → ส่งใหม่");

  console.log("● แดชบอร์ด / สรุปรายบุคคล ของผู้บริหาร");
  await d.goto(BASE + "/training?r=fy2569");
  await d.getByText("5 อันดับชั่วโมงพัฒนาตนเองสูงสุด").waitFor();
  ok(await d.locator("li", { hasText: teacherName }).filter({ hasText: "12 ชม." }).count() >= 1, "อันดับนับเฉพาะที่อนุมัติ (12 ชม.)");
  ok(await d.getByText("พบ 2 รายการ · 15 ชั่วโมง").count() === 1, "รายการทั้งหมดในปีงบ");
  await d.screenshot({ path: SHOT + "5-dashboard.png", fullPage: true });
  await d.goto(BASE + "/training?t=overview&r=t2568-2");
  await d.getByRole("link", { name: "ประชุมชี้แจงสมมติ" }).waitFor();
  ok(await d.getByRole("link", { name: TITLE }).count() === 0, "กรองตามภาคเรียน");
  await d.goto(BASE + "/training?t=people&r=fy2569");
  const row = d.locator("tr", { hasText: teacherName });
  ok(await row.locator("td").nth(2).innerText() === "15" && await row.locator("td").nth(3).innerText() === "12", "สรุปรายบุคคล: รวม 15 ชม. อนุมัติ 12 ชม.");
  await d.screenshot({ path: SHOT + "6-people.png", fullPage: true });
  await d.goto(BASE + "/work?t=queue");
  ok(await d.getByText("ประชุมชี้แจงสมมติ").count() === 0, "เมนูส่งแผนฯ ไม่ปนรายงานพัฒนาตนเอง");

  console.log("● นำเข้า 2 ระบบเดิม (ตัดรายการซ้ำ)");
  const spaced = teacherName.replace(" ", "   ");
  const wbA = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wbA, XLSX.utils.aoa_to_sheet([["ID", "Username", "Password"], ["U1", "x", "ห้ามนำเข้า"]]), "Users");
  XLSX.utils.book_append_sheet(wbA, XLSX.utils.aoa_to_sheet([
    ["RecordID", "Timestamp", "UserID", "FullName", "Department", "DocNo", "ActivityType", "Organization", "Topic", "Format", "Hours", "Location", "StartDate", "EndDate", "Takeaways", "Benefits", "ImageUrls", "DocUrl", "Status", "PdfUrl", "Term", "Year"],
    ["REC-T1", "16/05/2026 10:00:00", "", teacherName, "คณิตศาสตร์", "ศธ สมมติ/1", "อบรม", "หน่วยงานสมมติ", "อบรมการใช้สื่อดิจิทัลสมมติ", "ออนไซต์", 8, "ห้องสมมติ", "10/05/2569", "10/05/2569", "สาระ", "ประโยชน์", "", "", "อนุมัติ", "https://drive.google.com/file/d/AAAAAAAAAAAA/view", 1, 2569],
    ["REC-T2", "17/05/2026 10:00:00", "", teacherName, "คณิตศาสตร์", "", "ประชุม", "หน่วยงานสมมติ", "ประชุมวางแผนสมมติ", "ออนไลน์", 2, "Zoom", "12/05/2569", "", "", "", "", "", "รอตรวจ", "", 1, 2569],
    ["REC-T3", "18/05/2026 10:00:00", "", "นางใครก็ไม่รู้ นามสมมติ", "-", "", "อบรม", "", "อบรมของคนที่ไม่มีในทะเบียน", "", 6, "", "13/05/2569", "", "", "", "", "", "อนุมัติ", "", 1, 2569],
  ]), "Records");
  const wbB = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wbB, XLSX.utils.aoa_to_sheet([
    ["id", "dateStart", "dateEnd", "title", "type", "location", "organizer", "hours", "status", "evidence", "year", "knowledge", "images", "reporter", "bookNumber", "locationDetail", "benefits"],
    ["1747000000001", "2026-05-10", "2026-05-10", "การอบรมการใช้สื่อดิจิทัลสมมติ", "", "ออนไซต์", "หน่วยงานสมมติ", 8, "approved", "https://example.com/post/1", 3112, "", '["BBBBBBBBBBBB"]', spaced, "", "", ""],
    ["1747000000002", "2026-05-12", "", "อบรมหัวข้ออื่นในวันเดียวกัน", "อบรม", "ออนไลน์", "", 3, "approved", "", 2569, "", "[]", spaced, "", "", ""],
    ["1747000000003", "2025-07-01", "", "PLC กลุ่มสาระสมมติ", "PLC", "ออนไซต์", "", 4, "approved", "", 2568, "", "[]", spaced, "", "", ""],
  ]), "Trainings");
  const fA = path.join(DIR, "training-legacy-a.xlsx"), fB = path.join(DIR, "training-legacy-b.xlsx");
  XLSX.writeFile(wbA, fA); XLSX.writeFile(wbB, fB);
  await d.goto(BASE + "/training/import");
  await d.setInputFiles("input[type=file]", [fA, fB]);
  await d.getByText("1. จับคู่ชื่อครู").waitFor();
  ok(await d.getByText("นางใครก็ไม่รู้ นามสมมติ").count() === 1, "แสดงชื่อที่จับคู่ไม่ได้");
  await d.getByText("2. รายการที่อาจซ้ำ (1)").waitFor();
  ok(await d.getByText("อบรมหัวข้ออื่นในวันเดียวกัน", { exact: false }).count() === 1, "คู่ที่หัวข้อต่างกันให้ผู้ดูแลตัดสิน");
  const summary = async () => (await d.locator("li", { hasText: "จะนำเข้า" }).innerText()).replace(/\s+/g, " ");
  ok((await summary()).startsWith("4 จะนำเข้า"), `ตัดรายการซ้ำ 1 · ข้ามคนที่ไม่มีในทะเบียน → นำเข้า 4 (${await summary()})`);
  await d.getByRole("checkbox").check();
  ok((await summary()).startsWith("3 จะนำเข้า"), "ยืนยันว่าซ้ำ → นำเข้า 3");
  await d.getByRole("checkbox").uncheck();
  await d.screenshot({ path: SHOT + "7-import.png", fullPage: true });
  await d.getByRole("button", { name: "นำเข้า 4 รายการ" }).click();
  await d.getByText("นำเข้าเสร็จแล้ว: เพิ่มใหม่ 4 · ปรับปรุง 0 รายการ").waitFor({ timeout: 20000 });
  ok(sql("select count(*) from work_submissions where legacy_id like 'train%'") === "4", "บันทึก 4 รายการ");
  ok(sql("select status || '|' || media_type || '|' || (details->>'evidence_url') || '|' || learning_area from work_submissions where legacy_id = 'trainA:REC-T1'") === "approved|อบรม|https://example.com/post/1|คณิตศาสตร์",
    "รายการซ้ำใช้ข้อมูลระบบ A + เติมลิงก์หลักฐานจากระบบ B");
  ok(sql("select string_agg(name, ',' order by name) from work_files f join work_submissions w on w.id = f.submission_id where w.legacy_id = 'trainA:REC-T1'") === "ภาพกิจกรรม 1,แบบรายงาน (PDF จากระบบเดิม)", "เติมภาพจากระบบ B");
  ok(sql("select fiscal_year || '|' || start_date from work_submissions where legacy_id = 'trainB:1747000000003'") === "2568|2025-07-01", "ปีงบประมาณคำนวณจากวันที่ (ไม่ใช้ค่าปีที่ผิดในชีต)");
  ok(sql("select status from work_submissions where legacy_id = 'trainA:REC-T2'") === "pending", "สถานะรอตรวจตามระบบเดิม");
  ok(sql("select count(*) from work_submissions where title like '%ห้ามนำเข้า%' or details::text like '%ห้ามนำเข้า%'") === "0", "ไม่อ่านชีต Users");
  await d.getByRole("button", { name: "นำเข้า 4 รายการ" }).click();
  await d.getByText("นำเข้าเสร็จแล้ว: เพิ่มใหม่ 0 · ปรับปรุง 4 รายการ").waitFor({ timeout: 20000 });
  ok(sql("select count(*) from work_submissions where legacy_id like 'train%'") === "4", "นำเข้าซ้ำไม่เพิ่มแถว");
  await d.goto(BASE + "/training?r=all");
  await d.getByRole("link", { name: "อบรมการใช้สื่อดิจิทัลสมมติ" }).click();
  await d.getByText("ภาพกิจกรรม (1)").waitFor();
  ok(await d.getByText("https://example.com/post/1").count() === 1, "หน้ารายงานแสดงลิงก์หลักฐาน");

  console.log(errors.length ? `   ✗ error ในหน้าเว็บ:\n${errors.join("\n")}` : "   ✓ ไม่มี error ในหน้าเว็บ");
  await browser.close();
  if (errors.length) process.exit(1);
  console.log("ผ่านทั้งหมด");
})().catch((e) => { console.error(e); process.exit(1); });
