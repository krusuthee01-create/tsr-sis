// E2E: รูปโปรไฟล์ครู — ครูตั้งรูปของตนเอง (มือถือ) · เพื่อนครูเห็นรูปแต่แก้ไม่ได้ · ผู้ดูแลเปลี่ยน/ลบรูปให้ครูได้
// · ไม่เข้าสู่ระบบเปิดรูปไม่ได้ · รูปทดสอบวาดด้วย canvas (ไม่มีรูปคนจริง)
// รันหลัง scripts/local-stack/start.sh + next build && next start -p 3000 ต้องตั้ง SARABAN_DRIVE_FAKE_DIR (Drive จำลอง)
// ผู้ใช้ทดสอบ: teacher.test teacher2.test admin.test
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");
const os = require("os");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const ORIGIN = new URL(BASE).origin;
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };
const SHOTS = process.env.E2E_SHOTS || "";

const errors = [];
async function login(browser, user, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, serviceWorkers: "block", locale: "th-TH" });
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
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name) }); };

// รูปสมมติ: พื้นสีฟ้า วงกลมแทนใบหน้า (ไม่ใช่รูปคนจริง)
async function makeFace(page, file, tint) {
  const b64 = await page.evaluate(async (tint) => {
    const c = document.createElement("canvas"); c.width = 900; c.height = 1200; const g = c.getContext("2d");
    g.fillStyle = tint; g.fillRect(0, 0, 900, 1200); g.fillStyle = "#e9b998"; g.beginPath(); g.arc(450, 480, 220, 0, 7); g.fill();
    g.fillStyle = "#1e3a8a"; g.fillRect(150, 800, 600, 400);
    return c.toDataURL("image/png").split(",")[1];
  }, tint);
  fs.writeFileSync(file, Buffer.from(b64, "base64"));
}
async function uploadVia(page, buttonName, file) {
  await page.getByRole("button", { name: buttonName }).first().click();
  await page.locator("dialog[open] input[type=file]").setInputFiles(file);
  await page.locator("dialog[open] canvas").waitFor();
  await page.locator("dialog[open] input[type=range]").fill("1.5");
  await page.getByRole("button", { name: "บันทึกรูป" }).click();
  await page.getByText("บันทึกรูปโปรไฟล์แล้ว").waitFor({ timeout: 20000 });
}

