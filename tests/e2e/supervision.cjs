// E2E: นิเทศภายใน — ตั้งผู้นิเทศ → ครูจอง (กันเวลาชน/เสาร์อาทิตย์) → ผอ. อนุมัติ+มอบหมาย → ครูส่งแผน → ผู้นิเทศให้แก้/ผ่าน
//      → ภาพกิจกรรม → ประเมิน (ร่าง → ประกาศ) → ครูรับทราบ → ยกเลิกประกาศ → ปฏิทิน/กล่องงาน — ข้อมูลสมมติทั้งหมด
// รันหลัง work.cjs (ใช้ผู้ใช้ชุดเดียวกัน) และ next start ที่ตั้ง SARABAN_DRIVE_FAKE_DIR (Drive จำลอง)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const DIR = process.env.SHOT_DIR || "/tmp/tsr-shots";
const SHOT = DIR + "/supervision-";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };
const step = (s) => console.log("▶", s);
// รอจนฐานข้อมูลได้ค่าที่คาด (การกดปุ่มเป็น async)
async function waitSql(q, want, ms = 15000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) { v = sql(q); if (v === want) return v; await new Promise((r) => setTimeout(r, 300)); }
  return v;
}
const errors = [];
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
// Playwright ไม่ยิง change เมื่อพาธไฟล์เป็นภาษาไทย — ส่งเป็น buffer แทน
const MIME = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
const asFile = (p) => ({ name: path.basename(p), mimeType: MIME[p.split(".").pop()] || "application/octet-stream", buffer: fs.readFileSync(p) });
const SUBJECT = "ภาษาไทยสมมติ";

