// ทดสอบนำเข้า ปพ.5 ส่วนเพิ่ม (คะแนนรายหน่วย เวลาเรียน น้ำหนัก ครูประจำวิชา) — ข้อมูลสมมติ รันหลัง tests/e2e/flow.cjs (ถึงขั้นนำเข้า DMC)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const XLSX = require("xlsx");
const SHOT = (process.env.SHOT_DIR || "/tmp/tsr-shots") + "/pp5-full-";
const BASE = (process.env.E2E_ORIGIN || "http://localhost:3000") + "/sis";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const step = (s) => console.log("▶", s);
const assert = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const { fakePp5Sheets, excelSerial } = await import("../fake-pp5.mjs");
  const dir = SHOT.replace(/pp5-full-$/, "");
  sql("truncate grade_results, student_assessments, grade_imports, grade_units, pp5_attendance_terms restart identity; delete from attendance_daily where note = 'จาก ปพ.5'");
  const [roomId, year] = sql("select id || '|' || year from classrooms where grade = 'ป.3' and room = 1 order by year desc limit 1").split("|");
  sql(`insert into terms (year, term, start_date, end_date) values (${year}, 1, '2026-05-16', '2026-10-10') on conflict do nothing`);
  const studs = sql(`select s.citizen_id || '|' || s.first_name || ' ' || s.last_name from enrollments e join students s on s.id = e.student_id where e.classroom_id = ${roomId} order by e.number`).split("\n").map((l) => l.split("|"));
  const teacher = sql("select coalesce(prefix,'') || first_name || ' ' || last_name from staff where user_id is not null and 'admin' = any(roles) limit 1");
  const sheets = fakePp5Sheets({ grade: "ประถมศึกษาปีที่ 3/1", year: Number(year), term: 1,
    subjects: [{ code: "ท13101", name: "ภาษาไทย", hours: 200, area: "ภาษาไทย" }],
    students: studs.map(([citizen_id, name]) => ({ citizen_id, name, grades: [{ t1: [30, 10, 4] }] })) });
  sheets["รายวิชา"][5][5] = teacher;
  const sub = sheets["วิชาที่ 1"];
  sub[2][12] = 35; sub[2][14] = 15;
  sub[4][2] = "หน่วยที่ 1"; sub[4][3] = "หน่วยที่ 2"; sub[5][2] = 10; sub[5][3] = 25;
  studs.forEach((_, i) => { sub[6 + i][2] = i === 0 ? 3 : 9; sub[6 + i][3] = 20; });
  // เวลาเรียน มิ.ย. 2569: 22–26 (จ.–ศ.) คนแรกขาด 2 วัน
  const att = [Array(40).fill(null), Array(40).fill(null), Array(40).fill(null)];
  att[1][12] = "มิถุนายน"; att[1][24] = Number(year);
  att[2][1] = "วันที่"; for (let d = 1; d <= 31; d++) att[2][1 + d] = d;
  studs.forEach((_, i) => { const r = Array(40).fill(null); r[1] = i + 1; for (let d = 22; d <= 26; d++) r[1 + d] = i === 0 && d < 24 ? "ข" : "1"; att.push(r); });
  sheets["เวลาเรียน"] = att;
  sheets["น้ำหนัก-ส่วนสูง"] = [[], [], [], [], [], [null, "เลขที่/วันที่", excelSerial("2026-05-16", true), excelSerial("2026-05-16", true)],
    ...studs.map((_, i) => [null, i + 1, 25 + (i % 5), 128 + (i % 7)])];
  const wb = XLSX.utils.book_new();
  for (const [n, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), n);
  XLSX.writeFile(wb, `${dir}/pp5-full.xlsx`);

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const errors = [];
  const a = await (await browser.newContext({ viewport: { width: 1180, height: 900 } })).newPage();
  a.on("pageerror", (e) => errors.push(e.message));
  await a.goto(BASE + "/login"); await a.fill("#username", "admin.test"); await a.fill("#password", "pass1234"); await a.click("button[type=submit]");
  await a.waitForURL((u) => !u.pathname.endsWith("/login"));

  step("ตรวจก่อนนำเข้า: ตารางรายชีตแสดงคะแนนรายหน่วย เวลาเรียน น้ำหนัก ครูประจำวิชา");
  await a.goto(BASE + "/grades/import");
  await a.locator("input[type=file]").setInputFiles(`${dir}/pp5-full.xlsx`);
  await a.getByText("ตรวจรายชีต: นำเข้าอะไรบ้าง").waitFor({ timeout: 30000 });
  const text = await a.locator("main").innerText();
  assert(text.includes(`${studs.length * 2} คะแนน`), "จำนวนคะแนนรายหน่วยไม่ถูกต้อง");
  assert(text.includes(`เติม ${studs.length * 5} วันที่ระบบยังไม่มี`), "จำนวนวันเวลาเรียนไม่ถูกต้อง");
  assert(text.includes(`เพิ่ม ${studs.length}`), "น้ำหนัก-ส่วนสูงไม่ถูกต้อง");
  await a.getByText(/ครูประจำวิชาในไฟล์/).click();
  await a.screenshot({ path: SHOT + "01-check.png", fullPage: true });
  assert(sql("select count(*) from grade_results") === "0", "ตรวจก่อนนำเข้าต้องยังไม่บันทึก");

  step("ยืนยันนำเข้า แล้วบันทึกครูประจำวิชา (จับคู่ชื่ออัตโนมัติ)");
  assert(await a.getByRole("button", { name: /บันทึกครูประจำวิชา ภาคเรียนที่ 1/ }).isDisabled(), "ต้องบันทึกครูได้หลังนำเข้าเท่านั้น");
  await a.getByRole("button", { name: /ยืนยันนำเข้า 1 ห้อง/ }).click();
  await a.getByText("นำเข้าแล้ว").waitFor({ timeout: 30000 });
  await a.getByRole("button", { name: /บันทึกครูประจำวิชา ภาคเรียนที่ 1/ }).click();
  await a.getByText(/บันทึกครูประจำวิชาแล้ว 1 วิชา/).waitFor();
  const units = sql("select count(*) filter (where unit_scores is not null) || '/' || (select count(*) from grade_units) from grade_results");
  const att2 = sql(`select school_days || '/' || present || '/' || absent from pp5_attendance_terms p join students s on s.id = p.student_id where s.citizen_id = '${studs[0][0]}'`);
  const meas = sql("select count(*) from measurements m join measurement_rounds r on r.id = m.round_id where r.name = 'พ.ค. 2569'");
  const ta = sql(`select count(*) from teaching_assignments where classroom_id = ${roomId}`);
  console.log(`   คะแนนรายหน่วย ${units} · เวลาเรียนคนแรก ${att2} · น้ำหนัก ${meas} · ครูประจำวิชา ${ta}`);
  assert(units === `${studs.length}/1` && att2 === "5/3/2" && meas === String(studs.length) && ta === "1", "ข้อมูลที่นำเข้าไม่ครบ");

  step("แสดงผล: จุดอ่อนรายหน่วย และคะแนนรายหน่วยในประวัตินักเรียน");
  await a.goto(`${BASE}/grades?c=${roomId}&tab=stats&t=1`);
  await a.getByText(/คะแนนระหว่างเรียนรายหน่วย/).waitFor();
  await a.screenshot({ path: SHOT + "02-units.png", fullPage: true });
  const sid = sql(`select id from students where citizen_id = '${studs[0][0]}'`);
  await a.goto(`${BASE}/students/${sid}?tab=grades`);
  await a.getByText(/เวลาเรียนตาม ปพ.5: มา 3\/5 วัน/).waitFor();
  await a.getByText(/ต่ำกว่าเกณฑ์ 80%/).waitFor();
  await a.screenshot({ path: SHOT + "03-student.png", fullPage: true });

  await browser.close();
  if (errors.length) { console.error("❌ JS errors:", errors); process.exit(1); }
  console.log("✅ นำเข้า ปพ.5 ส่วนเพิ่มผ่านทุกขั้นตอน");
})().catch((e) => { console.error("❌", e.message); process.exit(1); });
