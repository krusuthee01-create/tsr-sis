// E2E: คลังวิจัยในชั้นเรียน (ครูส่ง PDF → ผอ. อนุมัติ → คลังสาธารณะเห็นบทคัดย่อ ไม่เห็นไฟล์ → ขอดาวน์โหลด → ผอ. อนุมัติคำขอ
//       → ดาวน์โหลดไฟล์มีลายน้ำ จำกัดครั้ง · นำเข้าจากระบบเดิม) — ข้อมูลสมมติทั้งหมด
// รันหลัง work.cjs (ใช้ผู้ใช้ชุดเดียวกัน) และ next start ที่ตั้ง SARABAN_DRIVE_FAKE_DIR (Drive จำลอง)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");
const { PDFDocument, StandardFonts } = require("pdf-lib");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const DIR = process.env.SHOT_DIR || "/tmp/tsr-shots";
const SHOT = DIR + "/research-";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };
const errors = [];
const TITLE = "การพัฒนาทักษะการอ่านจับใจความด้วยแบบฝึกเสริม";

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

async function fillRequest(page, contact) {
  await page.getByRole("button", { name: "ขอดาวน์โหลดไฟล์" }).click();
  await page.fill("#r-name", "ผู้ขอ ทดสอบ");
  await page.fill("#r-org", "โรงเรียนสมมติ");
  await page.selectOption("#r-role", { index: 1 });
  await page.fill("#r-contact", contact);
  await page.selectOption("#r-purpose", "ศึกษาค้นคว้า");
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  ok(sql("select count(*) from staff where email = 'teacher.test@users.tsr-sis.local' and approved") === "1", "มีผู้ใช้ทดสอบจาก work.cjs");
  sql("delete from research_requests");
  sql("delete from work_submissions where kind = 'research'");
  const src = await PDFDocument.create();
  const font = await src.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 3; i++) src.addPage([595, 842]).drawText(`Research page ${i}`, { x: 60, y: 760, size: 24, font });
  const pdfPath = path.join(DIR, "research-full.pdf");
  fs.writeFileSync(pdfPath, await src.save());
  const browser = await chromium.launch();
  const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const guest = await guestCtx.newPage();
  guest.on("pageerror", (e) => errors.push(`guest ${guest.url().replace(/[A-Za-z0-9_-]{32}/, "…")}: ${e.message.slice(0, 120)}`));

  console.log("● ครูส่งงานวิจัย (มือถือ)");
  const t = await login(browser, "teacher.test", true);
  await t.goto(BASE + "/work/new?kind=research");
  await t.fill("#w-title", TITLE);
  await t.selectOption("#w-area", "ภาษาไทย");
  await t.selectOption("#w-rtype", "วิจัย 5 บท");
  await t.fill("#w-abstract", "การวิจัยครั้งนี้มีวัตถุประสงค์เพื่อพัฒนาทักษะการอ่านจับใจความของนักเรียนชั้นประถมศึกษาปีที่ 4 ผลการวิจัยพบว่าคะแนนหลังเรียนสูงกว่าก่อนเรียน");
  await t.fill("#w-tags", "การอ่าน, แบบฝึก");
  const txt = path.join(DIR, "research-not-pdf.txt");
  fs.writeFileSync(txt, "ไม่ใช่ PDF");
  await t.setInputFiles("input[type=file]", txt);
  ok(await t.locator("input[type=file]").evaluate((el) => el.accept).then((a) => /pdf/.test(a)), "เลือกได้เฉพาะไฟล์ PDF");
  await t.setInputFiles("input[type=file]", pdfPath);
  await t.screenshot({ path: SHOT + "1-new-mobile.png", fullPage: true });
  await t.getByRole("button", { name: "ส่งงานวิจัยในชั้นเรียน", exact: true }).click();
  await t.getByText("ส่งงานเรียบร้อยแล้ว").waitFor({ timeout: 20000 });
  const id = sql("select id from work_submissions where kind = 'research'");
  ok(sql(`select status || '|' || media_type || '|' || tags from work_submissions where id = '${id}'`) === "pending|วิจัย 5 บท|การอ่าน, แบบฝึก", "บันทึกประเภทและคำสำคัญ");

  console.log("● คลังวิจัยยังไม่แสดงงานที่รอตรวจ");
  await guest.goto(BASE + "/research");
  await guest.getByRole("heading", { level: 1 }).waitFor();
  ok(await guest.getByText(TITLE).count() === 0, "งานรอตรวจไม่ขึ้นคลัง");
  ok(new URL(guest.url()).pathname === "/sis/research", "เปิดได้โดยไม่ต้องเข้าสู่ระบบ");
  const miss = await guestCtx.request.get(BASE + `/research/${id}`, { maxRedirects: 0 });
  ok(miss.status() === 307 && (miss.headers().location ?? "").includes("/sis/research?missing=1"), "เปิดงานที่ยังไม่อนุมัติไม่ได้");

  console.log("● ผอ. ตรวจและอนุมัติขึ้นคลัง");
  const d = await login(browser, "director.test");
  await d.goto(BASE + "/");
  await d.getByText("งานวิจัยรอตรวจ").waitFor();
  await d.goto(BASE + "/work?t=queue&k=research");
  await d.getByText(TITLE).click();
  await d.getByRole("button", { name: "+ เห็นควรอนุมัติ" }).click();
  await d.getByRole("button", { name: "อนุมัติ ขึ้นคลังวิจัย" }).click();
  await d.getByText("อนุมัติแล้ว งานวิจัยขึ้นคลังวิจัย").waitFor();
  ok(sql(`select status from work_submissions where id = '${id}'`) === "approved", "อนุมัติแล้ว");
  await d.screenshot({ path: SHOT + "2-review.png", fullPage: true });
  await d.goto(BASE + `/work/${id}/print`);
  await d.getByText(`ขออนุมัติใช้งานวิจัยในชั้นเรียน เรื่อง ${TITLE}`).waitFor();
  ok(true, "บันทึกข้อความขออนุมัติใช้งานวิจัย");

  console.log("● คลังสาธารณะ: เห็นข้อมูลและบทคัดย่อ ไม่เห็นไฟล์");
  await guest.goto(BASE + "/research");
  await guest.getByText(TITLE).first().waitFor();
  await guest.fill("input[type=search]", "แบบฝึก");
  await guest.getByText(TITLE).first().waitFor();
  await guest.fill("input[type=search]", "");
  await guest.screenshot({ path: SHOT + "3-library.png", fullPage: true });
  await guest.goto(BASE + `/research/${id}`);
  await guest.getByText("ผลการวิจัยพบว่าคะแนนหลังเรียนสูงกว่าก่อนเรียน").waitFor();
  const html = await guest.content();
  ok(!/drive\.google\.com|\/file|\.pdf/i.test(html.replace(/research-full|application\/pdf/g, "")), "หน้างานไม่มีลิงก์ไฟล์");
  ok(sql(`select views from work_submissions where id = '${id}'`) === "1", "นับยอดชม");

  console.log("● ขอดาวน์โหลด: ตรวจข้อมูลและความยินยอม");
  await fillRequest(guest, "ไม่ใช่ติดต่อ");
  await guest.screenshot({ path: SHOT + "4-request-form.png", fullPage: true });
  await guest.evaluate(() => document.querySelector("form").requestSubmit());
  await guest.getByRole("alert").waitFor();
  ok(sql("select count(*) from research_requests") === "0", "ข้อมูลไม่ครบ/ไม่ยินยอม → ไม่บันทึกคำขอ");
  await guest.fill("#r-contact", "081-234-5678");
  await guest.getByRole("checkbox").check();
  await guest.getByRole("button", { name: "ส่งคำขอ" }).click();
  await guest.waitForURL(/\/research\/request\/[A-Za-z0-9_-]{32}\?new=1/);
  const token = new URL(guest.url()).pathname.split("/").pop();
  await guest.getByText("ส่งคำขอเรียบร้อยแล้ว — บันทึกลิงก์หน้านี้ไว้").waitFor();
  await guest.getByText("รอผู้อำนวยการพิจารณา").waitFor();
  ok(sql("select contact || '|' || status from research_requests") === "0812345678|pending", "บันทึกคำขอ (เบอร์ตัดขีด) สถานะรอพิจารณา");
  ok(sql(`select count(*) from research_requests where token_hash like '%${token}%'`) === "0", "ไม่เก็บรหัสลิงก์ในฐานข้อมูล (เก็บเฉพาะแฮช)");
  await guest.screenshot({ path: SHOT + "5-status-pending.png", fullPage: true });
  const early = await guestCtx.request.get(BASE + `/research/request/${token}/file`, { maxRedirects: 0 });
  ok(early.status() >= 300 && early.status() < 400 && (early.headers().location ?? "").includes("err=1"), "ยังไม่อนุมัติ → ดาวน์โหลดไม่ได้");
  const bad = await guestCtx.request.get(BASE + "/research/request/" + "A".repeat(32), { maxRedirects: 0 });
  ok((await bad.text()).includes("ไม่พบคำขอนี้"), "ลิงก์สุ่มเดาไม่พบคำขอ");

  console.log("● ผอ. อนุมัติคำขอ");
  await d.goto(BASE + "/");
  await d.getByText("คำขอดาวน์โหลดวิจัย").waitFor();
  await d.goto(BASE + "/work");
  await d.getByRole("link", { name: /คำขอไฟล์วิจัย/ }).click();
  await d.waitForURL(/\/work\/requests/);
  await d.getByText("ผู้ขอ ทดสอบ").waitFor();
  ok(await d.getByText("0812345678").count() >= 1, "ผอ. เห็นช่องทางติดต่อผู้ขอ");
  await d.screenshot({ path: SHOT + "6-requests.png", fullPage: true });
  await d.getByRole("button", { name: "อนุมัติให้ดาวน์โหลด" }).click();
  await d.getByText("ผู้ขอ ทดสอบ").waitFor({ state: "detached" });
  await d.goto(BASE + "/work/requests?s=approved");
  await d.getByRole("button", { name: "ต่ออายุลิงก์อีก 7 วัน" }).waitFor();
  ok(sql("select status || '|' || (expires_at > now() + interval '6 days') from research_requests") === "approved|true", "อนุมัติ → ลิงก์ใช้ได้ 7 วัน");

  const t2 = await login(browser, "teacher.test");
  await t2.goto(BASE + "/work/requests");
  ok(!(await t2.content()).includes("0812345678"), "ครูทั่วไปไม่เห็นข้อมูลผู้ขอ");

  console.log("● ดาวน์โหลดไฟล์มีลายน้ำ จำกัด 5 ครั้ง");
  await guest.goto(BASE + `/research/request/${token}`);
  await guest.getByText("อนุมัติแล้ว ดาวน์โหลดได้").waitFor();
  await guest.screenshot({ path: SHOT + "7-status-approved.png", fullPage: true });
  const [dl, res] = await Promise.all([guest.waitForEvent("download"), guest.waitForResponse((r) => r.url().endsWith("/file")), guest.getByRole("link", { name: /ดาวน์โหลด/ }).first().click()]);
  const cd = res.headers()["content-disposition"] ?? "";
  const bytes = fs.readFileSync(await dl.path());
  ok(bytes.subarray(0, 5).toString() === "%PDF-", "ได้ไฟล์ PDF");
  ok(/^attachment; filename="research-R-[0-9A-F]{8}\.pdf"; filename\*=UTF-8''[%0-9A-Za-z.-]+%28R-[0-9A-F]{8}%29\.pdf$/.test(cd), "ชื่อไฟล์ = ชื่องาน + เลขอ้างอิง");
  const out = await PDFDocument.load(bytes);
  ok(out.getPageCount() === 3 && /R-[0-9A-F]{8}/.test(out.getSubject() ?? ""), "ประทับลายน้ำครบทุกหน้า");
  ok(!bytes.includes(Buffer.from("0812345678")) && !bytes.includes(Buffer.from("ผู้ขอ")), "ไฟล์ไม่มีข้อมูลส่วนบุคคลของผู้ขอ");
  fs.writeFileSync(DIR + "/research-watermarked.pdf", bytes);
  for (let i = 2; i <= 5; i++) {
    const r = await guestCtx.request.get(BASE + `/research/request/${token}/file`, { maxRedirects: 0 });
    ok(r.status() === 200, `ดาวน์โหลดครั้งที่ ${i}`);
  }
  const sixth = await guestCtx.request.get(BASE + `/research/request/${token}/file`, { maxRedirects: 0 });
  ok(sixth.status() >= 300 && sixth.status() < 400 && (sixth.headers().location ?? "").includes("err=1"), "ครั้งที่ 6 ถูกปฏิเสธ");
  ok(sql(`select downloads from work_submissions where id = '${id}'`) === "5", "นับยอดดาวน์โหลดของงาน");

  console.log("● ยกเลิกสิทธิ์");
  await d.goto(BASE + "/work/requests?s=approved");
  await d.getByRole("button", { name: "ยกเลิกสิทธิ์" }).click();
  await d.fill("textarea", "ทดสอบยกเลิกสิทธิ์");
  await d.getByRole("button", { name: "ยืนยันไม่อนุมัติ" }).click();
  await d.getByText("ผู้ขอ ทดสอบ").waitFor({ state: "detached" });
  ok(sql("select status from research_requests") === "rejected", "ยกเลิกสิทธิ์แล้ว");
  await guest.goto(BASE + `/research/request/${token}`);
  await guest.getByText("ทดสอบยกเลิกสิทธิ์").waitFor();
  ok(true, "ผู้ขอเห็นเหตุผล");

  console.log("● ความปลอดภัยของข้อมูล");
  const env = Object.fromEntries(fs.readFileSync(".env.local", "utf8").trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2)));
  const H = { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, Authorization: "Bearer " + env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "Content-Type": "application/json" };
  const anon1 = await fetch(env.NEXT_PUBLIC_SUPABASE_URL + "/rest/v1/research_requests?select=contact", { headers: H });
  const b1 = await anon1.text();
  ok(anon1.status >= 400 || b1 === "[]", "ผู้ไม่ได้เข้าสู่ระบบอ่านคำขอไม่ได้");
  const lib = await (await fetch(env.NEXT_PUBLIC_SUPABASE_URL + "/rest/v1/rpc/research_library", { method: "POST", headers: H, body: "{}" })).text();
  ok(lib.includes(TITLE) && !/media_url|drive_file|https?:\/\//.test(lib), "ข้อมูลคลังสาธารณะไม่มีลิงก์ไฟล์");
  const cons = await fetch(env.NEXT_PUBLIC_SUPABASE_URL + "/rest/v1/rpc/research_request_consume", { method: "POST", headers: H, body: JSON.stringify({ p_hash: "0".repeat(64) }) });
  ok(cons.status >= 400, "ผู้ไม่ได้เข้าสู่ระบบเรียกตัดสิทธิ์ดาวน์โหลดเองไม่ได้");

  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  const mp = await m.newPage();
  for (const u of ["/research", `/research/${id}`, `/research/request/${token}`]) {
    await mp.goto(BASE + u);
    await mp.waitForLoadState("networkidle");
    ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `มือถือไม่มีแถบเลื่อนแนวนอน ${u.replace(/[A-Za-z0-9_-]{32}/, "…")}`);
  }
  await mp.goto(BASE + "/research");
  await mp.screenshot({ path: SHOT + "8-library-mobile.png", fullPage: true });
  await mp.goto(BASE + `/research/${id}`);
  await mp.screenshot({ path: SHOT + "9-detail-mobile.png", fullPage: true });

  console.log("● นำเข้างานวิจัยจากระบบเดิม (ชีต Research)");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Username", "Password", "Name"], ["teacher1", "ห้ามนำเข้า", "นางครูดี ตั้งใจ"]]), "Users");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["ID", "Title", "Author", "Grade", "LearningGroup", "Type", "PdfLink", "Views", "Downloads", "Tags", "Timestamp"],
    ["R9001", "วิจัยนำเข้าทดสอบ", "นางครูดี  ตั้งใจ", "ประถมศึกษาปีที่ 3", "คณิตศาสตร์", "วิจัยหน้าเดียว", "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view", 7, 2, "เศษส่วน", "14/05/2026 10:00:00"],
    ["R9002", "วิจัยของคนนอกระบบ", "นายไม่มี ในระบบ", "ป.1", "ภาษาไทย", "วิจัยหน้าเดียว", "", 0, 0, "", "14/05/2026 10:00:00"],
  ]), "Research");
  const xlsxPath = path.join(DIR, "legacy-research.xlsx");
  XLSX.writeFile(wb, xlsxPath);
  await d.goto(BASE + "/work/import");
  await d.setInputFiles("input[type=file]", xlsxPath);
  await d.getByText(/พบ 0 แผน · 0 บันทึกหลังสอน · 2 งานวิจัย/).waitFor();
  await d.getByRole("button", { name: /^นำเข้า/ }).click();
  await d.getByText(/นำเข้าเสร็จแล้ว: เพิ่มใหม่ 1/).waitFor();
  ok(sql("select status || '|' || views || '|' || downloads || '|' || grade_label || '|' || media_type from work_submissions where legacy_id = 'research:R9001'") === "approved|7|2|ป.3|วิจัยหน้าเดียว", "นำเข้าเป็นอนุมัติแล้ว พร้อมสถิติเดิม");
  await d.getByRole("button", { name: /^นำเข้า/ }).click();
  await d.getByText(/เพิ่มใหม่ 0 · ปรับปรุง 1/).waitFor();
  ok(sql("select count(*) from work_submissions where legacy_id like 'research:%'") === "1", "นำเข้าซ้ำไม่เพิ่มแถว");
  await guest.goto(BASE + "/research");
  await guest.getByText("วิจัยนำเข้าทดสอบ").first().waitFor();
  ok(await guest.getByText("ห้ามนำเข้า").count() === 0, "ไม่อ่านข้อมูลชีต Users");

  ok(errors.length === 0, "ไม่มี error ในหน้าเว็บ" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close();
  console.log("ผ่านทั้งหมด");
})().catch((e) => { console.error(e); process.exit(1); });
