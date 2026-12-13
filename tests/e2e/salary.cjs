// E2E: แจ้งผลการเลื่อนเงินเดือน — ผอ. สร้างรอบ กรอก คำนวณ ประกาศ · ครูเห็นเฉพาะของตนเอง (ตัวเลขซ่อนก่อน) รับทราบ พิมพ์
// · admin ทั่วไปไม่เห็น · นำเข้าไฟล์ระบบเดิม · ข้อมูลสมมติทั้งหมด
// รันหลัง scripts/local-stack/start.sh + next build && next start -p 3000 (ผู้ใช้ทดสอบ: director.test teacher.test teacher2.test admin.test)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");
const os = require("os");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };
const SHOTS = process.env.E2E_SHOTS || "";

const errors = [];
async function login(browser, user, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, serviceWorkers: "block", locale: "th-TH", deviceScaleFactor: opts.scale || 1 });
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
const settle = async (p) => { await p.waitForLoadState("load"); await p.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {}); if (await p.locator(".driver-popover").count()) await p.keyboard.press("Escape"); };
const shot = async (p, name, full = false) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name), fullPage: full }); };

(async () => {
  sql("delete from salary_rounds");
  sql("update staff set position='ครู', academic_rank='ชำนาญการพิเศษ' where email like 'teacher.test%'");
  sql("update staff set position='ครู', academic_rank='ชำนาญการ' where email like 'teacher2.test%'");
  const t1 = sql("select id from staff where email like 'teacher.test%'");
  const t2 = sql("select id from staff where email like 'teacher2.test%'");
  const browser = await chromium.launch();

  console.log("1) ผอ. สร้างรอบและกรอกผล");
  const d = await login(browser, "director.test", { scale: SHOTS ? 2 : 1 });
  await d.goto(BASE + "/salary/manage"); await settle(d);
  await d.fill("#fy", "2569");
  await d.selectOption("#rd", "2");
  await d.getByRole("button", { name: "สร้างรอบ" }).click();
  await d.waitForURL(/\/salary\/manage\/[0-9a-f-]{36}$/); await settle(d);
  const rid = d.url().split("/").pop();
  ok(sql(`select effective_date from salary_rounds where id='${rid}'`) === "2026-10-01", "รอบ 2 มีผล 1 ต.ค.");
  for (const id of [t1, t2]) {
    await d.selectOption("select:has(option:text('— เลือกบุคลากร —'))", id);
    await d.getByRole("button", { name: "เพิ่ม", exact: true }).click();
  }
  const rows = d.locator("tbody tr");
  ok(await rows.count() === 2, "เพิ่ม 2 คน");
  const row1 = rows.filter({ hasText: "ครูดี" });
  const row2 = rows.filter({ hasText: "ครูสอง" });
  ok(await row1.locator("select[aria-label='อันดับ']").inputValue() === "คศ.3", "อันดับจากวิทยฐานะ: คศ.3");
  ok(await row2.locator("select[aria-label='อันดับ']").inputValue() === "คศ.2", "อันดับจากวิทยฐานะ: คศ.2");
  await row1.locator("input[aria-label='เงินเดือนเดิม']").fill("53360");
  await row1.locator("input[aria-label='ร้อยละ']").fill("2.97");
  await row2.locator("input[aria-label='เงินเดือนเดิม']").fill("41000");
  await row2.locator("input[aria-label='ร้อยละ']").fill("3");
  await row2.locator("select[aria-label='ผลการประเมิน']").selectOption("ดีมาก");
  ok(await row1.textContent().then((t) => t.includes("54,830") && t.includes("1,470") && t.includes("49,330")), "คำนวณทันที: ฐาน 49,330 ได้ 1,470 ใหม่ 54,830");
  ok(await row2.textContent().then((t) => t.includes("41,620") && t.includes("พิเศษ 440")), "เต็มขั้น คศ.2: ใหม่ 41,620 + ค่าตอบแทนพิเศษ 440");
  await d.locator("summary", { hasText: "ข้อมูลคำสั่ง" }).click().catch(() => {});
  await d.getByRole("button", { name: /บันทึก \(2\)/ }).click();
  await d.getByText("บันทึกแล้ว 2 คน").waitFor();
  ok(sql(`select inc_amount::int||'|'||new_salary::int||'|'||special_pay::int||'|'||base_salary::int from salary_results where round_id='${rid}' and staff_id='${t1}'`) === "1470|54830|0|49330", "บันทึกครูดีในฐานข้อมูล");
  ok(sql(`select new_salary::int||'|'||special_pay::int from salary_results where round_id='${rid}' and staff_id='${t2}'`) === "41620|440", "บันทึกครูสองพร้อมค่าตอบแทนพิเศษ");
  ok(sql("select count(*) from audit_log where table_name='salary' and (new_data is not null or old_data is not null or note ~ '54830|54,830')") === "0", "ประวัติการแก้ไขไม่มีตัวเลขเงินเดือน");
  await shot(d, "s-manage.jpg", true);

  console.log("2) ก่อนประกาศ ครูไม่เห็น");
  const t = await login(browser, "teacher.test", { mobile: true, scale: SHOTS ? 3 : 1 });
  await t.goto(BASE + "/salary"); await settle(t);
  ok(await t.getByText("ยังไม่มีผลการเลื่อนเงินเดือนของท่าน").count() === 1, "ครูยังไม่เห็นผลก่อนประกาศ");
  ok(await t.getByRole("link", { name: /จัดการผลเลื่อนเงินเดือน/ }).count() === 0, "ครูไม่มีปุ่มจัดการ");

  console.log("3) ประกาศผล");
  await d.getByRole("button", { name: "ประกาศผล" }).click();
  await d.getByText(/ประกาศผลแล้ว 2 คน/).waitFor();
  ok(sql(`select status from salary_rounds where id='${rid}'`) === "published", "สถานะ = ประกาศแล้ว");

  console.log("4) ครูเห็นเฉพาะของตนเอง ตัวเลขซ่อนก่อน รับทราบ");
  await t.goto(BASE + "/"); await settle(t);
  ok(await t.getByText(/ผลการเลื่อนเงินเดือน ปีงบประมาณ 2569 ครั้งที่ 2 ประกาศแล้ว/).count() === 1, "หน้าแรกมีการ์ดรอรับทราบ (ไม่มีตัวเลข)");
  ok(!(await t.locator("main").textContent()).includes("54,830"), "หน้าแรกไม่แสดงตัวเลข");
  await t.goto(BASE + "/salary"); await settle(t);
  const main = () => t.locator("main").textContent();
  ok(!(await main()).includes("54,830") && (await main()).includes("• • • • •"), "ตัวเลขซ่อนไว้ก่อน");
  await shot(t, "s-teacher-hidden.jpg");
  await t.getByRole("button", { name: "แสดงตัวเลข" }).click();
  ok((await main()).includes("54,830") && (await main()).includes("1,465.10") && (await main()).includes("49,330"), "แสดงตัวเลขและวิธีคำนวณ");
  ok(!(await main()).includes("41,620"), "ไม่เห็นตัวเลขของครูอื่น");
  await shot(t, "s-teacher.jpg", true);
  await t.getByRole("button", { name: "รับทราบผล" }).click();
  await t.getByText(/รับทราบแล้ว เมื่อ/).waitFor();
  ok(sql(`select count(*) from salary_acks where round_id='${rid}' and staff_id='${t1}'`) === "1", "บันทึกการรับทราบ");
  await t.reload(); await settle(t);
  ok((await main()).includes("54,830"), "จำการแสดงตัวเลขไว้ในแท็บเดิม");
  await t.goto(BASE + `/salary/print/${rid}`); await settle(t);
  ok((await t.locator("article").count()) === 1 && (await t.locator("article").textContent()).includes("ครูดี") && (await t.locator("article").textContent()).includes("รับทราบในระบบ"), "ครูพิมพ์หนังสือแจ้งผลของตนเองได้ 1 ฉบับ");
  await t.goto(BASE + `/salary/print/${rid}?s=${t2}`); await settle(t);
  ok(await t.locator("article").count() === 0, "ครูเปิดหนังสือของผู้อื่นไม่ได้");
  await t.goto(BASE + "/salary/manage"); await settle(t);
  ok(new URL(t.url()).pathname === "/sis/salary", "ครูเข้าหน้าจัดการไม่ได้");

  console.log("5) ผู้ดูแลระบบทั่วไปไม่เห็นตัวเลข");
  const a = await login(browser, "admin.test");
  await a.goto(BASE + "/salary/manage"); await settle(a);
  ok(new URL(a.url()).pathname === "/sis/salary", "admin ทั่วไปเข้าหน้าจัดการไม่ได้");
  await a.goto(BASE + `/salary/print/${rid}`); await settle(a);
  ok(await a.locator("article").count() === 0, "admin ทั่วไปเปิดหนังสือแจ้งผลไม่ได้");

  console.log("6) ผอ. เห็นการรับทราบ แก้ผลแล้วต้องรับทราบใหม่ พิมพ์ทุกคน");
  await d.reload(); await settle(d);
  ok((await d.locator("main").textContent()).includes("รับทราบ 1/2"), "สรุปรับทราบ 1/2");
  await d.locator("tbody tr").filter({ hasText: "ครูดี" }).locator("input[aria-label='ร้อยละ']").fill("3");
  await d.getByRole("button", { name: /บันทึก \(1\)/ }).click();
  await d.getByText("บันทึกแล้ว 1 คน").waitFor();
  ok(sql(`select count(*) from salary_acks where round_id='${rid}' and staff_id='${t1}'`) === "0", "แก้ผลหลังประกาศ → ล้างการรับทราบ");
  await d.goto(BASE + `/salary/print/${rid}`); await settle(d);
  ok(await d.locator("article").count() === 2, "ผอ. พิมพ์หนังสือแจ้งทุกคน (2 ฉบับ)");
  await shot(d, "s-letter.jpg");

  console.log("7) นำเข้าไฟล์ระบบเดิม (ไฟล์สมมติ)");
  const XLSX = require("xlsx");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["ID", "Name", "Position", "Standing", "Phone", "Password"],
    ["1000000000001", "นางครูดี ตั้งใจ", "ครู คศ.3", "ชำนาญการพิเศษ", "", "fake-pass"],
    ["1000000000002", "นายไม่มี ในทะเบียน", "ครู", "ชำนาญการ", "", "fake-pass"],
  ]), "Teachers");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["ID", "Year", "Round", "OldSalary", "Percent", "NewSalary", "Result", "BaseSalary", "IncAmount"],
    ["1000000000001", 2569, 1, 51890, 2.97, 53360, "ดีเด่น", 49330, 1470],
    ["1000000000002", 2569, 1, 33000, 3, 34060, "ดี", 35270, 1060],
  ]), "Scores");
  const file = path.join(os.tmpdir(), "salary-legacy-fake.xlsx");
  XLSX.writeFile(wb, file);
  await d.goto(BASE + "/salary/manage/import"); await settle(d);
  await d.setInputFiles("input[type=file]", file);
  await d.getByText("จับคู่ชื่อกับทะเบียนครู").waitFor();
  ok(await d.locator("select[aria-label='จับคู่ นางครูดี ตั้งใจ']").inputValue() === t1, "จับคู่ชื่ออัตโนมัติ");
  ok(await d.locator("select[aria-label='จับคู่ นายไม่มี ในทะเบียน']").inputValue() === "", "ชื่อที่ไม่มีในทะเบียนไม่จับคู่");
  await d.getByRole("button", { name: /นำเข้า 1 แถว/ }).click();
  await d.waitForURL(/\/salary\/manage$/);
  ok(sql("select status||'|'||(select count(*) from salary_results x where x.round_id=r.id) from salary_rounds r where fiscal_year=2569 and round=1") === "published|1", "สร้างรอบ 2569/1 ประกาศแล้ว 1 คน");
  fs.unlinkSync(file);
  await t.goto(BASE + "/salary"); await settle(t);
  ok(await t.locator("table tbody tr").count() === 2, "ครูเห็นประวัติ 2 รอบ");

  console.log("8) จอแคบไม่มีแถบเลื่อนแนวนอนในหน้าครู");
  const w = await t.evaluate(() => document.documentElement.scrollWidth);
  ok(w <= 390, `ความกว้างหน้า ${w}px`);

  await browser.close();
  sql("delete from salary_rounds");
  if (errors.length) { console.error(errors); process.exit(1); }
  console.log("ผ่านทุกขั้น");
})().catch((e) => { console.error(e); process.exit(1); });
