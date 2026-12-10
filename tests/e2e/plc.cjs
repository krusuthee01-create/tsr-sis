// E2E: PLC — บันทึก 7 ข้อ (คำถามนำ ทำไม 5 ครั้ง หลักการ สมาชิก) · ตรวจความครบถ้วน · วงจรขั้นถัดไป · สิทธิ์มองเห็น
// · รับรอง · พิมพ์ A4 · สรุป/ชั่วโมงรายคน · นำเข้าไฟล์ระบบเดิม (ไฟล์สมมติ) — ข้อมูลสมมติทั้งหมด
// รันหลัง scripts/local-stack/start.sh + next build && next start -p 3000 (ผู้ใช้ทดสอบ: teacher.test teacher2.test director.test admin.test)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const XLSX = require("xlsx");
const fs = require("fs");
const os = require("os");
const path = require("path");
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
const settle = async (p) => { await p.waitForLoadState("networkidle"); if (await p.locator(".driver-popover").count()) await p.keyboard.press("Escape"); };
const cards = (p) => p.locator("a[href*='/plc/'] p.text-lg");

/** ไฟล์ระบบเดิมสมมติ: ชีต USERS (ต้องไม่ถูกอ่าน) + PLC_RECORDS + PLC_MEMBERS */
function fakeLegacyFile() {
  const serial = (iso) => Date.parse(iso + "T00:00:00Z") / 86400000 + 25569;
  const H = ["ID", "FORM_TYPE", "SUBJECT", "GROUP_NAME", "ACT_DATE", "START_TIME", "END_TIME", "HOURS", "TEACHER_NAME", "TEACH_SUBJECT", "LESSON_TOPIC",
    "P1_PROBLEM", "P1_CAUSE", "P1_SOLUTION", "P2_PLAN_ELEM", "IMG1", "SIG_RECORDER", "CREATED_BY", "TIMESTAMP", "PDF_LINK"];
  const row = (o) => H.map((h) => o[h] ?? null);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["USERNAME", "PASSWORD"], ["fake", "fake-password"]]), "USERS");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([H,
    row({ ID: "PLC-1-2569-0901", FORM_TYPE: "PLC-1", SUBJECT: "ภาษาไทย", GROUP_NAME: "กลุ่มสมมติ", ACT_DATE: serial("2026-06-04"), START_TIME: 16 / 24, END_TIME: 17 / 24,
      TEACHER_NAME: "นางครูดี ตั้งใจ", LESSON_TOPIC: "เรื่องสมมติ", P1_PROBLEM: "ปัญหาสมมติ", IMG1: "https://drive.google.com/file/d/FAKEIMG00001/view",
      SIG_RECORDER: "data:image/png;base64,FAKE", CREATED_BY: "นางครูดี ตั้งใจ", TIMESTAMP: serial("2026-06-05"), PDF_LINK: "https://drive.google.com/file/d/FAKEPDF00001/view" }),
    row({ ID: "PLC-2-2569-0902", FORM_TYPE: "PLC-2", GROUP_NAME: "กลุ่มสมมติ", ACT_DATE: serial("2569-06-11"), P2_PLAN_ELEM: "ครบถ้วน", CREATED_BY: "นางครูดี  ตั้งใจ" }),
    row({ ID: "PLC-3-2569-0903", FORM_TYPE: "PLC-3", GROUP_NAME: "กลุ่มสมมติ", ACT_DATE: serial("2026-06-18"), CREATED_BY: "ชื่อที่ไม่มีในทะเบียน" }),
  ]), "PLC_RECORDS");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["MEMBER_ID", "PLC_ID", "FULLNAME", "ROLE_NAME"],
    ["PLC-1-2569-0901-M1", "PLC-1-2569-0901", "นางครูดี ตั้งใจ", "Model Teacher"], ["PLC-1-2569-0901-M2", "PLC-1-2569-0901", "นายครูสอง ทดสอบ", "Buddy"]]), "PLC_MEMBERS");
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "plc-e2e-")), "legacy-plc.xlsx");
  XLSX.writeFile(wb, f);
  return f;
}

