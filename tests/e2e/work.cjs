// E2E: ส่งแผน/บันทึกหลังสอน (ครูส่ง → ผอ. ส่งคืน → ครูส่งใหม่ → ผอ. อนุมัติ) · ติดตามการส่ง · พิมพ์ · นำเข้าข้อมูลเดิม — ข้อมูลสมมติ
// รันหลัง scripts/local-stack/start.sh และ next start ที่ตั้ง SARABAN_DRIVE_FAKE_DIR (Drive จำลอง)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const DIR = process.env.SHOT_DIR || "/tmp/tsr-shots";
const SHOT = DIR + "/work-";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };

const USERS = [
  { u: "director.test", name: "สมชาย ผู้บริหาร", prefix: "นาย", role: "director", area: null },
  { u: "teacher.test", name: "ครูดี ตั้งใจ", prefix: "นาง", role: "teacher", area: "คณิตศาสตร์" },
  { u: "teacher2.test", name: "ครูสอง ทดสอบ", prefix: "นาย", role: "teacher", area: "ภาษาไทย" },
];

async function setupUsers() {
  const env = Object.fromEntries(fs.readFileSync(".env.local", "utf8").trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2)));
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  for (const x of USERS) {
    await fetch(env.NEXT_PUBLIC_SUPABASE_URL + "/auth/v1/admin/users", {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email: `${x.u}@users.tsr-sis.local`, password: "pass1234", email_confirm: true, user_metadata: { full_name: x.name } }),
    });
    const [first, last] = x.name.split(" ");
    sql(`update staff set approved = true, active = true, tour_done = true, prefix = '${x.prefix}', first_name = '${first}', last_name = '${last}',
      saraban_role = '${x.role}', learning_area = ${x.area ? `'${x.area}'` : "null"} where email = '${x.u}@users.tsr-sis.local'`);
  }
}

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

