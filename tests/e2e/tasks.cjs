// E2E: ติดตามงาน (ผอ. มอบหมาย → ครูรายงาน) · ปฏิทินโรงเรียน · บันทึกการปฏิบัติงาน — ข้อมูลสมมติ
// รันหลัง scripts/local-stack/start.sh (ใช้ผู้ใช้ krusomjai จาก start.sh และสร้างผู้ใช้ทดสอบเพิ่มเอง)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const SHOT = (process.env.SHOT_DIR || "/tmp/tsr-shots") + "/tasks-";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };

const USERS = [
  { u: "krusomjai", name: "สมใจ ธุรการ", prefix: "นาง", role: "clerk" },
  { u: "director.test", name: "สมชาย ผู้บริหาร", prefix: "นาย", role: "director" },
  { u: "teacher.test", name: "ครูดี ตั้งใจ", prefix: "นาง", role: "teacher" },
  { u: "teacher2.test", name: "ครูสอง ทดสอบ", prefix: "นาย", role: "teacher" },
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
      saraban_role = '${x.role}' where email = '${x.u}@users.tsr-sis.local'`);
  }
}

async function login(browser, user, mobile) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" } : { viewport: { width: 1200, height: 900 }, serviceWorkers: "block" });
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

const errors = [];
(async () => {
  fs.mkdirSync(SHOT.replace(/tasks-$/, ""), { recursive: true });
  await setupUsers();
  sql("delete from work_logs; delete from tasks; delete from calendar_events");
  const today = sql("select public.today_th()");
  const due = sql("select public.today_th() + 2");
  const browser = await chromium.launch();

  console.log("● ผอ. มอบหมายงานให้ครู 2 คน");
  const d = await login(browser, "director.test");
  await d.goto(BASE + "/tasks");
  await d.getByText("ยังไม่มีงานที่มอบหมาย").waitFor();
  await d.goto(BASE + "/tasks/new");
  await d.fill("#t-title", "ส่งแผนการจัดการเรียนรู้ภาคเรียนที่ 2");
  await d.fill("#t-detail", "ส่งไฟล์ PDF ทุกรายวิชาที่สอน");
  await d.selectOption("#t-group", { label: "ฝ่ายวิชาการ" });
  await d.fill("#t-due", due);
  await d.getByRole("button", { name: /มอบหมายงานและแจ้งเตือน/ }).click();
  await d.getByText("กรุณาเลือกผู้รับผิดชอบอย่างน้อย 1 คน").waitFor();
  ok(true, "ไม่เลือกผู้รับผิดชอบ → แจ้งเตือนในฟอร์ม");
  await d.fill("[aria-label=ค้นหาครู]", "ครูดี");
  await d.getByLabel(/นางครูดี ตั้งใจ/).check();
  await d.fill("[aria-label=ค้นหาครู]", "ครูสอง");
  await d.getByLabel(/นายครูสอง ทดสอบ/).check();
  await d.screenshot({ path: SHOT + "01-new.png", fullPage: true });
  await d.getByRole("button", { name: /มอบหมายงานและแจ้งเตือน/ }).click();
  await d.waitForURL(/\/tasks\/[0-9a-f-]{36}$/);
  const taskId = d.url().split("/").pop();
  ok(sql(`select count(*) from task_assignees where task_id = '${taskId}'`) === "2", "บันทึกงานพร้อมผู้รับผิดชอบ 2 คน");
  await d.getByText("ผู้รับผิดชอบ (2)").waitFor();

  console.log("● ครู: หน้าแรกเตือนงานใกล้กำหนด แล้วรายงานติดปัญหา/เสร็จ");
  const t = await login(browser, "teacher.test", true);
  await t.getByText("งานที่ต้องติดตาม").waitFor();
  ok(await t.getByText("ส่งแผนการจัดการเรียนรู้ภาคเรียนที่ 2").isVisible(), "หน้าแรกครูแสดงงานใกล้กำหนด");
  await t.screenshot({ path: SHOT + "02-teacher-home.png", fullPage: true });
  await t.goto(BASE + "/tasks");
  await t.getByText("งานค้าง").waitFor();
  ok(!(await t.getByRole("link", { name: "งานทั้งหมด" }).count()), "ครูไม่เห็นแท็บของ ผอ.");
  await t.getByText("ส่งแผนการจัดการเรียนรู้ภาคเรียนที่ 2").click();
  await t.waitForURL(/\/tasks\/[0-9a-f-]{36}$/);
  await t.getByRole("radio", { name: "ติดปัญหา" }).click();
  await t.getByRole("button", { name: "บันทึก", exact: true }).click();
  await t.getByText(/กรุณาระบุปัญหาที่ติดขัด/).waitFor();
  ok(true, "ติดปัญหาโดยไม่ระบุปัญหา → แจ้งเตือน");
  await t.fill("[aria-label=บันทึก]", "ยังไม่ได้รับคู่มือหลักสูตรฉบับใหม่");
  await t.getByRole("button", { name: "บันทึก", exact: true }).click();
  await t.getByText("แจ้ง ผอ. แล้ว").waitFor();
  ok(sql(`select a.status from task_assignees a join staff s on s.id = a.staff_id where a.task_id = '${taskId}' and s.email like 'teacher.test@%'`) === "blocked", "สถานะติดปัญหาบันทึกแล้ว");
  await t.screenshot({ path: SHOT + "03-teacher-report.png", fullPage: true });

  console.log("● ผอ. เห็นงานติดปัญหาในภาพรวมและหน้าแรก แล้วตอบความเห็น");
  await d.goto(BASE + "/");
  await d.getByText(/ครูแจ้งติดปัญหา 1 รายการ/).waitFor();
  ok(true, "หน้าแรก ผอ. แสดงจำนวนงานติดปัญหา");
  await d.goto(BASE + "/tasks");
  await d.getByText("ต้องติดตาม").waitFor();
  ok(await d.getByRole("cell", { name: "นางครูดี ตั้งใจ" }).isVisible(), "ตารางงานรายครูแสดงครู");
  await d.screenshot({ path: SHOT + "04-overview.png", fullPage: true });
  await d.goto(BASE + `/tasks/${taskId}`);
  await d.getByText("ยังไม่ได้รับคู่มือหลักสูตรฉบับใหม่").waitFor();
  await d.fill("[aria-label='แสดงความเห็น']", "ส่งคู่มือให้ทางไลน์แล้วครับ");
  await d.getByRole("button", { name: "ส่งความเห็น" }).click();
  await d.getByText("ส่งคู่มือให้ทางไลน์แล้วครับ").waitFor();
  ok(true, "ผอ. แสดงความเห็นได้");

  await t.reload();
  await t.getByText("ส่งคู่มือให้ทางไลน์แล้วครับ").waitFor();
  await t.getByRole("radio", { name: "✓ เสร็จแล้ว" }).click();
  await t.getByRole("button", { name: "บันทึก", exact: true }).click();
  await t.getByText(/บันทึกว่าเสร็จแล้ว/).waitFor();
  ok(sql(`select a.status || a.progress from task_assignees a join staff s on s.id = a.staff_id where a.task_id = '${taskId}' and s.email like 'teacher.test@%'`) === "done100", "ครูกดเสร็จแล้ว → 100%");

  console.log("● ครูอีกคนไม่เห็นงานที่ไม่ได้รับมอบหมาย");
  const other = sql(`insert into tasks (title, created_by) select 'งานลับเฉพาะ', id from staff where email like 'director.test@%' returning id`);
  sql(`insert into task_assignees (task_id, staff_id) select '${other.split("\n")[0]}', id from staff where email like 'teacher2.test@%'`);
  await t.goto(BASE + "/tasks");
  await t.getByText(/งานที่เสร็จแล้ว \(1\)/).waitFor();
  ok(!(await t.getByText("งานลับเฉพาะ").count()), "ครูไม่เห็นงานของคนอื่น");

  console.log("● ปฏิทิน: ธุรการเพิ่มกิจกรรม ครูเห็นแต่แก้ไม่ได้");
  const c = await login(browser, "krusomjai");
  await c.goto(BASE + "/calendar");
  await c.getByRole("button", { name: /เพิ่มกิจกรรม/ }).click();
  await c.fill("#e-title", "ประชุมครูประจำเดือน");
  await c.selectOption("#e-kind", "meeting");
  await c.fill("#e-from", today);
  await c.fill("#e-st", "15:30");
  await c.fill("#e-place", "ห้องประชุม");
  await c.fill("[aria-label=ค้นหาครู]", "ครูดี");
  await c.getByRole("button", { name: "นางครูดี ตั้งใจ" }).click();
  await c.getByRole("button", { name: "บันทึก", exact: true }).click();
  await c.getByText("ประชุมครูประจำเดือน").last().waitFor();
  ok(sql("select count(*) from calendar_events where kind = 'meeting'") === "1", "บันทึกกิจกรรมในปฏิทิน");
  await c.screenshot({ path: SHOT + "05-calendar.png", fullPage: true });
  await t.goto(BASE + "/calendar");
  await t.getByText("ประชุมครูประจำเดือน").last().waitFor();
  ok(await t.getByText("เกี่ยวกับท่าน", { exact: true }).last().isVisible(), "ครูเห็นป้าย \"เกี่ยวกับท่าน\"");
  ok(!(await t.getByRole("button", { name: /เพิ่มกิจกรรม/ }).count()), "ครูไม่มีปุ่มเพิ่มกิจกรรม");
  await t.screenshot({ path: SHOT + "06-calendar-mobile.png", fullPage: true });

  console.log("● บันทึกการปฏิบัติงาน: ครูบันทึก ผอ. เปิดดูของครูได้");
  await t.goto(BASE + "/worklog");
  await t.selectOption("#w-cat", "development");
  await t.fill("#w-hours", "3");
  await t.fill("#w-detail", "อบรมออนไลน์การจัดการเรียนรู้เชิงรุก");
  await t.getByRole("button", { name: "บันทึก", exact: true }).click();
  await t.getByText("บันทึกแล้ว", { exact: true }).waitFor();
  await t.getByText("อบรมออนไลน์การจัดการเรียนรู้เชิงรุก").waitFor();
  ok(sql("select count(*) from work_logs") === "1", "บันทึกการปฏิบัติงานแล้ว");
  await t.screenshot({ path: SHOT + "07-worklog.png", fullPage: true });
  await d.goto(BASE + "/worklog");
  const tid = sql("select id from staff where email like 'teacher.test@%'");
  await d.selectOption("select >> nth=0", tid);
  await d.waitForURL(/staff=/);
  await d.getByText("อบรมออนไลน์การจัดการเรียนรู้เชิงรุก").waitFor();
  ok(!(await d.getByRole("button", { name: "ลบบันทึก" }).count()), "ผอ. ดูได้แต่ลบบันทึกของครูไม่ได้");
  const t2 = await login(browser, "teacher2.test");
  await t2.goto(BASE + `/worklog?staff=${tid}`);
  await t2.getByText("ยังไม่มีบันทึกในภาคเรียนนี้").waitFor();
  ok(true, "ครูคนอื่นเปิดบันทึกของครูท่านนี้ไม่ได้ (เห็นของตนเอง)");

  ok(errors.length === 0, "ไม่มี error ในหน้าเว็บ" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
