// E2E: แจ้งผลการเรียนออนไลน์ — วิชาการนำเข้าไฟล์ระบบเดิม ประกาศผล · ครูประจำชั้นสร้างรหัส เขียนความเห็น พิมพ์สลิป
// · ผู้ปกครองดูผลด้วยเลขประจำตัว + รหัส (และลิงก์ QR) · ข้อมูลสมมติทั้งหมด
// รันหลัง scripts/local-stack/start.sh + next build && next start -p 3000 (ผู้ใช้ทดสอบ: admin.test, krusomjai = ครูประจำชั้น ป.3/1)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");
const os = require("os");
const XLSX = require("xlsx");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };
const SHOTS = process.env.E2E_SHOTS || "";

const errors = [];
async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, serviceWorkers: "block", locale: "th-TH", deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  return page;
}
async function login(browser, user, opts) {
  const page = await newPage(browser, opts);
  await page.goto(BASE + "/login");
  await page.fill("#username", user);
  await page.fill("#password", "pass1234");
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/sis/login"));
  return page;
}
const settle = async (p) => { await p.waitForLoadState("load"); await p.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {}); if (await p.locator(".driver-popover").count()) await p.keyboard.press("Escape"); };
const shot = async (p, name, full = false) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name), fullPage: full }); };

/** ไฟล์ส่งออกของระบบเดิม (สมมติ): ป.3/1 + ป.4/1 + เลขประจำตัวที่ไม่มีในทะเบียน 1 คน + ชีต Users ที่ต้องไม่ถูกอ่าน */
function legacyFile(dir, p3, p4) {
  const students = [], scores = [];
  const subj = [
    ["P3TH", "ป.3", "วิชาภาษาไทย", "LEARNING_AREA", "ความสามารถพื้นฐานด้านการเรียนรู้", 7, 1],
    ["P3MA", "ป.3", "วิชาคณิตศาสตร์", "LEARNING_AREA", "ความสามารถพื้นฐานด้านการเรียนรู้", 7, 2],
    ["P3SC", "ป.3", "วิชาวิทยาศาสตร์และสิ่งแวดล้อม", "LEARNING_AREA", "ความสามารถด้านการประยุกต์ใช้ในชีวิตประจำวัน", 2, 3],
    ["P3GU", "ป.3", "กิจกรรมแนะแนว", "LEARNER_ACTIVITY", "กิจกรรมพัฒนาผู้เรียน", null, 4],
    ["P4TH", "ป.4", "ภาษาไทย", "BASIC", "รายวิชาพื้นฐาน", 4, 1],
    ["P4MA", "ป.4", "คณิตศาสตร์", "BASIC", "รายวิชาพื้นฐาน", 4, 2],
    ["P4SC", "ป.4", "วิทยาศาสตร์และเทคโนโลยี", "BASIC", "รายวิชาพื้นฐาน", 3, 3],
    ["P4EN", "ป.4", "ภาษาอังกฤษเพื่อการสื่อสาร", "ADDITIONAL", "รายวิชาเพิ่มเติม", 1, 4],
    ["P4GU", "ป.4", "แนะแนว", "LEARNER_ACTIVITY", "กิจกรรมพัฒนาผู้เรียน", null, 5],
  ];
  const grade = (s) => (s >= 80 ? 4 : s >= 75 ? 3.5 : s >= 70 ? 3 : s >= 65 ? 2.5 : s >= 60 ? 2 : s >= 55 ? 1.5 : s >= 50 ? 1 : 0);
  const level = (s) => (s >= 80 ? "เชี่ยวชาญ" : s >= 70 ? "ชำนาญ" : s >= 60 ? "พัฒนา" : s >= 50 ? "เริ่มต้น" : "ต้องพัฒนา");
  const add = (codes, g, prefix) => codes.forEach((code, i) => {
    const id = `${prefix}${i}`;
    students.push({ studentId: id, studentCode: code, studentCodeNormalized: code, grade: g, status: "ACTIVE", firstName: "ชื่อสมมติ" });
    for (const s of subj.filter((x) => x[1] === g)) {
      const sc = s[3] === "LEARNER_ACTIVITY" ? 100 : 52 + ((i * 7 + s[6] * 11) % 45);
      scores.push({ studentId: id, subjectId: s[0], academicYear: 2569, term: 1, score: sc, grade: s[3] === "LEARNER_ACTIVITY" ? "ผ่าน" : grade(sc), performanceLevel: g === "ป.3" ? level(sc) : "", status: "ACTIVE" });
    }
  });
  add(p3, "ป.3", "A"); add(p4, "ป.4", "B"); add(["99999"], "ป.4", "X");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(students), "Students");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(subj.map(([subjectId, g, subjectName, subjectType, category, credits, sortOrder]) =>
    ({ subjectId, subjectCode: subjectId, subjectName, grade: g, category, subjectType, credits, maxScore: 100, sortOrder, status: "ACTIVE" }))), "Subjects");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(scores), "Scores");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{ username: "x", passwordHash: "not-a-real-hash" }]), "Users");
  const f = path.join(dir, "legacy-grades.xlsx");
  XLSX.writeFile(wb, f);
  return f;
}