const pdf = (name) => {
  const p = path.join(DIR, name);
  fs.writeFileSync(p, "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 200 200]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
  return p;
};

const errors = [];
(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  await setupUsers();
  sql("delete from work_submissions");
  const browser = await chromium.launch();

  console.log("● ครูส่งแผนการจัดการเรียนรู้ (มือถือ)");
  const t = await login(browser, "teacher.test", true);
  await t.goto(BASE + "/work");
  await t.getByText(/ยังไม่มีงานใน/).waitFor();
  await t.goto(BASE + "/work/new?kind=lesson_plan");
  ok(await t.locator("#w-area").inputValue() === "คณิตศาสตร์", "กลุ่มสาระเริ่มต้นตามทะเบียนครู");
  await t.fill("#w-code", "ค16101");
  await t.fill("#w-title", "แผนที่ 1 หน่วยเศษส่วน");
  await t.getByText("อัตโนมัติ (ป.6)").waitFor({ state: "attached" });
  await t.setInputFiles("input[type=file]", pdf("plan1.pdf"));
  await t.screenshot({ path: SHOT + "1-new-mobile.png", fullPage: true });
  await t.getByRole("button", { name: "ส่งแผนการจัดการเรียนรู้", exact: true }).click();
  await t.getByText("ส่งงานเรียบร้อยแล้ว").waitFor({ timeout: 20000 });
  ok(sql("select status || '|' || grade_label from work_submissions") === "pending|ป.6", "สถานะรอตรวจ และระดับชั้นอ่านจากรหัสวิชา");
  ok(sql("select count(*) from work_files where drive_file_id is not null") === "1", "บันทึกไฟล์ใน Drive (จำลอง)");
  const id = sql("select id from work_submissions");

  console.log("● ครูอีกคนไม่เห็นงานนี้");
  const t2 = await login(browser, "teacher2.test");
  const resp = await t2.goto(BASE + `/work/${id}`);
  ok(resp.status() === 404, "เปิดงานของคนอื่นไม่ได้ (404)");

  console.log("● ผอ. ตรวจ: ส่งคืนแก้ไข");
  const d = await login(browser, "director.test");
  await d.goto(BASE + "/work");
  await d.getByText("แผนที่ 1 หน่วยเศษส่วน").click();
  await d.getByText("ผลการตรวจของผู้บริหาร").waitFor();
  await d.getByRole("button", { name: "ส่งคืนแก้ไข" }).click();
  await d.getByText("กรุณาระบุสิ่งที่ต้องแก้ไข").waitFor();
  await d.getByLabel("2. จุดที่ควรพัฒนา").fill("เพิ่มเกณฑ์การประเมินผล");
  await d.getByRole("button", { name: "ส่งคืนแก้ไข" }).click();
  await d.getByText("ส่งคืนแก้ไขแล้ว").waitFor();
  ok(sql("select status from work_submissions") === "returned", "สถานะส่งคืนแก้ไข");
  await d.screenshot({ path: SHOT + "2-review.png", fullPage: true });

  console.log("● ครูอ่านข้อเสนอแนะ แล้วแนบไฟล์ที่แก้ไข");
  await t.goto(BASE + "/work");
  await t.getByText("ผู้บริหารส่งคืนให้แก้ไข").waitFor();
  await t.getByText("แผนที่ 1 หน่วยเศษส่วน").first().click();
  await t.getByText("เพิ่มเกณฑ์การประเมินผล").waitFor();
  await t.setInputFiles("input[type=file]", pdf("plan1-fixed.pdf"));
  await t.getByRole("link", { name: "plan1-fixed.pdf" }).waitFor({ timeout: 20000 });
  ok(sql("select status from work_submissions") === "pending", "ส่งตรวจอีกครั้ง → รอตรวจ");
  ok(sql("select string_agg(action, ',' order by id) from work_events") === "submit,return,resubmit", "ประวัติ ส่ง → ส่งคืน → ส่งใหม่");
  await t.screenshot({ path: SHOT + "3-resubmit-mobile.png", fullPage: true });

  console.log("● ผอ. อนุมัติ + พิมพ์บันทึกข้อความ");
  await d.goto(BASE + `/work/${id}`);
  await d.getByRole("button", { name: "+ ข้อเสนอแนะมาตรฐาน" }).click();
  await d.getByRole("button", { name: "อนุมัติให้ใช้สอนได้" }).click();
  await d.getByText("อนุมัติแล้ว แจ้งครูเรียบร้อย").waitFor();
  ok(sql("select status || '|' || (review->>'suggestion' like 'เห็นควรอนุมัติ%')::text from work_submissions") === "approved|true", "อนุมัติพร้อมข้อเสนอแนะ");
  await d.goto(BASE + `/work/${id}/print`);
  await d.getByText("ขออนุมัติใช้แผนการจัดการเรียนรู้").waitFor();
  ok(await d.getByText("ครูดี ตั้งใจ").count() > 0, "บันทึกข้อความมีชื่อครู");
  await d.screenshot({ path: SHOT + "4-print.png", fullPage: true });

  console.log("● ครูแก้ไขงานที่อนุมัติแล้วไม่ได้");
  await t.goto(BASE + `/work/${id}`);
  await t.getByText("อนุมัติแล้ว", { exact: true }).first().waitFor();
  ok(await t.getByText("แนบไฟล์เพิ่ม").count() === 0 && await t.getByText("ลบงานนี้").count() === 0, "ไม่มีปุ่มแนบไฟล์/ลบ");

  console.log("● ครูสองส่งบันทึกหลังสอน · ผอ. ดูการติดตาม");
  await t2.goto(BASE + "/work/new?kind=post_teaching");
  await t2.fill("#w-title", "บันทึกหลังสอน สัปดาห์ที่ 1");
  await t2.setInputFiles("input[type=file]", pdf("post1.pdf"));
  await t2.getByRole("button", { name: "ส่งบันทึกหลังสอน", exact: true }).click();
  await t2.getByText("ส่งงานเรียบร้อยแล้ว").waitFor({ timeout: 20000 });
  await d.goto(BASE + "/work?t=track");
  await d.getByText(/การส่งงาน/).first().waitFor();
  const row1 = d.locator("tr", { hasText: "ครูดี ตั้งใจ" });
  const row2 = d.locator("tr", { hasText: "ครูสอง ทดสอบ" });
  ok((await row1.innerText()).includes("ขาดบันทึกฯ สื่อฯ"), "ครูดี: ขาดบันทึกฯ สื่อฯ");
  ok((await row2.innerText()).includes("ขาดแผนฯ สื่อฯ"), "ครูสอง: ขาดแผนฯ สื่อฯ");
  ok(await d.locator("tr", { hasText: "สมชาย ผู้บริหาร" }).count() === 0, "ไม่นับผู้อำนวยการ");
  await d.screenshot({ path: SHOT + "5-track.png", fullPage: true });
  await d.goto(BASE + "/work?t=stats");
  await d.getByText("5 อันดับส่งแผนการจัดการเรียนรู้สูงสุด").waitFor();
  await d.screenshot({ path: SHOT + "6-stats.png", fullPage: true });

  console.log("● นำเข้าข้อมูลจากระบบเดิม");
  const wb = XLSX.utils.book_new();
  const year = sql("select coalesce((select current_year from school_settings where id = 1), 2569)");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["ID", "Timestamp", "UserID", "FullName", "SubjectGroup", "SubjectCode", "SubjectName", "Semester", "Year", "FileName", "FileURL", "Status", "Eval1", "Strength", "Development", "Suggestion", "EvaluatedBy", "EvaluatedAt"],
    ["LES-9001", "14/05/2026 23:00:28", "T001", "นางครูดี ตั้งใจ", "คณิตศาสตร์", "ค16101", "แผนที่ 9 ทดสอบนำเข้า", 1, Number(year), "a.pdf", "https://drive.google.com/file/d/abc123/view", "อนุมัติ", "-", "ดี", "", "เห็นควรอนุมัติ", "ผอ.", "2569-05-17 20:51:57"],
    ["LES-9002", "15/05/2026 10:00:00", "T099", "นายไม่มี ในระบบ", "ภาษาไทย", "", "แผนที่ 1", 1, Number(year), "b.pdf", "https://drive.google.com/file/d/def456/view", "รอตรวจ"],
  ]), "LessonPlans");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["ID", "Timestamp", "UserID", "FullName", "SubjectGroup", "SubjectCode", "SubjectName", "Semester", "Year", "FileName", "FileURL", "Status", "AdminSuggestion", "EvaluatedBy", "EvaluatedAt"],
    ["POS-9001", "20/05/2026 10:00:00", "T002", "นาย ครูสอง  ทดสอบ", "ภาษาไทย", "", "บันทึกสัปดาห์ 1", 1, Number(year), "c.pdf", "", "รอตรวจ", "", "", ""],
  ]), "PostRecords");
  const xlsxPath = path.join(DIR, "legacy-test.xlsx");
  XLSX.writeFile(wb, xlsxPath);
  await d.goto(BASE + "/work/import");
  await d.setInputFiles("input[type=file]", xlsxPath);
  await d.getByText(/พบ 2 แผน · 1 บันทึกหลังสอน · ครู 3 คน/).waitFor();
  ok(await d.getByText("นายไม่มี ในระบบ").count() === 1, "แสดงชื่อที่จับคู่ไม่ได้ให้เลือก");
  await d.screenshot({ path: SHOT + "7-import.png", fullPage: true });
  await d.getByRole("button", { name: /^นำเข้า/ }).click();
  await d.getByText(/นำเข้าเสร็จแล้ว: เพิ่มใหม่ 2/).waitFor();
  ok(sql("select count(*) from work_submissions where legacy_id is not null") === "2", "นำเข้า 2 รายการ (ข้ามคนที่ไม่ได้จับคู่)");
  ok(sql("select status || '|' || grade_label || '|' || (review->>'strength') from work_submissions where legacy_id = 'LES-9001'") === "approved|ป.6|ดี", "สถานะ/ชั้น/ความเห็นถูกต้อง");
  await d.getByRole("button", { name: /^นำเข้า/ }).click();
  await d.getByText(/เพิ่มใหม่ 0 · ปรับปรุง 2/).waitFor();
  ok(sql("select count(*) from work_submissions where legacy_id is not null") === "2", "นำเข้าซ้ำไม่เพิ่มแถว");
  const legacyId = sql("select id from work_submissions where legacy_id = 'LES-9001'");
  await d.goto(BASE + `/work/${legacyId}`);
  ok(await d.locator("iframe[src*='drive.google.com/file/d/abc123/preview']").count() === 1, "ไฟล์เดิมแสดงตัวอย่างจาก Google Drive");

  ok(errors.length === 0, "ไม่มี error ในหน้าเว็บ" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close();
  console.log("ผ่านทั้งหมด");
})().catch((e) => { console.error(e); process.exit(1); });