(async () => {
  sql("delete from plc_records");
  const browser = await chromium.launch();

  console.log("● ครูบันทึก PLC (มือถือ): คำถามนำ ทำไม 5 ครั้ง หลักการ สมาชิก ตรวจความครบถ้วน");
  const t = await login(browser, "teacher.test", { mobile: true });
  await t.goto(BASE + "/plc/new"); await settle(t);
  await t.fill("#p-group", "กลุ่มครูภาษาไทย (สมมติ)");
  await t.fill("#p-title", "แก้ปัญหาการอ่านสะกดคำ (สมมติ)");
  await t.selectOption("#p-step", "problem");
  await t.getByRole("radio", { name: "พฤติกรรม/การดูแลช่วยเหลือนักเรียน" }).click();
  ok(await t.locator("text=ไม่ระบุชื่อนักเรียนในบันทึก").count() === 1, "คำถามนำเปลี่ยนตามประเภทหัวข้อ");
  await t.getByRole("radio", { name: "ปัญหาการเรียนรู้ของนักเรียน" }).click();
  await t.fill("#p-issue", "นักเรียนกลุ่มหนึ่งอ่านสะกดคำที่มีตัวสะกดไม่ได้ (ข้อมูลสมมติ)");
  await t.getByRole("button", { name: /ทำไม” 5 ครั้ง/ }).click();
  await t.locator("text=ทำไม ครั้งที่ 1?").locator("..").locator("input").fill("ไม่รู้จักมาตราตัวสะกด");
  await t.locator("text=ทำไม ครั้งที่ 2?").locator("..").locator("input").fill("ฝึกแจกลูกน้อย");
  await t.getByRole("button", { name: "ใส่ในข้อ 2" }).click();
  ok((await t.inputValue("#p-cause")).includes("สาเหตุหลัก: ฝึกแจกลูกน้อย"), "ทำไม 5 ครั้ง เติมข้อ 2");
  await t.getByRole("button", { name: "+ การสอนซ่อมเสริม" }).click();
  ok((await t.inputValue("#p-principle")).startsWith("การสอนซ่อมเสริม"), "แตะหลักการเติมข้อ 3");
  await t.fill("[aria-label='ค้นหาครูเพื่อเพิ่ม']", "ครูสอง");
  await t.locator("div.max-h-48 button").first().click();
  await t.fill("[aria-label='ชื่อบุคคลภายนอก']", "ศน.สมมติ");
  await t.getByRole("button", { name: "เพิ่ม", exact: true }).click();
  await t.getByRole("button", { name: "ส่งบันทึก" }).click();
  ok(await t.locator("text=ตรวจความครบถ้วนก่อนส่ง").count() === 1, "เตือนข้อที่ยังไม่กรอกก่อนส่ง");
  await t.getByRole("button", { name: "ส่งบันทึก" }).click();
  await t.waitForURL(/\/plc\/[0-9a-f-]{36}$/); await settle(t);
  const id1 = t.url().split("/").pop();
  ok(sql(`select status || '|' || hours || '|' || (select count(*) from plc_members where plc_id = '${id1}') from plc_records where id = '${id1}'`) === "submitted|1.0|3", "ส่งแล้ว ชั่วโมงคำนวณจากเวลา สมาชิก 3 คน");

  console.log("● ขั้นถัดไปของวงจร ดึงข้อ 1–3 และสมาชิก · บันทึกร่าง");
  await t.getByRole("link", { name: /บันทึกขั้นถัดไป/ }).click(); await t.waitForURL(/prev=/); await settle(t);
  ok(await t.inputValue("#p-step") === "action" && (await t.inputValue("#p-issue")).includes("อ่านสะกดคำ"), "ขั้นถัดไป = ออกแบบ/ลงมือ และดึงข้อ 1");
  await t.getByRole("button", { name: "บันทึกร่าง" }).click();
  await t.waitForURL(/\/plc\/[0-9a-f-]{36}$/); await settle(t);
  const id2 = t.url().split("/").pop();
  ok(sql(`select status || '|' || prev_id from plc_records where id = '${id2}'`) === `draft|${id1}`, "ร่างเชื่อมกับขั้นก่อนหน้า");

  console.log("● สิทธิ์: สมาชิกเห็น · ครูที่ไม่เกี่ยวข้องไม่เห็น");
  const t2 = await login(browser, "teacher2.test");
  await t2.goto(BASE + "/plc"); await settle(t2);
  ok(await cards(t2).count() === 2, "สมาชิกเห็นบันทึกทั้ง 2 ขั้น");
  await t2.goto(BASE + `/plc/${id1}`); await settle(t2);
  ok(await t2.getByRole("link", { name: /แก้ไข/ }).count() === 0, "สมาชิกแก้ไขไม่ได้");
  const head = await login(browser, "head.test");
  await head.goto(BASE + "/plc"); await settle(head);
  ok(await cards(head).count() === 0, "ครูที่ไม่เกี่ยวข้อง (ยังไม่เป็นหัวหน้าวิชาการ) ไม่เห็น");

  console.log("● ผอ. รับรอง · ครูแก้ไม่ได้ · พิมพ์ A4");
  const d = await login(browser, "director.test");
  await d.goto(BASE + "/plc?t=queue"); await settle(d);
  ok(await cards(d).count() === 1, "แท็บรอรับรองมี 1 รายการ (ร่างไม่นับ)");
  await d.goto(BASE + `/plc/${id1}`); await settle(d);
  await d.getByRole("button", { name: /รับรองบันทึก/ }).click();
  await d.getByRole("button", { name: "ยกเลิกการรับรอง" }).waitFor();
  ok(sql(`select status from plc_records where id = '${id1}'`) === "certified", "รับรองแล้ว");
  await t.goto(BASE + `/plc/${id1}`); await settle(t);
  ok(await t.getByRole("link", { name: /แก้ไข/ }).count() === 0, "ผู้บันทึกแก้บันทึกที่รับรองแล้วไม่ได้");
  await t.goto(BASE + `/plc/${id1}/print`); await settle(t);
  const doc = await t.locator("article").innerText();
  ok(doc.includes("Professional Learning Community Logbook") && doc.includes("ลายมือชื่อ") && doc.includes("ผู้รับรอง") && doc.includes("ศน.สมมติ"), "แบบพิมพ์ A4 ตามแบบฟอร์ม พร้อมตารางสมาชิก");

  console.log("● สรุป / ชั่วโมงรายคน · ค้นหา");
  await d.goto(BASE + "/plc?t=summary"); await settle(d);
  ok(await d.locator("tbody tr", { hasText: "ครูสอง" }).locator("td").last().innerText() === "1", "ชั่วโมง PLC ของสมาชิก = 1");
  await d.goto(BASE + "/plc?t=all&q=" + encodeURIComponent("สะกด")); await settle(d);
  ok(await cards(d).count() === 2, "ค้นหาพบทั้ง 2 ขั้น");

  console.log("● นำเข้าไฟล์ระบบเดิม (ไฟล์สมมติ)");
  const a = await login(browser, "admin.test");
  await a.goto(BASE + "/plc/import"); await settle(a);
  await a.setInputFiles("#plc-import-file", fakeLegacyFile());
  await a.getByRole("button", { name: /^นำเข้า 2 บันทึก/ }).waitFor();
  ok(true, "จับคู่ผู้บันทึกได้ 2 จาก 3 (ชื่อที่ไม่มีในทะเบียนถูกข้าม)");
  await a.getByRole("button", { name: /^นำเข้า 2 บันทึก/ }).click();
  await a.locator("text=นำเข้าเรียบร้อย").waitFor({ timeout: 20000 });
  ok(sql("select string_agg(legacy_id || ':' || act_date || ':' || coalesce(plan_check ->> '0', '-'), ',' order by legacy_id) from plc_records where legacy_id is not null")
    === "PLC-1-2569-0901:2026-06-04:-,PLC-2-2569-0902:2026-06-11:ครบถ้วน", "นำเข้า 2 บันทึก แปลงปี พ.ศ. และรายการพิจารณาแผน");
  ok(sql("select count(*) from plc_records where coalesce(legacy_pdf, '') like '%base64%' or issue like '%base64%'") === "0", "ไม่นำเข้าลายเซ็น");
  await a.goto(BASE + "/plc/import"); await a.setInputFiles("#plc-import-file", fakeLegacyFile());
  await a.getByRole("button", { name: /^นำเข้า 2 บันทึก/ }).click();
  await a.locator("text=ปรับปรุง 2").waitFor({ timeout: 20000 });
  ok(sql("select count(*) from plc_records where legacy_id is not null") === "2", "นำเข้าซ้ำไม่เพิ่มซ้ำ");

  await browser.close();
  if (errors.length) { console.error("page errors:\n" + errors.join("\n")); process.exit(1); }
  console.log("ผ่านทั้งหมด");
})().catch((e) => { console.error(e); process.exit(1); });
