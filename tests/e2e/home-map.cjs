// E2E: แผนที่ปักหมุดบ้านนักเรียน (ข้อมูลสมมติ) — รันหลัง flow.cjs (ผู้ใช้ krusomjai ครูที่ปรึกษา ป.3/1) และ work.cjs (teacher.test)
// ตั้งตำแหน่งโรงเรียน → แผนที่โหลด (ถนน/ดาวเทียม) → ปักหมุดด้วยการแตะแผนที่ → ปักหมุดด้วย GPS จำลอง (±เมตร)
// → ย้ายหมุดด้วยการพิมพ์พิกัด (ยืนยันทับ) → ลิงก์นำทาง → บันทึกเยี่ยมบ้านแล้วหมุดเปลี่ยนสี → ครูที่ไม่มีสิทธิ์เปิดไม่ได้
// ภาพแผนที่ (tile) ตอบจากในเครื่อง ไม่เรียก OpenStreetMap/Esri จริง
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const BASE = (process.env.E2E_ORIGIN || "http://localhost:3000") + "/sis";
const DIR = process.env.SHOT_DIR || "/tmp/tsr-shots";
const SHOT = DIR + "/home-map-";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };
const step = (s) => console.log("▶", s);
async function waitSql(q, want, ms = 15000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) { v = sql(q); if (v === want) return v; await new Promise((r) => setTimeout(r, 300)); }
  return v;
}
// tile สมมติ: PNG 1×1 สีต่างกันตามชั้น
const PNG = {
  street: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN48eYDAAWEAsUXo06sAAAAAElFTkSuQmCC", "base64"),
  sat: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOwibIBAAGoANOJjPZ2AAAAAElFTkSuQmCC", "base64"),
};
const tiles = { street: 0, sat: 0 };
const errors = [];