(async () => {
  const t1 = sql("select id from staff where email like 'teacher.test%'");
  const t2 = sql("select id from staff where email like 'teacher2.test%'");
  sql(`update staff set photo_file_id=null, photo_updated_at=null where id in ('${t1}','${t2}')`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "staff-photo-"));
  const browser = await chromium.launch();

  console.log("1) ครูตั้งรูปของตนเองจากหน้าแรก (มือถือ)");
  const p1 = await login(browser, "teacher.test", { mobile: true });
  await settle(p1);
  ok(await p1.getByText("ให้เพื่อนครูและผู้บริหารจำท่านได้ง่ายขึ้น").count() > 0, "ยังไม่มีรูป: มีการ์ดชวนเพิ่มรูป");
  await makeFace(p1, path.join(tmp, "a.png"), "#c7d7f5");
  await makeFace(p1, path.join(tmp, "b.png"), "#d9f2d0");
  await uploadVia(p1, /^เปลี่ยนรูปโปรไฟล์ของฉัน$/, path.join(tmp, "a.png"));
  const f1 = sql(`select photo_file_id from staff where id='${t1}'`);
  ok(f1.length >= 10, "บันทึกรหัสรูปลงทะเบียนครูแล้ว");
  await p1.reload(); await settle(p1);
  ok(await p1.getByText("ให้เพื่อนครูและผู้บริหารจำท่านได้ง่ายขึ้น").count() === 0, "การ์ดชวนเพิ่มรูปหายไป");
  const r1 = await p1.request.get(`${BASE}/staff-photo/${f1}`);
  ok(r1.status() === 200 && r1.headers()["content-type"] === "image/jpeg", "เปิดรูปได้ เป็น JPEG");
  const body = await r1.body();
  ok(body.length > 1000 && body.length <= 300 * 1024, `ขนาดไฟล์ ${body.length} ไบต์ (ไม่เกิน 300 KB)`);
  ok(/immutable/.test(r1.headers()["cache-control"] || "") && /private/.test(r1.headers()["cache-control"] || ""), "แคชแบบ private immutable");
  await shot(p1, "staff-photo-home.png");

  console.log("2) ครูคนอื่นเห็นรูปแต่แก้ไม่ได้");
  const p2 = await login(browser, "teacher2.test");
  await p2.goto(`${BASE}/staff/${t1}`); await settle(p2);
  ok(await p2.locator(`img[src$="/staff-photo/${f1}"]`).count() > 0, "เห็นรูปของเพื่อนครูในหน้าทะเบียน");
  ok(await p2.locator("main").getByRole("button", { name: /^เปลี่ยนรูปโปรไฟล์ของ / }).count() === 0, "ไม่มีปุ่มเปลี่ยนรูปของคนอื่น");
  const deny = await p2.request.post(`${BASE}/staff-photo/session`, { data: { staff: t1, size: 5000 } });
  ok(deny.status() === 403, "ขอที่อัปโหลดรูปให้คนอื่นถูกปฏิเสธ (403)");
  const bad = await p2.request.get(`${BASE}/staff-photo/notarealphotoid123`);
  ok(bad.status() === 404, "รหัสรูปที่ไม่มีในทะเบียนเปิดไม่ได้ (404)");

  console.log("3) ผู้ดูแลเปลี่ยนรูปให้ครูคนที่สอง แล้วลบรูปของครูคนแรก");
  const pa = await login(browser, "admin.test");
  await pa.goto(`${BASE}/staff/${t2}`); await settle(pa);
  await uploadVia(pa, /^เปลี่ยนรูปโปรไฟล์ของ /, path.join(tmp, "b.png"));
  const f2 = sql(`select photo_file_id from staff where id='${t2}'`);
  ok(f2.length >= 10 && f2 !== f1, "ผู้ดูแลตั้งรูปให้ครูได้");
  await shot(pa, "staff-photo-admin.png");
  await pa.goto(`${BASE}/staff/${t1}`); await settle(pa);
  await pa.getByRole("button", { name: /^เปลี่ยนรูปโปรไฟล์ของ / }).first().click();
  await pa.getByRole("button", { name: "ลบรูป" }).click();
  await pa.getByText("ลบรูปโปรไฟล์แล้ว").waitFor({ timeout: 15000 });
  ok(sql(`select coalesce(photo_file_id,'') from staff where id='${t1}'`) === "", "ลบรูปแล้ว ทะเบียนว่าง");
  ok((await pa.request.get(`${BASE}/staff-photo/${f1}`)).status() === 404, "รูปเดิมเปิดไม่ได้อีก");
  ok(Number(sql(`select count(*) from audit_log where table_name='staff' and record_key='${t1}' and at > now() - interval '5 minutes'`)) >= 2, "มีบันทึกประวัติการแก้ไข");

  console.log("4) รายชื่อครูแสดงรูป");
  await pa.goto(`${BASE}/staff`); await settle(pa);
  ok(await pa.locator(`img[src$="/staff-photo/${f2}"]`).count() > 0, "หน้าทะเบียนครูแสดงรูป");

  console.log("5) ไม่เข้าสู่ระบบ เปิดรูปไม่ได้");
  const anon = await (await browser.newContext()).request.get(`${BASE}/staff-photo/${f2}`, { maxRedirects: 0 });
  ok(anon.status() === 307 || anon.status() === 401, `ไม่เข้าสู่ระบบ ถูกส่งไปหน้าเข้าสู่ระบบ (${anon.status()})`);

  sql(`update staff set photo_file_id=null, photo_updated_at=null where id in ('${t1}','${t2}')`);
  ok(errors.length === 0, "ไม่มีข้อผิดพลาดในหน้าเว็บ" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("ผ่านทั้งหมด " + ORIGIN);
})().catch((e) => { console.error(e); process.exit(1); });
