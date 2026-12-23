// E2E: ระบบผลงาน — ครูบันทึกผลงานนักเรียน + ครูผู้ฝึกสอน · สิทธิ์มองเห็นก่อน/หลังยืนยัน · ส่งคืนแก้ไข · ยืนยัน
// · แฟ้มผลงาน · ข้อมูลสมมติทั้งหมด
// รันหลัง scripts/local-stack/start.sh + next build && next start -p 3000 (ผู้ใช้ทดสอบ: teacher.test teacher2.test head.test admin.test)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };

const errors = [];
async function login(browser, user, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.mobile ? { width: 390, height: 844 } : { width: 1200, height: 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, serviceWorkers: "block", locale: "th-TH" });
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
const TITLE = "การแข่งขันคัดลายมือ (สมมติ E2E)";

(async () => {
  sql("delete from achievements where title like '%(สมมติ E2E)%'");
  const student = sql("select s.first_name||' '||s.last_name||'|'||s.id from students s join enrollments e on e.student_id=s.id and e.year=(select max(year) from enrollments) where s.status='studying' order by s.last_name, s.first_name limit 1").split("|");
  const browser = await chromium.launch();

  console.log("1) ครูบันทึกผลงานนักเรียน (มือถือ)");
  const t1 = await login(browser, "teacher.test", { mobile: true });
  await t1.goto(BASE + "/achievements/new?for=student"); await settle(t1);
  await t1.selectOption("#a-level", "province");
  await t1.fill("#a-title", TITLE);
  await t1.selectOption("#a-result", "gold");
  await t1.fill("#a-org", "สพป.สมมติ");
  // นักเรียน: ค้นด้วยชื่อ
  await t1.fill("input[aria-label='ค้นหานักเรียน']", student[0].split(" ")[0]);
  const pick = t1.locator("button", { hasText: student[0].split(" ")[1] }).first();
  await pick.waitFor();
  await pick.click();
  // ครูผู้ฝึกสอน: ตนเอง + ครูสอง
  await t1.getByRole("tab", { name: "ครู / บุคลากร" }).click();
  await t1.fill("input[aria-label='ค้นหาครู']", "ครูดี");
  await t1.locator("button", { hasText: "ครูดี" }).first().click();
  await t1.fill("input[aria-label='ค้นหาครู']", "ครูสอง");
  await t1.locator("button", { hasText: "ครูสอง" }).first().click();
  ok(await t1.locator("select[aria-label*='ครูดี']").inputValue() === "coach", "ครูที่เพิ่มหลังนักเรียนตั้งเป็นครูผู้ฝึกสอนให้อัตโนมัติ");
  await t1.locator("input[type=checkbox]").first().check(); // ผลงานโรงเรียน
  await t1.getByRole("button", { name: /1.1 ผลสัมฤทธิ์/ }).click();
  await t1.getByRole("button", { name: "บันทึกและส่งตรวจ" }).click();
  await t1.waitForURL(/\/achievements\/[0-9a-f-]{36}$/);
  await settle(t1);
  const id = t1.url().split("/").pop();
  ok(await t1.locator("h1", { hasText: TITLE }).count() === 1, "เปิดหน้าผลงานหลังบันทึก");
  const db = sql(`select status||'|'||year||'|'||for_school||'|'||array_to_string(sar_standards,',')||'|'||(select count(*) from achievement_people where achievement_id=a.id) from achievements a where id='${id}'`);
  ok(db.startsWith("submitted|") && db.includes("|true|1.1|3"), `บันทึกในฐานข้อมูล: ${db}`);
  ok(sql(`select count(*) from achievement_people where achievement_id='${id}' and student_id='${student[1]}' and class_label is not null`) === "1", "ผูกนักเรียนพร้อมชั้นเรียน");

  console.log("2) สิทธิ์มองเห็นก่อนยืนยัน");
  const t2 = await login(browser, "teacher2.test");
  await t2.goto(BASE + `/achievements/${id}`); await settle(t2);
  ok(await t2.locator("h1", { hasText: TITLE }).count() === 1, "ครูผู้ฝึกสอนที่ถูกผูกเห็นผลงาน");
  ok(await t2.getByRole("link", { name: "แก้ไข" }).count() === 0, "ผู้ถูกผูกแก้ไม่ได้");
  const hd = await login(browser, "head.test");
  await hd.goto(BASE + "/achievements"); await settle(hd);
  ok(await hd.getByText(TITLE).count() === 0, "ครูอื่นไม่เห็นผลงานที่ยังไม่ยืนยัน");

  console.log("3) ผู้ตรวจสอบส่งคืน → ครูแก้ → ยืนยัน");
  const ad = await login(browser, "admin.test");
  await ad.goto(BASE + "/achievements?t=queue"); await settle(ad);
  ok(await ad.getByText(TITLE).count() === 1, "แท็บรอตรวจสอบมีผลงาน");
  await ad.goto(BASE + `/achievements/${id}`); await settle(ad);
  await ad.getByRole("button", { name: "ส่งคืนให้แก้ไข" }).click();
  await ad.fill("textarea", "ยังไม่ได้แนบเกียรติบัตร");
  await ad.getByRole("button", { name: "ส่งคืนให้แก้ไข" }).click();
  await ad.getByText("ส่งคืนแล้ว: ยังไม่ได้แนบเกียรติบัตร").waitFor();
  ok(sql(`select status from achievements where id='${id}'`) === "rejected", "สถานะส่งคืน");
  await t1.goto(BASE + "/achievements?t=mine"); await settle(t1);
  // นับจากฐานข้อมูลจริง: ข้อมูลทดสอบอื่นอาจมีผลงานส่งคืนของครูคนเดียวกันค้างอยู่
  const back = sql(`select count(*) from achievements where status='rejected' and created_by=(select created_by from achievements where id='${id}')`);
  ok(await t1.getByText(new RegExp(`ถูกส่งคืนให้แก้ไข ${back} รายการ`)).count() === 1, `ครูเห็นแจ้งผลงานถูกส่งคืน (${back} รายการ)`);
  await t1.goto(BASE + `/achievements/${id}/edit`); await settle(t1);
  await t1.fill("#a-desc", "แนบเกียรติบัตรภายหลัง");
  await t1.getByRole("button", { name: "บันทึกการแก้ไข" }).click();
  await t1.waitForURL(new RegExp(`/achievements/${id}$`));
  ok(sql(`select status from achievements where id='${id}'`) === "submitted", "แก้แล้วกลับเป็นรอตรวจ");
  await ad.goto(BASE + `/achievements/${id}`); await settle(ad);
  await ad.getByRole("button", { name: "ยืนยันผลงาน" }).click();
  await ad.getByText(/^ยืนยันแล้ว · โดย/).waitFor();
  ok(sql(`select status from achievements where id='${id}'`) === "verified", "ยืนยันแล้ว");

  console.log("4) หลังยืนยัน");
  await hd.goto(BASE + "/achievements"); await settle(hd);
  ok(await hd.getByText(TITLE).count() === 1, "ครูทุกคนเห็นในผลงานโรงเรียน");
  await hd.goto(BASE + "/achievements?who=student&lv=province"); await settle(hd);
  ok(await hd.getByText(TITLE).count() === 1, "กรองผลงานนักเรียน ระดับจังหวัด");
  await t1.goto(BASE + `/achievements/${id}`); await settle(t1);
  ok(await t1.getByRole("link", { name: "แก้ไข" }).count() === 0, "ผู้บันทึกแก้ผลงานที่ยืนยันแล้วไม่ได้");

  console.log("5) แฟ้มผลงาน");
  const t2id = sql("select id from staff where email='teacher2.test@users.tsr-sis.local'");
  await t2.goto(BASE + `/achievements/portfolio/${t2id}`); await settle(t2);
  ok(await t2.getByText("ผลงานนักเรียน / ทีมที่ฝึกสอนหรือสนับสนุน").count() === 1 && await t2.getByRole("link", { name: TITLE }).count() === 1, "แฟ้มผลงานครูผู้ฝึกสอนมีผลงานนักเรียน");
  ok(await t2.getByText(/อบรม \/ พัฒนาตนเอง \(/).count() === 1, "แฟ้มผลงานของตนเองรวมงานอบรมจากระบบอื่น");
  await hd.goto(BASE + `/achievements/portfolio/${t2id}`); await settle(hd);
  ok(await hd.getByText("แสดงเฉพาะเจ้าของแฟ้มและผู้บริหาร").count() === 1, "ครูอื่นไม่เห็นข้อมูลอบรม/PLC ในแฟ้มของคนอื่น");
  await ad.goto(BASE + "/achievements/portfolio/school"); await settle(ad);
  ok(await ad.getByRole("link", { name: TITLE }).count() === 1, "แฟ้มผลงานโรงเรียนมีผลงาน");
  await ad.goto(BASE + `/students/${student[1]}?tab=achievements`); await settle(ad);
  ok(await ad.getByRole("link", { name: TITLE }).count() === 1, "แท็บผลงานในหน้านักเรียน");

  console.log("6) สรุป / รายงาน");
  await hd.goto(BASE + "/achievements/summary"); await settle(hd);
  ok(await hd.getByText("นักเรียนที่ได้รับรางวัล").first().count() === 1, "หน้าสรุปแสดงสถิติ");
  const row = await hd.locator("table.data-table tbody tr", { hasText: "นักเรียน" }).first().innerText();
  ok(/\t1\s*$/.test(row) || row.trim().endsWith("1"), `ตารางกลุ่ม × ระดับนับผลงานนักเรียน: ${row.replace(/\s+/g, " ")}`);
  ok(await hd.locator("details[open]", { hasText: "1.1 ผลสัมฤทธิ์ทางวิชาการ" }).getByRole("link", { name: TITLE }).count() === 1, "ผลงานอยู่ในหลักฐาน SAR มาตรฐาน 1.1");
  const [dl] = await Promise.all([hd.waitForEvent("download"), hd.getByRole("button", { name: "ส่งออก Excel" }).click()]);
  const xf = require("path").join(require("fs").mkdtempSync(require("path").join(require("os").tmpdir(), "ach-e2e-")), "ach.xlsx");
  await dl.saveAs(xf);
  const XLSX = require("xlsx");
  const wb = XLSX.read(require("fs").readFileSync(xf));
  ok(wb.SheetNames.join(",") === "ผลงานทั้งหมด,รายบุคคล,สรุปตามระดับ", "Excel 3 ชีต");
  const all = XLSX.utils.sheet_to_json(wb.Sheets["ผลงานทั้งหมด"], { header: 1 });
  ok(all.some((r) => r[2] === TITLE && String(r[7]).includes(student[0].split(" ")[0])), "ชีตผลงานมีชื่อผลงานและผู้ได้รับ");
  await hd.goto(BASE + "/achievements/report"); await settle(hd);
  ok(await hd.getByText("รายงานผลงานนักเรียน ครู และสถานศึกษา").count() === 1 && await hd.getByText(TITLE).count() >= 2, "รายงาน A4 มีผลงานในส่วนนักเรียนและโรงเรียน");

  console.log("7) ทำเนียบเกียรติยศสาธารณะ (ไม่เข้าสู่ระบบ)");
  const anonCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "th-TH" });
  const pub = await anonCtx.newPage();
  pub.on("pageerror", (e) => errors.push(`anon: ${e.message}`));
  await pub.goto(BASE + "/honors"); await settle(pub);
  ok(!pub.url().includes("/login") && await pub.getByText(TITLE).count() === 0, "ยังไม่ติ๊กเผยแพร่ = ไม่แสดงในหน้าสาธารณะ");
  sql(`set session_replication_role = replica; update achievements set publish = true where id = '${id}'`);
  await pub.reload(); await settle(pub);
  const card = pub.locator("li", { hasText: TITLE });
  ok(await card.count() === 1, "ผลงานที่ยืนยันแล้ว + เผยแพร่ แสดงในทำเนียบ");
  const txt = await card.innerText();
  ok(txt.includes(student[0].split(" ")[0]) && !txt.includes(student[0].split(" ")[1]), "นักเรียนแสดงเฉพาะชื่อ ไม่มีนามสกุล");
  ok(txt.includes("ครูผู้ฝึกสอน") && txt.includes("เหรียญทอง · ระดับจังหวัด"), "แสดงผลที่ได้และครูผู้ฝึกสอน");
  await pub.goto(BASE + "/honors?lv=national"); await settle(pub);
  ok(await pub.getByText(TITLE).count() === 0 && await pub.getByText("ไม่พบผลงานตามเงื่อนไข").count() === 1, "กรองตามระดับ");
  await pub.screenshot({ path: process.env.E2E_SHOT_DIR ? `${process.env.E2E_SHOT_DIR}/honors-m.png` : require("path").join(require("os").tmpdir(), "honors-m.png"), fullPage: true });

  await browser.close();
  if (errors.length) { console.error("หน้าเว็บมีข้อผิดพลาด:\n" + errors.join("\n")); process.exit(1); }
  console.log("ผ่านทั้งหมด");
})().catch((e) => { console.error(e); process.exit(1); });