async function open(browser, user, opts = {}) {
  const ctx = await browser.newContext({
    serviceWorkers: "block", deviceScaleFactor: 2, permissions: ["geolocation"],
    geolocation: { latitude: 15.70120, longitude: 100.13450, accuracy: 8 },
    ...(opts.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } }),
  });
  await ctx.route(/tile\.openstreetmap\.org/, (r) => { tiles.street++; r.fulfill({ contentType: "image/png", body: PNG.street }); });
  await ctx.route(/arcgisonline\.com/, (r) => { tiles.sat++; r.fulfill({ contentType: "image/png", body: PNG.sat }); });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${user}: ${e.message} ${(e.stack || "").split("\n").slice(1, 9).join(" ")} @ ${page.url()}`));
  page.on("dialog", (d) => d.accept());
  await page.goto(BASE + "/login");
  await page.fill("#username", user);
  await page.fill("#password", "pass1234");
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/sis/login"), { timeout: 15000 });
  return page;
}
async function noHScroll(page, label) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(w <= 1, `${label}: ไม่มีแถบเลื่อนแนวนอน (${w}px)`);
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const room = sql("select c.id from homeroom_assignments h join staff s on s.id = h.staff_id join classrooms c on c.id = h.classroom_id where s.email = 'krusomjai@users.tsr-sis.local' and h.kind = 'homeroom' limit 1");
  ok(!!room, "krusomjai เป็นครูที่ปรึกษา");
  const ids = sql(`select e.student_id from enrollments e join students s on s.id = e.student_id where e.classroom_id = ${room} and s.status = 'studying' order by e.number limit 3`).split("\n");
  ok(ids.length === 3, "มีนักเรียนในห้องอย่างน้อย 3 คน");
  sql(`delete from student_home_history; delete from student_homes; delete from home_visits where classroom_id = ${room};
    update school_settings set school_lat = null, school_lng = null, school_loc_accuracy_m = null, school_loc_source = null, school_loc_updated_at = null`);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

  step("ผู้ดูแลระบบตั้งตำแหน่งโรงเรียน (พิมพ์พิกัด)");
  const a = await open(browser, "admin.test");
  await a.goto(BASE + "/settings?s=school");
  await a.getByText("ยังไม่ได้ตั้งตำแหน่งโรงเรียน").waitFor();
  await a.getByRole("button", { name: "ตั้งตำแหน่งโรงเรียน" }).click();
  await a.getByRole("tab", { name: /พิมพ์พิกัด/ }).click();
  await a.fill("#pick-typed", "100.1267, 15.6935");
  await a.getByRole("button", { name: "แสดงบนแผนที่" }).click();
  await a.getByText(/สลับกัน/).waitFor();
  ok(true, "พิกัดสลับช่องถูกเตือน");
  await a.fill("#pick-typed", "https://www.google.com/maps/@15.6935,100.1267,17z");
  await a.getByRole("button", { name: "แสดงบนแผนที่" }).click();
  await a.getByText("ตำแหน่งใหม่").waitFor();
  await a.screenshot({ path: SHOT + "01-school-picker.png" });
  await a.getByRole("button", { name: "ยืนยันบันทึก" }).click();
  ok(await waitSql("select school_lat || ',' || school_lng || ',' || school_loc_source from school_settings", "15.693500,100.126700,manual") === "15.693500,100.126700,manual", "บันทึกตำแหน่งโรงเรียนแล้ว");
  await a.getByText("บันทึกตำแหน่งโรงเรียนแล้ว").waitFor();

  step("ครูที่ปรึกษาเปิดแท็บแผนที่บ้าน (มือถือ)");
  const t = await open(browser, "krusomjai", { mobile: true });
  await t.goto(`${BASE}/care?tab=map&c=${room}`);
  await t.getByText(/ยังไม่ปักหมุด \d+ คน/).waitFor();
  await t.locator(".leaflet-tile-loaded").first().waitFor();
  ok(tiles.street > 0, `โหลดแผนที่ถนน (${tiles.street} tile)`);
  ok(await t.locator('.leaflet-marker-icon[title="โรงเรียน"]').count() === 1, "มีหมุดโรงเรียน");
  ok(await t.getByText(/ผู้ร่วมพัฒนา OpenStreetMap/).count() > 0, "แสดงเครดิต OpenStreetMap");
  await t.getByRole("button", { name: /สลับเป็นภาพดาวเทียม/ }).click();
  await t.waitForTimeout(800);
  ok(tiles.sat > 0, `สลับเป็นภาพดาวเทียม (${tiles.sat} tile)`);
  ok(await t.getByText(/Esri/).count() > 0, "แสดงเครดิต Esri");
  await t.getByRole("button", { name: /สลับเป็นแผนที่ถนน/ }).click();
  await t.screenshot({ path: SHOT + "02-map-empty-mobile.png", fullPage: true });
  await noHScroll(t, "แผนที่บ้าน มือถือ");

  const unpinnedCount = async () => Number((await t.getByText(/ยังไม่ปักหมุด \d+ คน/).textContent()).match(/\d+/)[0]);
  const n0 = await unpinnedCount();
  step("ปักหมุดคนที่ 1 ด้วยการแตะแผนที่");
  await t.getByRole("button", { name: /ปักหมุด$/ }).first().click();
  await t.getByRole("tab", { name: /แตะแผนที่/ }).click();
  const pickMap = t.locator('[aria-label="แผนที่สำหรับเลือกตำแหน่ง"]');
  await pickMap.locator(".leaflet-tile-loaded").first().waitFor();
  const box = await pickMap.boundingBox();
  await t.mouse.click(box.x + box.width / 2 + 60, box.y + box.height / 2 - 40);
  await t.getByText("ตำแหน่งใหม่").waitFor();
  await t.getByRole("button", { name: "ยืนยันบันทึก" }).click();
  ok(await waitSql(`select source from student_homes where student_id = '${ids[0]}'`, "map") === "map", "บันทึกหมุดคนที่ 1 (เลือกบนแผนที่)");
  await t.getByText(`ยังไม่ปักหมุด ${n0 - 1} คน`).waitFor();

  step("ปักหมุดคนที่ 2 ด้วย GPS จำลอง");
  await t.getByRole("button", { name: /ปักหมุด$/ }).first().click();
  await t.getByRole("button", { name: "บันทึกพิกัดบ้าน ณ จุดที่ยืน" }).click();
  await t.getByText("ความแม่นยำ ±8 ม.").waitFor();
  ok(true, "แสดงความแม่นยำ ±เมตร");
  await t.screenshot({ path: SHOT + "03-gps-dialog-mobile.png" });
  await t.getByRole("button", { name: "ยืนยันบันทึก" }).click();
  ok(await waitSql(`select source || ',' || accuracy_m from student_homes where student_id = '${ids[1]}'`, "gps,8.0") === "gps,8.0", "บันทึกหมุดคนที่ 2 (GPS ±8 ม.)");

  step("ย้ายหมุดคนที่ 2 ด้วยการพิมพ์พิกัด (ยืนยันทับ)");
  await t.reload();
  const name2 = sql(`select first_name from students where id = '${ids[1]}'`);
  await t.getByRole("button", { name: "ดูทุกหมุด" }).click();
  await t.waitForTimeout(500);
  await t.locator(`.leaflet-marker-icon[title*="${name2}"]`).first().click({ force: true });
  const card = t.getByRole("dialog", { name: /ข้อมูลหมุดบ้าน/ });
  await card.waitFor();
  const href = await card.getByRole("link", { name: /นำทาง/ }).getAttribute("href");
  ok(href === "https://www.google.com/maps/dir/?api=1&destination=15.7012,100.1345", `ลิงก์นำทางส่งเฉพาะพิกัด (${href})`);
  ok(!href.includes(encodeURIComponent(name2)) && !href.includes(name2), "ลิงก์นำทางไม่มีชื่อนักเรียน");
  await t.screenshot({ path: SHOT + "04-pin-card-mobile.png" });
  await card.getByRole("button", { name: /ย้ายหมุด/ }).click();
  await t.getByRole("tab", { name: /พิมพ์พิกัด/ }).click();
  await t.fill("#pick-typed", "15.7030, 100.1345");
  await t.getByRole("button", { name: "แสดงบนแผนที่" }).click();
  await t.getByText(/ห่างจากตำแหน่งเดิม/).waitFor();
  ok(await t.getByText("~200 ม.").count() > 0, "แสดงระยะห่างจากตำแหน่งเดิม ~200 ม.");
  await t.getByRole("button", { name: "บันทึกทับตำแหน่งเดิม" }).click();
  ok(await waitSql(`select source || ',' || latitude from student_homes where student_id = '${ids[1]}'`, "manual,15.703000") === "manual,15.703000", "ย้ายหมุดแล้ว");
  ok(sql(`select string_agg(action, ',' order by id) from student_home_history where student_id = '${ids[1]}'`) === "set,move", "ประวัติ set,move");
  ok(sql("select count(*) from audit_log where table_name = 'student_homes' and note ~ '[0-9]{2}\\.[0-9]'") === "0", "audit ไม่มีพิกัด");

  step("บันทึกเยี่ยมบ้านคนที่ 3 (ยังไม่มีหมุด) → ใช้ตำแหน่งที่เยี่ยมเป็นตำแหน่งบ้าน");
  await t.goto(`${BASE}/care/visit/${ids[2]}`);
  await t.getByRole("button", { name: "ระบุตำแหน่งปัจจุบัน" }).click();
  await t.getByText(/ความแม่นยำ ±8 ม\./).waitFor();
  const cb = t.getByRole("checkbox", { name: /ใช้ตำแหน่งนี้เป็นตำแหน่งบ้าน/ });
  ok(await cb.isChecked(), "ติ๊กใช้เป็นตำแหน่งบ้านไว้ให้");
  await t.getByRole("button", { name: "บันทึกการเยี่ยมบ้าน", exact: true }).click();
  ok(await waitSql(`select source from student_homes where student_id = '${ids[2]}'`, "visit") === "visit", "ปักหมุดจากการเยี่ยมบ้าน");
  ok(sql(`select accuracy_m from home_visits where student_id = '${ids[2]}'`) === "8.0", "เก็บความแม่นยำในการเยี่ยมบ้าน");
  await t.goto(`${BASE}/care?tab=map&c=${room}`);
  await t.locator(".leaflet-tile-loaded").first().waitFor();
  await t.getByRole("button", { name: "ดูทุกหมุด" }).click();
  await t.waitForTimeout(600);
  const name3 = sql(`select first_name from students where id = '${ids[2]}'`);
  const search = t.getByPlaceholder("ค้นหาชื่อ / เลขประจำตัว");
  await search.fill(name3);
  await t.getByRole("button", { name: "ดูทุกหมุด" }).click();
  await t.waitForTimeout(600);
  ok(await t.locator(`.leaflet-marker-icon[title*="${name3}"][title$="เยี่ยมแล้ว"]`).count() === 1, "หมุดคนที่ 3 เป็นสถานะเยี่ยมแล้ว (สีเขียว)");
  await search.fill(name2);
  await t.getByRole("button", { name: "ดูทุกหมุด" }).click();
  await t.waitForTimeout(600);
  ok(await t.locator(`.leaflet-marker-icon[title*="${name2}"][title$="รอเยี่ยม"]`).count() === 1, "หมุดคนที่ 2 ยังรอเยี่ยม (สีเหลือง)");
  await search.fill("");
  await t.getByRole("button", { name: "ดูทุกหมุด" }).click();
  await t.waitForTimeout(600);
  await t.getByRole("button", { name: "แสดงชื่อ" }).click();
  await t.screenshot({ path: SHOT + "05-map-pins-mobile.png", fullPage: true });

  step("ผู้ดูแลระบบ: ภาพรวมมีคอลัมน์ปักหมุด + แผนที่จอใหญ่ + หน้าข้อมูลนักเรียน");
  await a.goto(BASE + "/care");
  await a.getByRole("columnheader", { name: "ปักหมุดบ้านแล้ว" }).waitFor();
  await a.goto(`${BASE}/care?tab=map&c=${room}`);
  await a.locator(".leaflet-tile-loaded").first().waitFor();
  await a.getByRole("button", { name: "ดูทุกหมุด" }).click();
  await a.getByRole("button", { name: "แสดงชื่อ" }).click();
  await a.waitForTimeout(600);
  await a.screenshot({ path: SHOT + "06-map-desktop.png" });
  await a.goto(`${BASE}/students/${ids[1]}?tab=care`);
  await a.getByText("ตำแหน่งบ้าน", { exact: true }).waitFor();
  await a.getByText("พิมพ์พิกัด").first().waitFor();
  await a.screenshot({ path: SHOT + "07-student-card.png" });

  step("ครูที่ไม่ใช่ครูที่ปรึกษาเปิดแผนที่ไม่ได้");
  const x = await open(browser, "teacher.test");
  await x.goto(`${BASE}/care?tab=map&c=${room}`);
  await x.getByText("หน้านี้สำหรับครูที่ปรึกษา งานแนะแนว ผู้บริหาร และผู้ดูแลระบบ").waitFor();
  ok(await x.locator(".leaflet-container").count() === 0, "ไม่เห็นแผนที่");

  ok(errors.length === 0, `ไม่มี error ฝั่งเบราว์เซอร์ ${errors.join(" | ")}`);
  await browser.close();
  console.log("ผ่านทั้งหมด · ภาพหน้าจอ:", DIR);
})().catch((e) => { console.error(e); process.exit(1); });
