// E2E: คลังสื่อการเรียนรู้ (ครูส่งสื่อแบบลิงก์/ไฟล์ → ผอ. อนุมัติ → ขึ้นคลังสาธารณะ · QR · นับยอดชม · พิมพ์ · นำเข้าจากระบบเดิม) — ข้อมูลสมมติ
// รันหลัง work.cjs (ใช้ผู้ใช้ชุดเดียวกัน) และ next start ที่ตั้ง SARABAN_DRIVE_FAKE_DIR (Drive จำลอง)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const DIR = process.env.SHOT_DIR || "/tmp/tsr-shots";
const SHOT = DIR + "/media-";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };
const errors = [];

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

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  ok(sql("select count(*) from staff where email = 'teacher.test@users.tsr-sis.local' and approved") === "1", "มีผู้ใช้ทดสอบจาก work.cjs");
  sql("delete from work_submissions where kind = 'teaching_media'");
  const browser = await chromium.launch();
  const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const guest = await guestCtx.newPage();
  guest.on("pageerror", (e) => errors.push(`guest: ${e.message}`));

  console.log("● ครูส่งสื่อแบบลิงก์ (มือถือ)");
  const t = await login(browser, "teacher.test", true);
  await t.goto(BASE + "/work/new?kind=teaching_media");
  await t.fill("#w-title", "เกมจับคู่เศษส่วน ป.5");
  await t.selectOption("#w-area", "คณิตศาสตร์"); // กลุ่มสาระจำเป็นสำหรับสื่อ (ตรวจก่อนลิงก์)
  await t.selectOption("#w-mtype", "เกม/สื่ออินเตอร์แอคทีฟ");
  await t.fill("#w-url", "ไม่ใช่ลิงก์");
  await t.getByRole("button", { name: "ส่งสื่อการเรียนรู้", exact: true }).click();
  await t.getByText("ลิงก์สื่อต้องขึ้นต้นด้วย https://").first().waitFor();
  await t.fill("#w-url", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await t.screenshot({ path: SHOT + "1-new-mobile.png", fullPage: true });
  await t.getByRole("button", { name: "ส่งสื่อการเรียนรู้", exact: true }).click();
  await t.getByText("ส่งงานเรียบร้อยแล้ว").waitFor({ timeout: 20000 });
  ok(sql("select status || '|' || media_type || '|' || grade_label from work_submissions where kind = 'teaching_media'") === "pending|เกม/สื่ออินเตอร์แอคทีฟ|ป.5", "ส่งแบบลิงก์ → รอตรวจทันที (ไม่ต้องแนบไฟล์)");
  ok(sql("select string_agg(action, ',') from work_events e join work_submissions w on w.id = e.submission_id where w.kind = 'teaching_media'") === "submit", "บันทึกประวัติการส่ง");
  const id = sql("select id from work_submissions where kind = 'teaching_media'");

  console.log("● คลังสาธารณะยังไม่แสดงสื่อที่รอตรวจ");
  await guest.goto(BASE + "/library");
  await guest.getByRole("heading", { name: "คลังสื่อการเรียนรู้ของโรงเรียน" }).waitFor();
  ok(await guest.getByText("เกมจับคู่เศษส่วน ป.5").count() === 0, "สื่อรอตรวจไม่ขึ้นคลัง");
  ok(new URL(guest.url()).pathname === "/sis/library", "เปิดได้โดยไม่ต้องเข้าสู่ระบบ");
  const hit = await guestCtx.request.get(BASE + `/library/${id}`, { maxRedirects: 0 });
  ok(hit.status() === 307 && (hit.headers().location ?? "").includes("/sis/library?missing=1"), "เปิดลิงก์สื่อที่ยังไม่อนุมัติไม่ได้");

  console.log("● ผอ. เห็นในกล่องงานที่รอท่าน แล้วอนุมัติ");
  const d = await login(browser, "director.test");
  await d.goto(BASE + "/");
  await d.getByText("สื่อการเรียนรู้รอตรวจ").waitFor();
  await d.goto(BASE + "/work?t=queue&k=teaching_media");
  await d.getByText("เกมจับคู่เศษส่วน ป.5").click();
  await d.locator("iframe[src*='youtube-nocookie.com/embed/dQw4w9WgXcQ']").waitFor({ state: "attached" });
  await d.getByRole("button", { name: "+ เห็นควรอนุมัติ" }).click();
  await d.getByRole("button", { name: "อนุมัติ ขึ้นคลังสื่อ" }).click();
  await d.getByText("อนุมัติแล้ว สื่อขึ้นคลังสื่อการเรียนรู้").waitFor();
  ok(sql(`select status from work_submissions where id = '${id}'`) === "approved", "อนุมัติแล้ว");
  await d.screenshot({ path: SHOT + "2-review.png", fullPage: true });
  await d.goto(BASE + `/work/${id}/print`);
  await d.getByText("ขออนุมัติใช้สื่อการจัดการเรียนรู้ เรื่อง เกมจับคู่เศษส่วน ป.5").waitFor();
  ok(await d.getByText("อนุมัติให้ใช้และเผยแพร่ได้").count() === 1, "บันทึกข้อความขออนุมัติใช้สื่อ");
  await d.screenshot({ path: SHOT + "3-print.png", fullPage: true });
  await d.goto(BASE + "/work?t=track");
  await d.getByText("ส่งสื่อฯ แล้ว").waitFor();
  const trackRow = await d.locator("tr", { hasText: "ครูดี ตั้งใจ" }).innerText();
  ok(!/ขาด[^\n]*สื่อฯ|ยังไม่ส่ง/.test(trackRow), "ติดตามการส่ง: นับสื่อที่ครูส่งแล้ว");
  await d.screenshot({ path: SHOT + "3b-track.png", fullPage: true });

  console.log("● ครูส่งสื่อแบบไฟล์ (ไม่มีลิงก์)");
  await t.goto(BASE + "/work/new?kind=teaching_media");
  await t.fill("#w-title", "ใบงานคำศัพท์");
  const pdfPath = path.join(DIR, "media-sheet.pdf");
  fs.writeFileSync(pdfPath, "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/MediaBox[0 0 200 200]/Parent 2 0 R>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
  await t.getByRole("button", { name: "ส่งสื่อการเรียนรู้", exact: true }).click();
  await t.getByText("กรุณาใส่ลิงก์สื่อ หรือแนบไฟล์สื่ออย่างน้อย 1 ไฟล์").waitFor();
  await t.setInputFiles("input[type=file]", pdfPath);
  await t.getByRole("button", { name: "ส่งสื่อการเรียนรู้", exact: true }).click();
  await t.getByText("ส่งงานเรียบร้อยแล้ว").waitFor({ timeout: 20000 });
  const fileId = sql("select id from work_submissions where title = 'ใบงานคำศัพท์'");
  ok(sql(`select status from work_submissions where id = '${fileId}'`) === "pending", "แนบไฟล์ → รอตรวจ");
  sql(`update work_submissions set status = 'approved' where id = '${fileId}'`);

  console.log("● คลังสาธารณะ: แสดง ค้นหา QR เปิดสื่อ นับยอดชม");
  await guest.goto(BASE + "/library");
  await guest.getByRole("heading", { name: "เกมจับคู่เศษส่วน ป.5" }).waitFor();
  ok(await guest.getByRole("heading", { name: "ใบงานคำศัพท์" }).count() === 1, "สื่อแบบไฟล์ขึ้นคลัง");
  ok(await guest.locator("img[src*='img.youtube.com/vi/dQw4w9WgXcQ']").count() === 1, "ภาพตัวอย่างจาก YouTube");
  await guest.fill("input[type=search]", "ใบงาน");
  await guest.getByText("พบ 1 รายการ").waitFor();
  await guest.fill("input[type=search]", "");
  await guest.screenshot({ path: SHOT + "4-library.png", fullPage: true });
  await guest.getByRole("button", { name: "QR Code ของ เกมจับคู่เศษส่วน ป.5" }).click();
  await guest.getByRole("img", { name: /QR Code เปิดสื่อ/ }).waitFor();
  await guest.screenshot({ path: SHOT + "5-qr.png" });
  await guest.getByRole("button", { name: "ปิด" }).click();
  const open1 = await guestCtx.request.get(BASE + `/library/${id}`, { maxRedirects: 0 });
  ok(open1.status() === 302 && open1.headers().location === "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "เปิดสื่อ → ไปยังลิงก์ของสื่อ");
  ok(sql(`select views from work_submissions where id = '${id}'`) === "1", "นับยอดชม");
  const open2 = await guestCtx.request.get(BASE + `/library/${fileId}`, { maxRedirects: 0 });
  ok(open2.status() === 200 && (open2.headers()["content-type"] ?? "").includes("pdf"), "สื่อแบบไฟล์เปิดผ่านระบบได้ (ไม่ต้องแชร์ไฟล์ใน Drive)");
  const env = Object.fromEntries(fs.readFileSync(".env.local", "utf8").trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2)));
  const anonRead = await fetch(env.NEXT_PUBLIC_SUPABASE_URL + "/rest/v1/work_submissions?select=id,note", { headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY } });
  const anonBody = await anonRead.text();
  ok(anonRead.status >= 400 || anonBody === "[]", "ผู้ไม่ได้เข้าสู่ระบบอ่านตารางงานโดยตรงไม่ได้");

  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const mp = await m.newPage();
  await mp.goto(BASE + "/library");
  await mp.getByRole("heading", { name: "เกมจับคู่เศษส่วน ป.5" }).waitFor();
  ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "มือถือไม่มีแถบเลื่อนแนวนอน");
  await mp.screenshot({ path: SHOT + "6-library-mobile.png", fullPage: true });

  console.log("● นำเข้าสื่อจากระบบคลังสื่อเดิม (ชีต Media)");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["id", "pass", "name"], ["T001", "ห้ามนำเข้า", "นางครูดี ตั้งใจ"],
  ]), "Teachers");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["id", "title", "category", "type", "link", "creator", "views", "date"],
    ["m_9001", "สื่อนำเข้าทดสอบ", "ปฐมวัย", "PDF", "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view", "นางครูดี  ตั้งใจ", 5, 46230],
    ["m_9002", "สื่อไม่มีลิงก์", "ภาษาไทย", "อื่นๆ", "#", "นางครูดี ตั้งใจ", 0, 46230],
  ]), "Media");
  const xlsxPath = path.join(DIR, "legacy-media.xlsx");
  XLSX.writeFile(wb, xlsxPath);
  await d.goto(BASE + "/work/import");
  await d.setInputFiles("input[type=file]", xlsxPath);
  await d.getByText(/พบ 0 แผน · 0 บันทึกหลังสอน · 2 สื่อ · ครู \d คน/).waitFor();
  await d.getByRole("button", { name: /^นำเข้า/ }).click();
  await d.getByText(/นำเข้าเสร็จแล้ว: เพิ่มใหม่ 1/).waitFor();
  ok(sql("select status || '|' || views || '|' || learning_area || '|' || year || '-' || term from work_submissions where legacy_id = 'media:m_9001'") === "approved|5|ปฐมวัย|2569-1", "นำเข้าเป็นอนุมัติแล้ว พร้อมยอดชมเดิม");
  await d.getByRole("button", { name: /^นำเข้า/ }).click();
  await d.getByText(/เพิ่มใหม่ 0 · ปรับปรุง 1/).waitFor();
  ok(sql("select count(*) from work_submissions where legacy_id like 'media:%'") === "1", "นำเข้าซ้ำไม่เพิ่มแถว");
  await guest.goto(BASE + "/library");
  await guest.getByRole("heading", { name: "สื่อนำเข้าทดสอบ" }).waitFor();
  ok(await guest.getByText("ห้ามนำเข้า").count() === 0, "ไม่อ่านข้อมูลชีต Teachers");

  ok(errors.length === 0, "ไม่มี error ในหน้าเว็บ" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close();
  console.log("ผ่านทั้งหมด");
})().catch((e) => { console.error(e); process.exit(1); });
