// E2E: ส่งงาน / ประเมิน วPA — ตั้งค่า → ผู้ต้องส่ง → กรรมการ 3 ท่าน (1 ท่านภายนอก) → ครูส่ง PA1 (ไฟล์) PA2 (ลิงก์)
//      → ผู้ดูแลรับทราบ/ส่งกลับ → กรรมการประเมินตามแบบ PA2 → ยืนยันผล → ครูรับทราบ → ใบ PA3 → นำเข้าไฟล์ระบบเดิม (สมมติ)
// ข้อมูลสมมติทั้งหมด · รันหลัง work.cjs (ใช้ผู้ใช้ชุดเดียวกัน) และ next start ที่ตั้ง SARABAN_DRIVE_FAKE_DIR (Drive จำลอง)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const XLSX = require(path.join(__dirname, "../../node_modules/xlsx"));
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const DIR = process.env.SHOT_DIR || "/tmp/tsr-shots";
const SHOT = DIR + "/pa-";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };
const step = (s) => console.log("▶", s);
async function waitSql(q, want, ms = 15000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) { v = sql(q); if (v === want) return v; await new Promise((r) => setTimeout(r, 300)); }
  return v;
}
const errors = [];
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

async function login(browser, user, mobile) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block", deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 900 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  // หน้าในระบบแสดงผลแบบสตรีม (loading.tsx): รอให้เนื้อหาแสดงและพร้อมใช้งานก่อนตรวจ
  for (const fn of ["goto", "reload"]) {
    const orig = page[fn].bind(page);
    page[fn] = async (...args) => { const r = await orig(...args); await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {}); return r; };
  }
  page.on("pageerror", (e) => errors.push(`${user}: ${e.message}`));
  page.on("dialog", (d) => d.accept());
  await page.goto(BASE + "/login");
  await page.fill("#username", user);
  await page.fill("#password", "pass1234");
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/sis/login"));
  return page;
}
async function noHScroll(page, label) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(w <= 1, `${label}: ไม่มีแถบเลื่อนแนวนอน (${w}px)`);
}
/** กรอกแบบ PA2: ภาระงาน → ข้อที่ว่าง = lv → ส่วนที่ 2 → บันทึก */
async function fillPa2(page, lv, [m, qn, ql]) {
  await page.getByText("เป็นไปตามที่กำหนด", { exact: true }).click();
  await page.getByRole("button", { name: `ข้อที่ว่าง = ${lv}` }).click();
  const nums = page.locator("input[type=number]");
  await nums.nth(0).fill(String(m));
  await nums.nth(1).fill(String(qn));
  await nums.nth(2).fill(String(ql));
  await page.getByRole("button", { name: /บันทึกการประเมิน/ }).click();
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  ok(sql("select count(*) from staff where email in ('teacher.test@users.tsr-sis.local','teacher2.test@users.tsr-sis.local','director.test@users.tsr-sis.local','admin.test@users.tsr-sis.local') and approved") === "4", "มีผู้ใช้ทดสอบจาก work.cjs");
  const Y = Number(sql("select pa_fiscal_year(current_date)"));
  const tid = sql("select id from staff where email = 'teacher.test@users.tsr-sis.local'");
  const t2 = sql("select id from staff where email = 'teacher2.test@users.tsr-sis.local'");
  const did = sql("select id from staff where email = 'director.test@users.tsr-sis.local'");
  // ล้างข้อมูลรอบก่อน + ตำแหน่งสมมติ
  sql("delete from pa_results; delete from pa_scores; delete from pa_committees; delete from pa_submissions; delete from pa_members; delete from pa_externals; delete from pa_forms; delete from pa_settings");
  sql(`update staff set position = 'ครู', academic_rank = 'ชำนาญการพิเศษ' where id = '${tid}'`);
  sql(`update staff set position = 'ครู' where id = '${t2}'`);
  const browser = await chromium.launch();

  // ---------------- ผู้ดูแล: ตั้งค่า ----------------
  step("ผู้ดูแล: กำหนดการ + ผู้ต้องส่ง + ผู้ทรงคุณวุฒิ + กรรมการ");
  const a = await login(browser, "admin.test");
  await a.goto(BASE + "/pa");
  ok(await a.getByRole("link", { name: /ตั้งค่า \/ กรรมการ/ }).count() === 1, "ผู้ดูแลเห็นปุ่มตั้งค่า");
  await a.screenshot({ path: SHOT + "01-admin-empty.png", fullPage: true });
  await a.goto(BASE + `/pa/settings?y=${Y}`);
  await a.locator("input[name=pa2_mode][value=open]").check();
  await a.locator("input[name=pa3_mode][value=auto]").check();
  await a.fill("#pa3-s", "2026-01-01");
  await a.fill("#pa3-e", "2026-01-31");
  await a.getByRole("button", { name: /บันทึกกำหนดการ/ }).click();
  ok(await waitSql(`select pa1_mode || pa2_mode || pa3_mode || is_current from pa_settings where year = ${Y}`, "openopenautotrue") === "openopenautotrue", "บันทึกกำหนดการ (PA3 ตามวันที่ ปิดแล้ว)");
  await a.getByRole("button", { name: /เพิ่มครูทั้งหมด/ }).click();
  ok(Number(await waitSql(`select count(*) from pa_members where year = ${Y} and staff_id in ('${tid}','${t2}')`, "2")) === 2, "เพิ่มครูทั้งหมด (รวมครูทดสอบ 2 คน)");
  ok(sql(`select count(*) from pa_members where year = ${Y} and staff_id = '${did}'`) === "0", "ไม่รวมผู้อำนวยการ");
  // หน้าเดิมยังต้องทำงานได้หลังเพิ่มรายชื่อ (ไม่ reload)
  await a.getByRole("button", { name: /เพิ่มผู้ทรงคุณวุฒิ/ }).click();
  await a.fill("#ext-n", "ผู้ทรงคุณวุฒิสมมติ");
  await a.fill("#ext-o", "หน่วยงานสมมติ");
  await a.locator("form").filter({ has: a.locator("#ext-n") }).getByRole("button", { name: "บันทึก", exact: true }).click();
  const ext = await waitSql("select count(*) from pa_externals", "1");
  ok(ext === "1", "เพิ่มผู้ทรงคุณวุฒิภายนอก");
  const extId = sql("select id from pa_externals limit 1");
  // หน้าเดิมยังต้องทำงานได้หลังเพิ่มรายชื่อ (ไม่ reload)
  await a.selectOption(`#c-${tid}-1`, `s:${did}`);
  await a.selectOption(`#c-${tid}-2`, `s:${t2}`);
  await a.selectOption(`#c-${tid}-3`, `e:${extId}`);
  ok(await a.locator(`#c-${tid}-1 option[value="s:${tid}"]`).count() === 0, "เลือกผู้รับการประเมินเป็นกรรมการตนเองไม่ได้");
  await a.locator("li").filter({ has: a.locator(`#c-${tid}-1`) }).getByRole("button", { name: "บันทึก", exact: true }).click();
  ok(await waitSql(`select count(*) from pa_committees where year = ${Y} and staff_id = '${tid}'`, "3") === "3", "แต่งตั้งกรรมการครบ 3 ท่าน");
  await a.screenshot({ path: SHOT + "02-settings.png", fullPage: true });

  // ---------------- ครู: ส่งงาน (มือถือ) ----------------
  step("ครู: ส่ง PA1 (ไฟล์) และ PA2 (ลิงก์) · PA3 ปิดรับ");
  const t = await login(browser, "teacher.test", true);
  await t.goto(BASE + "/pa");
  await t.getByText("คณะกรรมการประเมินของฉัน").waitFor();
  ok(await t.getByText(`หลักฐานจากระบบ ปีงบประมาณ ${Y}`).count() === 1, "ครูเห็นหลักฐานของตนเองในหน้า PA");
  ok(!(await t.getByText("ด้านที่ 1 การจัดการเรียนรู้").isVisible()), "หลักฐานของครูพับไว้ ฟอร์มส่งงานอยู่ใกล้ด้านบน");
  await t.getByText(`หลักฐานจากระบบ ปีงบประมาณ ${Y}`).click();
  ok(await t.getByText("ด้านที่ 1 การจัดการเรียนรู้").isVisible(), "กดหัวการ์ดแล้วขยายดูหลักฐานตามด้านได้");
  ok(await t.getByText("ยังไม่ได้เลือกไฟล์").count() === 1, "ช่องแนบไฟล์เป็นภาษาไทย");
  ok(await t.getByText("ผู้ทรงคุณวุฒิสมมติ").count() > 0, "ครูเห็นรายชื่อกรรมการของตนเอง");
  await t.locator("input[name=round][value=PA3]").check();
  ok(await t.getByRole("button", { name: /PA3 ปิดรับ|PA3 หมด/ }).isDisabled(), "PA3 ปิดรับ: ปุ่มส่งใช้ไม่ได้");
  await t.locator("input[name=round][value=PA1]").check();
  await t.fill("#pa-title", "ข้อตกลงในการพัฒนางาน (สมมติ)");
  await t.setInputFiles("#pa-file", { name: "pa1-สมมติ.pdf", mimeType: "application/pdf", buffer: PDF });
  ok(await t.getByText("pa1-สมมติ.pdf").count() > 0, "แสดงชื่อไฟล์ที่เลือก");
  await t.getByRole("button", { name: "ส่ง PA1" }).click();
  ok(await waitSql(`select count(*) from pa_submissions where staff_id = '${tid}' and round = 'PA1' and drive_file_id is not null`, "1", 30000) === "1", "ส่ง PA1 พร้อมไฟล์ (Drive จำลอง)");
  await t.locator("input[name=round][value=PA2]").check();
  await t.fill("#pa-title", "รายงานผล (สมมติ)");
  await t.fill("#pa-url", "https://example.com/pa2-demo");
  await t.getByRole("button", { name: "ส่ง PA2" }).click();
  ok(await waitSql(`select count(*) from pa_submissions where staff_id = '${tid}' and round = 'PA2'`, "1") === "1", "ส่ง PA2 เป็นลิงก์");
  // RPC กันส่งเมื่อปิดรับ (ไม่ผ่านหน้าเว็บ)
  ok(sql(`select pa_round_closed(${Y}, 'PA3') is not null`) === "t", "ฐานข้อมูลยืนยัน PA3 ปิดรับ");
  await t.reload();
  await noHScroll(t, "หน้าครู 390px");
  await t.screenshot({ path: SHOT + "03-teacher-mobile.png", fullPage: true });
  await t.goto(BASE + "/pa/settings");
  ok(t.url().endsWith("/sis/pa"), "ครูเปิดหน้าตั้งค่าไม่ได้");

  // ---------------- ผู้ดูแล: ตรวจรายการ ----------------
  step("ผู้ดูแล: รับทราบ PA1 · ส่งกลับ PA2 แล้วครูส่งใหม่");
  await a.goto(BASE + `/pa?y=${Y}&t=review`);
  const row1 = a.locator("li").filter({ hasText: "ข้อตกลงในการพัฒนางาน (สมมติ)" });
  await row1.getByRole("button", { name: /^รับทราบ$/ }).click();
  ok(await waitSql(`select status from pa_submissions where round = 'PA1' and staff_id = '${tid}'`, "acknowledged") === "acknowledged", "รับทราบ PA1");
  const row2 = a.locator("li").filter({ hasText: "รายงานผล (สมมติ)" });
  await row2.getByRole("button", { name: /ส่งกลับแก้ไข/ }).click();
  await a.locator("textarea[id^=note-]").fill("แนบรายงานฉบับเต็ม (ทดสอบ)");
  await a.getByRole("button", { name: "ส่งกลับ", exact: true }).click();
  ok(await waitSql(`select status from pa_submissions where round = 'PA2' and staff_id = '${tid}'`, "returned") === "returned", "ส่งกลับ PA2 พร้อมเหตุผล");
  await t.goto(BASE + "/pa");
  ok(await t.getByText("แนบรายงานฉบับเต็ม (ทดสอบ)").count() > 0, "ครูเห็นเหตุผลที่ส่งกลับ");
  await t.locator("input[name=round][value=PA2]").check();
  await t.fill("#pa-title", "รายงานผล ฉบับแก้ไข (สมมติ)");
  await t.fill("#pa-url", "https://example.com/pa2-demo-v2");
  await t.getByRole("button", { name: "ส่ง PA2" }).click();
  ok(await waitSql(`select count(*) from pa_submissions where staff_id = '${tid}' and round = 'PA2' and status = 'submitted'`, "1") === "1", "ครูส่ง PA2 ใหม่");

  // ---------------- กรรมการประเมิน ----------------
  step("กรรมการ: ประเมินตามแบบ PA2 (กรรมการคนที่ 2 · ประธาน · ผู้ดูแลกรอกแทนกรรมการภายนอก)");
  const c2 = await login(browser, "teacher2.test", true);
  await c2.goto(BASE + "/pa?t=evaluate");
  await c2.getByRole("link", { name: /ประเมินตามแบบ PA2/ }).click();
  await c2.waitForURL(`**/pa/evaluate/${Y}/${tid}`);
  // แฟ้มหลักฐานกลาง: กรรมการ (ครูทั่วไป) เห็นหลักฐานของครูในปีงบประมาณ และเปิดงานต้นทางได้
  const evTitle = "บันทึกหลังสอนสมมติ (หลักฐาน e2e)";
  sql(`delete from work_submissions where title = '${evTitle}'`);
  const evId = sql(`insert into work_submissions (kind, staff_id, year, term, title, status, submitted_at) values ('post_teaching', '${tid}', ${Y - 1}, 2, '${evTitle}', 'pending', '${Y - 544}-12-01') returning id`).split("\n")[0];
  await c2.reload();
  await c2.getByText(`หลักฐานจากระบบ ปีงบประมาณ ${Y}`).waitFor();
  ok(await c2.getByText("ด้านที่ 3 การพัฒนาตนเองและวิชาชีพ").count() > 0, "กรรมการเห็นหลักฐานจัดตามด้าน PA2");
  await c2.getByText(/ดูรายการทั้งหมด/).click();
  await c2.getByRole("link", { name: evTitle }).click();
  await c2.waitForURL(`**/work/${evId}`);
  await c2.getByText(evTitle).first().waitFor();
  ok(true, "กรรมการเปิดงานต้นทางของครูที่ตนประเมินได้");
  await c2.goto(BASE + `/pa/evaluate/${Y}/${tid}`);
  await c2.getByRole("button", { name: /บันทึกการประเมิน/ }).click();
  ok(await c2.getByText(/ยังกรอกไม่ครบ/).count() > 0, "บันทึกไม่ได้เมื่อกรอกไม่ครบ");
  await fillPa2(c2, 4, [18, 9, 9]);
  ok(await waitSql(`select total from pa_scores where staff_id = '${tid}' and slot = 2`, "96.00") === "96.00", "กรรมการคนที่ 2: 60 + 36 = 96");
  await noHScroll(c2, "แบบ PA2 390px");
  await c2.screenshot({ path: SHOT + "04-pa2-mobile.png", fullPage: true });
  ok(sql(`select count(*) from pa_scores where staff_id = '${tid}'`) === "1", "ยังมีคะแนน 1 ท่าน");

  const d = await login(browser, "director.test");
  await d.goto(BASE + `/pa/evaluate/${Y}/${tid}?slot=1`);
  await fillPa2(d, 3, [15, 8, 8]);
  ok(await waitSql(`select total from pa_scores where staff_id = '${tid}' and slot = 1`, "76.00") === "76.00", "ประธาน: 45 + 31 = 76");
  await a.goto(BASE + `/pa/evaluate/${Y}/${tid}?slot=3`);
  ok(await a.getByText(/ผู้ดูแลกรอกคะแนนแทน/).count() === 1, "ผู้ดูแลเห็นข้อความกรอกแทนกรรมการภายนอก");
  await fillPa2(a, 4, [14, 7, 7]);
  ok(await waitSql(`select total from pa_scores where staff_id = '${tid}' and slot = 3`, "88.00") === "88.00", "กรรมการภายนอก (ผู้ดูแลกรอกแทน): 88");
  await t.goto(BASE + `/pa/result/${Y}/${tid}`);
  ok((await t.locator("body").innerText()).includes("ไม่พบ") || (await t.title()).includes("404") || !(await t.getByText("คะแนนเฉลี่ย").count()), "ครูยังไม่เห็นผลก่อนยืนยัน");

  step("ผู้ดูแล: ยืนยันผล → ครูรับทราบ → ใบ PA3");
  await a.goto(BASE + `/pa?y=${Y}&t=overview&f=confirm`);
  ok(await a.locator("li").filter({ hasText: "รอยืนยันผล" }).count() >= 1, "ตัวกรองรอยืนยันผล");
  await a.screenshot({ path: SHOT + "05-overview.png", fullPage: true });
  await a.goto(BASE + `/pa/evaluate/${Y}/${tid}`);
  await a.getByRole("button", { name: /ยืนยันผล \(ผ่าน · 86.67\)/ }).click();
  ok(await waitSql(`select avg || '|' || passed from pa_results where staff_id = '${tid}'`, "86.67|true") === "86.67|true", "ยืนยันผล: เฉลี่ย 86.67 ผ่าน");
  await t.goto(BASE + `/pa/result/${Y}/${tid}`);
  await t.getByRole("button", { name: /รับทราบผลการประเมิน/ }).click();
  ok(await waitSql(`select acknowledged_at is not null from pa_results where staff_id = '${tid}'`, "t") === "t", "ครูรับทราบผล");
  await t.screenshot({ path: SHOT + "06-result-mobile.png", fullPage: true });
  await t.goto(BASE + `/pa/print/${Y}/${tid}`);
  ok(await t.getByText("แบบสรุปผลการประเมินผลการพัฒนางานตามข้อตกลง").count() === 1, "เปิดใบ PA3");
  const pp = await browser.newContext({ viewport: { width: 900, height: 1200 }, deviceScaleFactor: 2 });
  const p3 = await pp.newPage();
  await p3.context().addCookies(await t.context().cookies());
  await p3.goto(BASE + `/pa/print/${Y}/${tid}`);
  await p3.screenshot({ path: SHOT + "07-pa3.png", fullPage: true });
  await p3.pdf({ path: DIR + "/pa-07-pa3.pdf", format: "A4" }).catch(() => {});

  step("ยืนยันผลแล้วแก้คะแนน/กรรมการไม่ได้");
  await c2.goto(BASE + `/pa/evaluate/${Y}/${tid}`);
  ok(await c2.getByRole("button", { name: /บันทึกการประเมิน/ }).count() === 0, "กรรมการเห็นแบบอ่านอย่างเดียว");
  await a.goto(BASE + `/pa/settings?y=${Y}`);
  ok(await a.locator(`#c-${tid}-1`).isDisabled(), "หน้าตั้งค่ากันแก้กรรมการหลังยืนยันผล");

  // ---------------- นำเข้าไฟล์ระบบเดิม (สมมติ) ----------------
  step("นำเข้าไฟล์ Excel ระบบเดิม (ข้อมูลสมมติ · มีคอลัมน์รหัสผ่านที่ต้องไม่ถูกอ่าน)");
  const nameOf = (id) => sql(`select coalesce(prefix,'') || first_name || ' ' || last_name from staff where id = '${id}'`);
  const tName = nameOf(t2);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["id", "teacherId", "name", "year", "round", "docType", "subject", "fileUrl", "externalLink", "file", "date", "status"],
    ["S1", "T2", tName, Y - 1, "PA1", "ข้อตกลงปีก่อน (สมมติ)", "ภาษาไทย", "https://example.com/old-pa1", "", "old.pdf", `${Y - 544}-11-01 10:00:00`, "รับทราบ"],
    ["S2", "T2", tName, Y - 1, "PA3", "หลักฐานปีก่อน (สมมติ)", "ภาษาไทย", "", "https://example.com/old-pa3", "", `${Y - 543}-08-01 10:00:00`, "ประเมินแล้ว"],
    ["S3", "T9", "บุคคลไม่มีในทะเบียน", Y - 1, "PA1", "x", "", "https://example.com/x", "", "", "", ""],
  ]), "Submissions");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["subId", "teacherName", "year", "comm1Name", "comm1Score", "comm2Name", "comm2Score", "comm3Name", "comm3Score", "avgScore", "result", "timestamp"],
    ["S2", tName, Y - 1, nameOf(did), 80, "กรรมการภายนอกสมมติ", 75, "กรรมการภายนอกสมมติ 2", 70, 75, "ผ่าน", `${Y - 543}-09-01 09:00:00`],
  ]), "Evaluations");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Key", "Value"], ["currentYear", Y - 1], ["adminPassword", "SECRET-PA"], ["pa1Mode", "closed"]]), "Settings");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["id", "name", "position", "password"], ["T2", tName, "ครู", "SECRET-PA"]]), "Teachers");
  const xlsxPath = path.join(DIR, "pa-legacy-demo.xlsx");
  XLSX.writeFile(wb, xlsxPath);
  await a.goto(BASE + `/pa/import?y=${Y}`);
  await a.setInputFiles("#pa-import-file", xlsxPath);
  await a.getByText("จับคู่ชื่อ").waitFor();
  ok(await a.getByText("บุคคลไม่มีในทะเบียน").count() === 1, "แสดงชื่อที่ไม่พบในทะเบียนให้เลือก");
  ok(!(await a.locator("body").innerText()).includes("SECRET-PA"), "ไม่แสดงรหัสผ่านในหน้าจอ");
  await a.screenshot({ path: SHOT + "08-import.png", fullPage: true });
  await a.getByRole("button", { name: "นำเข้าข้อมูล" }).click();
  await a.getByText("นำเข้าเรียบร้อย").waitFor({ timeout: 30000 });
  ok(sql("select count(*) from pa_submissions where legacy_id is not null") === "2", "นำเข้างาน 2 รายการ (ข้ามคนที่ไม่มีในทะเบียน)");
  ok(sql(`select avg || '|' || passed || '|' || legacy from pa_results where staff_id = '${t2}' and year = ${Y - 1}`) === "75.00|true|true", "นำเข้าผลเดิม: เฉลี่ย 75 ผ่าน (legacy)");
  ok(sql("select count(*) from pa_externals where name like 'กรรมการภายนอกสมมติ%'") === "2", "กรรมการที่ไม่มีในทะเบียน → ผู้ทรงคุณวุฒิภายนอก");
  await a.goto(BASE + `/pa/import?y=${Y}`);
  await a.setInputFiles("#pa-import-file", xlsxPath);
  await a.getByRole("button", { name: "นำเข้าข้อมูล" }).click();
  await a.getByText("นำเข้าเรียบร้อย").waitFor({ timeout: 30000 });
  ok(sql("select count(*) from pa_submissions where legacy_id is not null") === "2", "นำเข้าซ้ำไม่เพิ่มซ้ำ");
  const leak = sql("select count(*) from (select row_to_json(x)::text t from pa_settings x union all select row_to_json(x)::text from pa_submissions x union all select row_to_json(x)::text from audit_log x) s where t like '%SECRET-PA%'");
  ok(leak === "0", "ไม่มีรหัสผ่านในฐานข้อมูล");

  // หน้าจอมือถือของผู้ดูแล
  const am = await login(browser, "admin.test", true);
  await am.goto(BASE + `/pa?y=${Y}&t=overview`);
  await noHScroll(am, "ภาพรวม 390px");
  await am.screenshot({ path: SHOT + "09-overview-mobile.png", fullPage: true });
  await am.goto(BASE + `/pa/settings?y=${Y}`);
  await noHScroll(am, "ตั้งค่า 390px");

  await browser.close();
  ok(errors.length === 0, `ไม่มีข้อผิดพลาด JavaScript${errors.length ? ": " + errors.join(" | ") : ""}`);
  console.log("✅ ผ่านทั้งหมด");
})().catch((e) => { console.error("❌", e.message); process.exit(1); });