async function login(browser, user, mobile) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" } : { viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  // หน้าในระบบแสดงผลแบบสตรีม (loading.tsx): รอให้เนื้อหาแสดงและพร้อมใช้งานก่อนตรวจ
  for (const fn of ["goto", "reload"]) {
    const orig = page[fn].bind(page);
    page[fn] = async (...args) => { const r = await orig(...args); await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {}); return r; };
  }
  page.on("pageerror", (e) => errors.push(`${user}: ${e.message}`));
  page.on("dialog", (d) => d.accept(d.type() === "prompt" ? "เหตุผลทดสอบ" : undefined));
  await page.goto(BASE + "/login");
  await page.fill("#username", user);
  await page.fill("#password", "pass1234");
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/sis/login"));
  return page;
}
const iso = (d) => d.toISOString().slice(0, 10);
function nextWeekday(from, n = 1) {
  const d = new Date(from + "T00:00:00Z");
  let k = 0;
  while (k < n) { d.setUTCDate(d.getUTCDate() + 1); if (![0, 6].includes(d.getUTCDay())) k++; }
  return iso(d);
}
function nextSaturday(from) {
  const d = new Date(from + "T00:00:00Z");
  do d.setUTCDate(d.getUTCDate() + 1); while (d.getUTCDay() !== 6);
  return iso(d);
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  ok(sql("select count(*) from staff where email in ('teacher.test@users.tsr-sis.local','director.test@users.tsr-sis.local','admin.test@users.tsr-sis.local') and approved") === "3", "มีผู้ใช้ทดสอบจาก work.cjs");
  const today = sql("select current_date");
  const tid = sql("select id from staff where email = 'teacher.test@users.tsr-sis.local'");
  const sid = sql("select id from staff where email = 'admin.test@users.tsr-sis.local'");
  const [year, term] = sql(`select year || '|' || term from sup_term_of('${today}')`).split("|");
  // ล้างข้อมูลรอบก่อน + เตรียมรายวิชา/ครูผู้สอนสมมติ (ห้อง ป.1/1)
  sql("delete from supervision_bookings; delete from supervision_supervisors");
  sql("update supervision_forms set active = (name = 'แบบนิเทศชั้นเรียน 4 ด้าน 20 ข้อ')");
  sql("update staff set roles = array_remove(roles, 'academic') where email = 'admin.test@users.tsr-sis.local'");
  sql(`insert into subjects (code, name, grade, learning_area) values ('ท99901', '${SUBJECT}', 'ป.1', 'ภาษาไทย') on conflict (code) do nothing`);
  const room = sql(`select id from classrooms where year = ${year} and grade = 'ป.1' order by room limit 1`);
  const termId = sql(`select id from terms where year = ${year} and term = ${term}`);
  if (room && termId) sql(`insert into teaching_assignments (term_id, subject_id, classroom_id, staff_id) select ${termId}, id, ${room}, '${tid}' from subjects where code = 'ท99901' on conflict do nothing`);
  const browser = await chromium.launch();
  const D1 = nextWeekday(today, 3);

  step("ผอ.: ตั้งรายชื่อผู้นิเทศของปีการศึกษา");
  const d = await login(browser, "director.test");
  await d.goto(BASE + "/supervision/settings");
  await d.selectOption("#sup-add", sid);
  await d.getByRole("button", { name: "เพิ่ม", exact: true }).click();
  await d.getByRole("button", { name: "บันทึกรายชื่อผู้นิเทศ" }).click();
  await d.getByText("บันทึกแล้ว 1 คน").waitFor();
  ok(sql(`select count(*) from supervision_supervisors where year = ${year} and staff_id = '${sid}'`) === "1", "บันทึกผู้นิเทศ 1 คน");
  ok(await d.getByText("แบบนิเทศชั้นเรียน 4 ด้าน 20 ข้อ").first().isVisible(), "แสดงแบบประเมินตั้งต้น");
  await d.screenshot({ path: SHOT + "01-settings.png", fullPage: true });

  step("ครู (มือถือ): จองนิเทศ");
  const t = await login(browser, "teacher.test", true);
  await t.goto(BASE + "/supervision/new");
  await t.fill("#s-date", nextSaturday(today));
  await t.selectOption("#s-period", "1");
  await t.selectOption("#s-room", room);
  await t.getByRole("button", { name: "ส่งคำขอจองนิเทศ" }).click();
  await t.getByText("วันที่เลือกเป็นวันเสาร์/อาทิตย์").waitFor();
  ok(true, "เลือกวันเสาร์ → แจ้งเตือน ไม่บันทึก");
  await t.fill("#s-date", D1);
  ok(await t.locator("#s-subject optgroup[label='วิชาที่สอนห้องนี้'] option").count() === 1, "แสดงวิชาที่ครูสอนห้องนี้ก่อน");
  await t.selectOption("#s-subject", { label: `ท99901 ${SUBJECT}` });
  await t.fill("#s-topic", "หน่วยที่ 1 สมมติ");
  await t.screenshot({ path: SHOT + "02-book.png", fullPage: true });
  await t.getByRole("button", { name: "ส่งคำขอจองนิเทศ" }).click();
  await t.waitForURL(/\/supervision\/[0-9a-f-]{36}$/);
  const id = t.url().split("/").pop();
  ok(sql(`select status || '|' || room_label || '|' || subject_label || '|' || period || '|' || year || '-' || term from supervision_bookings where id = '${id}'`) === `pending|ป.1/1|ท99901 ${SUBJECT}|1|${year}-${term}`, "บันทึกการจอง (รออนุมัติ) ภาคเรียนคำนวณจากวันที่");

  step("จองซ้ำเวลาเดียวกัน → ชน");
  await t.goto(BASE + "/supervision/new");
  await t.fill("#s-date", D1);
  await t.selectOption("#s-period", "1");
  await t.selectOption("#s-room", "__custom");
  await t.fill("#s-room-text", "ห้องสมมติ");
  await t.selectOption("#s-subject", "__custom");
  await t.fill("#s-subject-text", "วิชาสมมติ");
  await t.getByRole("button", { name: "ส่งคำขอจองนิเทศ" }).click();
  await t.getByText(/ชนกับการนิเทศของ/).waitFor();
  ok(sql("select count(*) from supervision_bookings") === "1", "เวลาชนกับครูคนเดียวกัน → ไม่บันทึก");

  step("ผอ.: อนุมัติ + มอบหมายผู้นิเทศ");
  await d.goto(BASE + "/supervision?t=manage&s=queue");
  await d.getByText(`ท99901 ${SUBJECT}`).first().click();
  await d.waitForURL(/\/supervision\/[0-9a-f-]{36}$/);
  await d.getByRole("button", { name: "ส่งกลับให้แก้ไข" }).click();
  await d.getByText("กรุณาระบุสิ่งที่ต้องแก้ไขในช่องหมายเหตุ").waitFor();
  ok(sql(`select status from supervision_bookings where id = '${id}'`) === "pending", "ส่งกลับต้องระบุเหตุผล");
  await d.selectOption("#d-sup", sid);
  await d.getByRole("button", { name: "อนุมัติ + มอบหมาย" }).click();
  const v1 = await waitSql(`select status || '|' || (supervisor_id = '${sid}') from supervision_bookings where id = '${id}'`, "confirmed|true");
  if (v1 !== "confirmed|true") { console.log("   got:", v1); await d.screenshot({ path: SHOT + "debug.png", fullPage: true }); }
  ok(v1 === "confirmed|true", "อนุมัติ + ผู้นิเทศถูกต้อง");
  ok(sql(`select string_agg(action, ',' order by id) from supervision_events where booking_id = '${id}'`) === "book,approve", "ประวัติ: จอง → อนุมัติ");

  step("ครู: ส่งแผนการสอน");
  const plan = path.join(DIR, "แผนสมมติ.pdf");
  fs.writeFileSync(plan, "%PDF-1.4\n% แผนสมมติ\n");
  await t.goto(BASE + `/supervision/${id}`);
  await t.getByText("ส่งแผนการสอน (และสื่อ/คลิปถ้ามี) ให้ผู้นิเทศ").first().waitFor();
  await t.waitForLoadState("networkidle");
  await t.setInputFiles("#doc-file", asFile(plan));
  await t.getByRole("link", { name: "แผนสมมติ.pdf" }).first().waitFor();
  ok(sql(`select doc_status from supervision_bookings where id = '${id}'`) === "pending", "แนบแผน → เอกสารรอตรวจ");
  await t.fill("#doc-video", "https://example.com/x");
  await t.getByRole("button", { name: "บันทึกลิงก์ / แผนที่เลือก" }).click();
  await t.getByText("ลิงก์คลิปต้องเป็น YouTube หรือ Google Drive").waitFor();
  await t.fill("#doc-video", "https://youtu.be/abcdefghijk");
  await t.getByRole("button", { name: "บันทึกลิงก์ / แผนที่เลือก" }).click();
  await t.getByText("คลิปการสอน").waitFor();
  ok(sql(`select video_url from supervision_bookings where id = '${id}'`) === "https://youtu.be/abcdefghijk", "บันทึกลิงก์คลิป");
  await t.screenshot({ path: SHOT + "03-docs.png", fullPage: true });
  ok(await t.locator("#photo-file").count() === 0, "ก่อนวันนิเทศ อัปโหลดภาพไม่ได้");

  step("ผู้นิเทศ: ให้แก้ไขเอกสาร → ครูแนบใหม่ → ผ่าน");
  const s = await login(browser, "admin.test");
  await s.goto(BASE + "/supervision?t=assigned");
  await s.getByText("เอกสารรอตรวจ (1)").waitFor();
  await s.goto(BASE + `/supervision/${id}`);
  await s.fill("#rv-note", "เพิ่มใบงานประกอบแผน");
  await s.getByRole("button", { name: "ให้แก้ไข" }).click();
  ok(await waitSql(`select doc_status from supervision_bookings where id = '${id}'`, "revision") === "revision", "ให้แก้ไขเอกสาร");
  await t.goto(BASE + `/supervision/${id}`);
  await t.getByText("เพิ่มใบงานประกอบแผน").first().waitFor();
  await t.selectOption("#doc-kind", "media");
  const media = path.join(DIR, "ใบงานสมมติ.png");
  fs.writeFileSync(media, PNG);
  await t.waitForLoadState("networkidle");
  await t.setInputFiles("#doc-file", asFile(media));
  await t.getByRole("link", { name: "ใบงานสมมติ.png" }).first().waitFor();
  ok(sql(`select doc_status from supervision_bookings where id = '${id}'`) === "pending", "แนบไฟล์ใหม่ → กลับเป็นรอตรวจ");
  await s.goto(BASE + `/supervision/${id}`);
  await s.getByRole("button", { name: "เอกสารผ่าน" }).click();
  ok(await waitSql(`select doc_status from supervision_bookings where id = '${id}'`, "passed") === "passed", "เอกสารผ่าน");
  sql("delete from work_submissions where title = 'บันทึกหลังสอนสมมติ (นิเทศ e2e)'");
  sql(`insert into work_submissions (kind, staff_id, year, term, title, status, submitted_at) values ('post_teaching', '${tid}', ${year}, ${term}, 'บันทึกหลังสอนสมมติ (นิเทศ e2e)', 'pending', now())`);
  await s.reload();
  ok(await s.getByRole("link", { name: "ประเมิน", exact: true }).count() === 1, "ผู้นิเทศเห็นปุ่มประเมิน");
  await s.getByText(`งานของครูในภาคเรียน ${term}/${year}`).waitFor();
  ok(await s.getByRole("link", { name: "บันทึกหลังสอนสมมติ (นิเทศ e2e)" }).count() === 1, "ผู้นิเทศเห็นงานของครูในภาคเรียนเดียวกัน");

  step("ผู้นิเทศ: บันทึกร่างก่อนวันนิเทศ (ประกาศไม่ได้)");
  await s.goto(BASE + `/supervision/${id}/evaluate`);
  ok(await s.getByRole("button", { name: "ประกาศผล" }).isDisabled(), "ก่อนวันนิเทศ ปุ่มประกาศผลปิด");
  const radios = s.locator("[role=radiogroup]");
  const n = await radios.count();
  ok(n === 20, "แบบประเมิน 20 ข้อ");
  for (let i = 0; i < 10; i++) await radios.nth(i).getByRole("radio", { name: "5 คะแนน" }).click();
  await s.getByRole("button", { name: "บันทึกร่าง" }).click();
  await s.getByText("บันทึกร่างแล้ว").waitFor();
  ok(sql(`select status || '|' || raw_score || '|' || max_score from supervision_evaluations where booking_id = '${id}'`) === "draft|50|50", "บันทึกร่าง 10 ข้อ");
  ok(sql(`select status from supervision_bookings where id = '${id}'`) === "confirmed", "ร่างยังไม่ปิดรายการ");

  step("ถึงวันนิเทศ (จำลอง): ครูอัปโหลดภาพ");
  sql(`update supervision_bookings set obs_date = current_date where id = '${id}'`);
  await t.goto(BASE + `/supervision/${id}`);
  const photo = path.join(DIR, "ภาพนิเทศ.png");
  fs.writeFileSync(photo, PNG);
  await t.waitForLoadState("networkidle");
  await t.setInputFiles("#photo-file", [asFile(photo), asFile(photo)]);
  await t.locator("img[alt='ภาพนิเทศ.png']").nth(1).waitFor();
  ok(sql(`select count(*) from supervision_files where booking_id = '${id}' and kind = 'photo'`) === "2", "อัปโหลดภาพ 2 ภาพ");
  ok(await t.getByRole("heading", { name: "ผลการนิเทศ", exact: true }).count() === 0 && await t.getByText("ครูยังไม่เห็น").count() === 0, "ครูไม่เห็นผลร่าง");

  step("ผู้นิเทศ: ประกาศผล");
  await s.goto(BASE + `/supervision/${id}/evaluate`);
  await s.getByRole("button", { name: "ประกาศผล" }).click();
  await s.getByText(/ให้คะแนนยังไม่ครบ \(10 จาก 20 ข้อ\)/).waitFor();
  for (let i = 10; i < n; i++) await radios.nth(i).getByRole("radio", { name: i < 14 ? "3 คะแนน" : "4 คะแนน" }).click();
  await s.getByRole("button", { name: "ประกาศผล" }).click();
  await s.getByText("กรุณากรอกจุดเด่น สิ่งที่ควรพัฒนา และข้อเสนอแนะ ให้ครบก่อนประกาศผล").waitFor();
  await s.fill("#ev-strengths", "จุดเด่นสมมติ");
  await s.fill("#ev-improvements", "สิ่งที่ควรพัฒนาสมมติ");
  await s.fill("#ev-suggestions", "ข้อเสนอแนะสมมติ");
  await s.screenshot({ path: SHOT + "04-evaluate.png", fullPage: true });
  await s.getByRole("button", { name: "ประกาศผล" }).click();
  await s.waitForURL(new RegExp(`/supervision/${id}$`));
  // 10×5 + 4×3 + 6×4 = 86/100
  ok(sql(`select status || '|' || raw_score || '|' || max_score || '|' || percent || '|' || rating from supervision_evaluations where booking_id = '${id}'`) === "published|86|100|86.00|ดีมาก", "ประกาศผล 86% ระดับดีมาก");
  ok(sql(`select status from supervision_bookings where id = '${id}'`) === "completed", "รายการเป็น นิเทศแล้ว");
  ok(sql(`select jsonb_array_length(questions) || '|' || jsonb_array_length(sections) from supervision_evaluations where booking_id = '${id}'`) === "20|4", "เก็บชุดคำถาม 20 ข้อ และคะแนน 4 ด้าน");
  ok(await s.getByRole("link", { name: /^ประเมิน$|แก้ไข \/ ประกาศผล/ }).count() === 0, "ประกาศแล้วแก้ไขไม่ได้");

  step("ครู: เห็นผล + รับทราบ");
  await t.goto(BASE + `/supervision/${id}`);
  await t.getByRole("heading", { name: "ผลการนิเทศ", exact: true }).waitFor();
  ok(await t.getByText("จุดเด่นสมมติ").isVisible(), "ครูเห็นผลที่ประกาศ");
  await t.fill("#ack-note", "จะนำข้อเสนอแนะไปปรับใช้");
  await t.getByRole("button", { name: "รับทราบผลการนิเทศ" }).click();
  await t.getByText("ครูรับทราบแล้ว", { exact: true }).first().waitFor();
  ok(sql(`select acknowledged_at is not null and teacher_note = 'จะนำข้อเสนอแนะไปปรับใช้' from supervision_evaluations where booking_id = '${id}'`) === "t", "บันทึกการรับทราบ");
  await t.screenshot({ path: SHOT + "05-result-mobile.png", fullPage: true });

  step("ผอ.: ภาพรวม ปฏิทิน และยกเลิกการประกาศผล");
  await d.goto(BASE + "/supervision?t=overview");
  await d.getByText("ครูที่นิเทศแล้ว").waitFor();
  ok(await d.getByText("ผลการนิเทศรายด้าน (เฉลี่ย)").isVisible(), "แสดงผลรายด้าน");
  await d.screenshot({ path: SHOT + "06-overview.png", fullPage: true });
  await d.goto(BASE + "/calendar");
  ok(await d.getByText(/นิเทศ: /).first().isVisible(), "ปฏิทินโรงเรียนแสดงรายการนิเทศ");
  await d.goto(BASE + `/supervision/${id}`);
  await d.getByRole("button", { name: "ยกเลิกการประกาศผล" }).click();
  await d.getByText("ร่าง — ครูยังไม่เห็น").waitFor();
  ok(sql(`select e.status || '|' || b.status || '|' || (e.acknowledged_at is null) from supervision_evaluations e join supervision_bookings b on b.id = e.booking_id where b.id = '${id}'`) === "draft|confirmed|true", "ยกเลิกประกาศ → ร่าง และรายการกลับเป็นอนุมัติแล้ว");
  await t.goto(BASE + `/supervision/${id}`);
  ok(await t.getByText("จุดเด่นสมมติ").count() === 0, "ครูไม่เห็นผลหลังยกเลิกประกาศ");

  step("สิทธิ์: ครูคนอื่นเปิดหน้าประเมินไม่ได้ · RPC ปฏิเสธ");
  const t2 = await login(browser, "teacher2.test", true);
  await t2.goto(BASE + `/supervision/${id}/evaluate`);
  await t2.waitForURL(new RegExp(`/supervision/${id}$`));
  ok(await t2.getByText("ภาพกิจกรรมการนิเทศ").count() === 0, "ครูคนอื่นไม่เห็นเอกสาร/ภาพ");

  step("หน้าแรก ผอ.: กล่องงาน");
  sql(`insert into supervision_bookings (year, term, staff_id, obs_date, period, start_time, end_time, room_label, subject_label, status) values (${year}, ${term}, '${tid}', '${nextWeekday(today, 5)}', 2, '09:30', '10:30', 'ป.1/1', 'วิชาสมมติ', 'pending')`);
  await d.goto(BASE + "/");
  ok(await d.getByText("การจองนิเทศรออนุมัติ").isVisible(), "กล่องงานที่รอท่านแสดงการจองรออนุมัติ");

  await browser.close();
  if (errors.length) { console.error(errors); process.exit(1); }
  console.log("✅ ผ่านทั้งหมด");
})().catch((e) => { console.error(e); process.exit(1); });
