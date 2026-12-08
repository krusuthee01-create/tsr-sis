// E2E: ตารางงาน — หัวหน้ากลุ่มงานลงนัด · เช็กชื่อ QR (+ รัศมีโรงเรียน) · ทำเครื่องหมายแทน · บันทึกเป็นผลงาน · รายงาน · ICS · งานตั้งเวลา — ข้อมูลสมมติ
// รันหลัง scripts/local-stack/start.sh · ตั้ง CRON_SECRET ให้ next ด้วยค่าเดียวกันเพื่อทดสอบงานตั้งเวลา (ไม่ตั้ง = ข้าม)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const SHOT = (process.env.SHOT_DIR || "/tmp/tsr-shots") + "/schedule-";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };

const USERS = [
  { u: "head.test", name: "หัวหน้า วิชาการ", prefix: "นาง", role: "head" },
  { u: "teacher.test", name: "ครูดี ตั้งใจ", prefix: "นาง", role: "teacher" },
  { u: "teacher2.test", name: "ครูสอง ทดสอบ", prefix: "นาย", role: "teacher" },
];
const SCHOOL = { latitude: 15.6935, longitude: 100.1267 };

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

const errors = [];
async function login(browser, user, opts = {}) {
  const ctx = await browser.newContext({
    viewport: opts.mobile ? { width: 390, height: 844 } : { width: 1200, height: 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile,
    serviceWorkers: "block", ...(opts.geo ? { permissions: ["geolocation"], geolocation: { ...opts.geo, accuracy: 10 } } : {}),
  });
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
const qrCode = (id) => sql(`select public.event_qr_code(secret, public.event_qr_window()) from event_checkin_keys where event_id = '${id}'`);

(async () => {
  fs.mkdirSync(SHOT.replace(/schedule-$/, ""), { recursive: true });
  await setupUsers();
  sql("delete from work_logs; delete from calendar_events; delete from staff_ics_tokens; delete from scheduler_runs");
  sql(`update school_settings set school_lat = ${SCHOOL.latitude}, school_lng = ${SCHOOL.longitude}`);
  const today = sql("select public.today_th()");
  const browser = await chromium.launch();

  console.log("● หัวหน้ากลุ่มงานลงนัดประชุม เปิดเช็กชื่อ ระบุผู้เข้าร่วม 2 คน");
  const h = await login(browser, "head.test");
  await h.goto(BASE + "/calendar");
  await h.getByRole("button", { name: /ลงนัด/ }).click();
  await h.fill("#e-title", "ประชุมกลุ่มสาระคณิตศาสตร์");
  await h.selectOption("#e-kind", "meeting");
  await h.fill("#e-from", today);
  await h.fill("#e-st", "08:30");
  await h.fill("#e-et", "10:00");
  await h.fill("#e-place", "ห้องประชุม 1");
  await h.selectOption("#e-remind", "30");
  for (const n of ["ครูดี", "ครูสอง"]) {
    await h.fill("[aria-label=ค้นหาครู]", n);
    await h.getByRole("button", { name: new RegExp(n) }).first().click();
  }
  await h.check("#e-checkin");
  await h.screenshot({ path: SHOT + "01-form.png" });
  await h.getByRole("button", { name: "บันทึก", exact: true }).click();
  await h.waitForURL(/\/calendar\/[0-9a-f-]{36}$/);
  const id = h.url().split("/").pop();
  ok(sql(`select kind || ',' || checkin || ',' || remind_minutes || ',' || cardinality(staff_ids) from calendar_events where id = '${id}'`) === "meeting,true,30,2", "บันทึกนัดหมาย + เช็กชื่อ + เตือน 30 นาที");
  ok(sql(`select (owner_id = created_by)::text from calendar_events where id = '${id}'`) === "true", "ผู้รับผิดชอบเริ่มต้น = ผู้ลงนัด");
  await h.getByText("เช็กชื่อผู้เข้าร่วม").waitFor();
  ok(await h.getByText("หัวหน้า วิชาการ").first().isVisible(), "รายชื่อมีผู้รับผิดชอบด้วย");

  console.log("● เปิด QR บนจอ (รหัสหมุนทุก 30 วินาที)");
  await h.getByRole("button", { name: /เปิด QR บนจอ/ }).click();
  await h.getByAltText("QR เช็กชื่อ").waitFor();
  await h.screenshot({ path: SHOT + "02-qr.png" });
  const code = qrCode(id);
  ok(/^[0-9a-f]{12}$/.test(code), "สร้างรหัส QR แล้ว");

  console.log("● ครูสแกน QR → ลงชื่อสำเร็จ · รหัสผิดถูกปฏิเสธ");
  const t = await login(browser, "teacher.test", { mobile: true });
  await t.goto(`${BASE}/calendar/checkin?e=${id}&c=000000000000`);
  await t.getByText(/QR หมดอายุ/).waitFor();
  ok(true, "รหัสผิด/หมดอายุถูกปฏิเสธ");
  await t.goto(`${BASE}/calendar/checkin?e=${id}&c=${qrCode(id)}`);
  await t.getByText("ลงชื่อสำเร็จ").waitFor();
  await t.screenshot({ path: SHOT + "03-checkin-ok.png" });
  ok(sql(`select status || ',' || method from event_checkins where event_id = '${id}'`) === "present,qr", "บันทึกการเช็กชื่อด้วย QR");
  await h.getByText(/ลงชื่อแล้ว 1/).waitFor({ timeout: 15000 });
  ok(true, "จอ QR อัปเดตจำนวนผู้ลงชื่ออัตโนมัติ");
  await h.getByRole("button", { name: "ปิดหน้าจอ QR" }).click();

  console.log("● ผู้จัดทำเครื่องหมาย ลา แทนครูอีกคน · พิมพ์ใบลงชื่อ");
  await h.selectOption("[aria-label='สถานะ นายครูสอง ทดสอบ']", "leave");
  ok(await (async () => { for (let i = 0; i < 20; i++) { if (sql(`select count(*) from event_checkins where status = 'leave'`) === "1") return true; await h.waitForTimeout(250); } return false; })(), "บันทึก ลา แทนได้");
  await h.emulateMedia({ media: "print" });
  await h.screenshot({ path: SHOT + "04-signin-sheet.png", fullPage: true });
  await h.emulateMedia({ media: "screen" });

  console.log("● ครู: หน้าแรกมีตารางงานวันนี้ · บันทึกเป็นผลงาน · ไม่มีปุ่มลงนัด");
  await t.goto(BASE + "/");
  await t.getByText("ตารางงานวันนี้ของฉัน").waitFor();
  ok(await t.getByText("ประชุมกลุ่มสาระคณิตศาสตร์").first().isVisible(), "การ์ดหน้าแรกแสดงนัดหมายวันนี้");
  await t.screenshot({ path: SHOT + "05-home-card.png", fullPage: true });
  await t.getByText("ประชุมกลุ่มสาระคณิตศาสตร์").first().click();
  await t.getByText(/สถานะของท่าน: มา/).waitFor();
  await t.getByRole("button", { name: /บันทึกเป็นผลงาน/ }).click();
  await t.getByText(/บันทึกเป็นผลงานแล้ว/).waitFor();
  ok(sql("select category || ',' || hours from work_logs") === "other,1.5", "เพิ่มบันทึกการปฏิบัติงาน 1.5 ชม.");
  await t.getByRole("button", { name: /บันทึกเป็นผลงาน/ }).click();
  await t.getByText(/อยู่ในบันทึกการปฏิบัติงานแล้ว/).waitFor();
  ok(sql("select count(*) from work_logs") === "1", "กดซ้ำไม่บันทึกซ้ำ");
  await t.goto(BASE + "/calendar");
  ok(!(await t.getByRole("button", { name: /ลงนัด/ }).count()), "ครูไม่มีปุ่มลงนัด");

  console.log("● รายการเฉพาะผู้เกี่ยวข้อง: ครูอื่นไม่เห็น");
  sql(`insert into calendar_events (title, kind, starts_on, ends_on, visibility, staff_ids, created_by)
    select 'อบรมเฉพาะผู้เกี่ยวข้อง', 'training', public.today_th() + 1, public.today_th() + 1, 'related', array[id], id from staff where email like 'head.test@%'`);
  await t.reload();
  ok(!(await t.getByText("อบรมเฉพาะผู้เกี่ยวข้อง").count()), "ครูไม่เห็นรายการเฉพาะผู้เกี่ยวข้อง");
  await h.goto(BASE + "/calendar");
  await h.getByText("อบรมเฉพาะผู้เกี่ยวข้อง").first().waitFor();
  await h.screenshot({ path: SHOT + "06-calendar.png", fullPage: true });

  console.log("● ตรวจรัศมีโรงเรียน: อยู่ไกล = ไม่ผ่าน · อยู่ในโรงเรียน = ผ่าน");
  const geoId = sql(`insert into calendar_events (title, kind, starts_on, ends_on, checkin, checkin_geofence, created_by)
    select 'ประชุมครูทั้งโรงเรียน', 'meeting', public.today_th(), public.today_th(), true, true, id from staff where email like 'head.test@%' returning id`).split("\n")[0];
  await h.goto(`${BASE}/calendar/${geoId}`);
  await h.getByRole("button", { name: /เปิด QR บนจอ/ }).click();
  await h.getByAltText("QR เช็กชื่อ").waitFor();
  const far = await login(browser, "teacher2.test", { mobile: true, geo: { latitude: 15.75, longitude: 100.2 } });
  await far.goto(`${BASE}/calendar/checkin?e=${geoId}&c=${qrCode(geoId)}&g=1`);
  await far.getByText(/อยู่ห่างจากโรงเรียน/).waitFor();
  await far.screenshot({ path: SHOT + "07-checkin-far.png" });
  ok(sql(`select count(*) from event_checkins where event_id = '${geoId}'`) === "0", "อยู่นอกรัศมีเช็กชื่อไม่ได้");
  const near = await login(browser, "teacher.test", { mobile: true, geo: { latitude: SCHOOL.latitude + 0.0005, longitude: SCHOOL.longitude } });
  await near.goto(`${BASE}/calendar/checkin?e=${geoId}&c=${qrCode(geoId)}&g=1`);
  await near.getByText("ลงชื่อสำเร็จ").waitFor();
  ok(Number(sql(`select distance_m from event_checkins where event_id = '${geoId}'`)) < 100, "อยู่ในโรงเรียนเช็กชื่อได้ (เก็บเฉพาะระยะ ไม่เก็บพิกัด)");
  await h.getByRole("button", { name: "ปิดหน้าจอ QR" }).click();

  console.log("● รายงาน A4 + ปฏิทินในมือถือ (ICS)");
  await h.goto(`${BASE}/calendar/report?from=${today}&to=${today}`);
  await h.getByText("รายงานตารางปฏิบัติราชการ").first().waitFor();
  ok(await h.getByText("ประชุมกลุ่มสาระคณิตศาสตร์").isVisible(), "รายงานแสดงรายการ");
  await h.screenshot({ path: SHOT + "08-report.png", fullPage: true });
  await t.goto(BASE + "/calendar");
  await t.getByRole("button", { name: /ปฏิทินในมือถือ/ }).click();
  const icsUrl = await t.locator("[aria-label=ลิงก์ปฏิทิน]").inputValue();
  ok(/\/calendar\/ics\/[0-9a-f]{64}$/.test(icsUrl), "ได้ลิงก์ ICS ส่วนตัว");
  await t.screenshot({ path: SHOT + "09-ics.png" });
  const ics = await (await fetch(icsUrl)).text();
  ok(ics.startsWith("BEGIN:VCALENDAR") && ics.replace(/\r\n /g, "").includes("ประชุมกลุ่มสาระคณิตศาสตร์"), "ลิงก์ ICS เปิดได้โดยไม่ต้องเข้าสู่ระบบ");
  ok(!ics.replace(/\r\n /g, "").includes("อบรมเฉพาะผู้เกี่ยวข้อง"), "ICS ไม่มีรายการที่ครูไม่เห็น");
  ok((await fetch(icsUrl.replace(/.{4}$/, "0000"))).status === 404, "ลิงก์ผิดได้ 404");

  if (process.env.CRON_SECRET) {
    console.log("● งานตั้งเวลา: แจ้งเตือนล่วงหน้า + สรุปเช้า (ครั้งเดียว/วัน)");
    const auth = { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } };
    ok((await fetch(BASE + "/calendar/api/cron/reminders")).status === 401, "ไม่มีรหัส = 401");
    sql(`update calendar_events set start_time = (now() at time zone 'Asia/Bangkok')::time + interval '20 minutes', reminded_at = null where id = '${id}'`);
    const r1 = await (await fetch(BASE + "/calendar/api/cron/reminders", auth)).json();
    ok(r1.events === 1, "เตือนล่วงหน้า 1 รายการ");
    const r2 = await (await fetch(BASE + "/calendar/api/cron/reminders", auth)).json();
    ok(r2.events === 0, "ไม่เตือนซ้ำ");
    const d1 = await (await fetch(BASE + "/calendar/api/cron/digest", auth)).json();
    const d2 = await (await fetch(BASE + "/calendar/api/cron/digest", auth)).json();
    ok(d1.staff >= 1 && d2.skipped, "สรุปเช้าส่งครั้งเดียวต่อวัน");
  } else console.log("● (ข้ามงานตั้งเวลา: ไม่ได้ตั้ง CRON_SECRET)");

  await browser.close();
  if (errors.length) { console.error("page errors:\n" + errors.join("\n")); process.exit(1); }
  console.log("ผ่านทั้งหมด");
})().catch((e) => { console.error(e); process.exit(1); });