(async () => {
  sql("delete from report_terms; delete from report_access_codes; delete from report_lookup_attempts; delete from report_views");
  const codesOf = (cls) => sql(`select s.student_code from enrollments e join students s on s.id=e.student_id where e.classroom_id=${cls} and s.status='studying' order by e.number`).split("\n").filter(Boolean);
  const p3 = codesOf(140), p4 = codesOf(170);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gr-"));
  const file = legacyFile(dir, p3, p4);
  const browser = await chromium.launch();

  console.log("1) วิชาการนำเข้าไฟล์ระบบเดิม");
  const a = await login(browser, "admin.test");
  await a.goto(BASE + "/report-cards"); await settle(a);
  ok(await a.getByText("ยังไม่มีผลการเรียนในระบบ").isVisible(), "ยังไม่มีผล: แสดงทางไปนำเข้า");
  await a.goto(BASE + "/report-cards/import"); await settle(a);
  await a.setInputFiles("input[type=file]", file);
  await a.getByText("ตรวจก่อนนำเข้า").waitFor();
  ok(await a.locator("tbody tr").count() === 2, "ตัวอย่างแยกรายชั้น ป.3 ป.4");
  const n = p3.length + p4.length + 1;
  ok(await a.getByRole("button", { name: `นำเข้า ${n} คน` }).isVisible(), `พร้อมนำเข้า ${n} คน`);
  await shot(a, "gr-import.png", true);
  await a.getByRole("button", { name: `นำเข้า ${n} คน` }).click();
  await a.getByText(`นำเข้าแล้ว ${n - 1} คน`, { exact: false }).first().waitFor();
  ok(await a.getByText("99999").isVisible(), "แจ้งเลขประจำตัวที่ไม่พบในทะเบียน");
  ok(Number(sql("select count(*) from report_cards where year=2569 and term=1")) === n - 1, "บันทึกบัตรรายงานครบ");
  ok(sql("select count(*) from report_cards where data::text like '%ชื่อสมมติ%' or data::text like '%not-a-real-hash%'") === "0", "ไม่มีชื่อหรือข้อมูลชีต Users ติดมา");

  console.log("2) ประกาศผล");
  await a.goto(BASE + "/report-cards"); await settle(a);
  await a.getByRole("button", { name: "ประกาศผล" }).click();
  await a.getByText("เปิดให้ผู้ปกครองดูอยู่").waitFor();
  ok(sql("select status from report_terms where year=2569 and term=1") === "published", "สถานะประกาศแล้ว");
  await shot(a, "gr-overview.png", true);

  console.log("3) ครูประจำชั้น: เห็นเฉพาะห้องตน สร้างรหัส ความเห็น สลิป");
  const t = await login(browser, "krusomjai", { mobile: true });
  await t.goto(BASE + "/report-cards"); await settle(t);
  ok(await t.locator("a[href*='/report-cards/']").filter({ hasText: "ป." }).count() === 1, "เห็นห้องเดียว (ป.3/1)");
  const r404 = await t.goto(BASE + "/report-cards/170"); ok(r404.status() === 404, "เปิดห้องอื่นไม่ได้");
  await t.goto(BASE + "/report-cards/140"); await settle(t);
  await t.getByRole("button", { name: /^สร้างรหัส \d+ คน$/ }).click();
  await t.getByText(/สร้างรหัสแล้ว \d+ คน/).waitFor();
  ok(Number(sql("select count(*) from report_access_codes c join enrollments e on e.student_id=c.student_id where e.classroom_id=140")) === p3.length, "รหัสครบทุกคนในห้อง");
  await t.reload(); await settle(t);
  await t.getByRole("button", { name: "เขียนความเห็นครู" }).first().click();
  await t.fill("#comment", "ตั้งใจเรียนดีมาก ควรฝึกอ่านออกเสียงที่บ้าน");
  await t.getByRole("button", { name: "บันทึกความเห็น" }).click();
  await t.getByText("บันทึกความเห็นแล้ว").waitFor();
  await shot(t, "gr-class-mobile.png", true);
  await t.getByRole("link", { name: "ดูบัตรรายงาน" }).first().click(); await settle(t);
  ok(await t.getByText("ตั้งใจเรียนดีมาก").isVisible(), "ดูบัตรรายงานเห็นความเห็นครู");
  await t.goto(BASE + "/report-cards/140/slips"); await settle(t);
  await t.locator("img[alt^='QR ดูผลการเรียน']").first().waitFor();
  ok(await t.locator("img[alt^='QR ดูผลการเรียน']").count() === p3.length, "สลิปมี QR ครบทุกคน");
  const slipPage = await newPage(browser);
  await slipPage.context().addCookies(await t.context().cookies());
  await slipPage.goto(BASE + "/report-cards/140/slips"); await settle(slipPage);
  await slipPage.locator("img[alt^='QR ดูผลการเรียน']").first().waitFor();
  await slipPage.emulateMedia({ media: "print" });
  await shot(slipPage, "gr-slips-print.png", true);
  await slipPage.context().close();

  console.log("4) ผู้ปกครองดูผล");
  const code = sql(`select c.code from report_access_codes c join students s on s.id=c.student_id where s.student_code='${p3[0]}'`);
  const p = await newPage(browser, { mobile: true });
  await p.goto(BASE + "/results"); await settle(p);
  await p.fill("#sc", p3[0]); await p.fill("#pin", code === "000000" ? "111111" : "000000");
  await p.getByRole("button", { name: /ดูผล/ }).click();
  await p.locator("p[role=alert]").waitFor();
  ok(/ไม่ถูกต้อง/.test(await p.locator("p[role=alert]").innerText()), "รหัสผิด: แจ้งไม่ถูกต้อง");
  await p.fill("#pin", code);
  await p.getByRole("button", { name: /ดูผล/ }).click();
  await p.getByText("ตั้งใจเรียนดีมาก").waitFor();
  ok(await p.locator("[aria-label*='ระดับที่คาดหวัง']").count() > 0, "บัตร ป.3 แสดงบันไดพร้อมระดับที่คาดหวัง");
  await shot(p, "gr-parent-p3-mobile.png", true);
  ok(Number(sql("select times from report_views v join students s on s.id=v.student_id where s.student_code='" + p3[0] + "'")) >= 1, "บันทึกการเปิดดู");

  // ลิงก์ QR (# ไม่ถูกส่งไปเซิร์ฟเวอร์) · ป.4 แสดงเกรดเฉลี่ย
  const s4 = p4[0];
  sql(`insert into report_access_codes(student_id, code) select id, '246810' from students where student_code='${s4}' on conflict (student_id) do update set code='246810'`);
  const q = await newPage(browser);
  await q.goto(`${BASE}/results#${s4}-246810`); await settle(q);
  await q.getByText("ผลการเรียนเฉลี่ย").first().waitFor();
  ok(!q.url().includes("246810"), "ล้างรหัสออกจากแถบที่อยู่หลังเข้าดู");
  await shot(q, "gr-parent-p4.png", true);

  ok(errors.length === 0, "ไม่มีข้อผิดพลาดในหน้าเว็บ" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log("ผ่านทั้งหมด");
})().catch((e) => { console.error(e); process.exit(1); });
