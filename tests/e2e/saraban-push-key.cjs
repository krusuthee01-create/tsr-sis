// E2E: เครื่องที่สมัครแจ้งเตือนด้วยคีย์ VAPID เก่า (ก่อนย้ายเซิร์ฟเวอร์) เปิดหน้าตั้งค่าแล้วสมัครใหม่ด้วยคีย์ปัจจุบันให้เอง
// pushManager จำลอง (Chromium แบบ headless ไม่มีบริการ push จริง) · รันหลัง tests/e2e/saraban.cjs (ใช้ผู้ใช้ director.test)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };

const MOCK = (oldKeyMatches) => `(() => {
  const OLD = "https://fcm.googleapis.com/fcm/send/old-key-endpoint-1234567890";
  const NEW = "https://fcm.googleapis.com/fcm/send/new-key-endpoint-1234567890";
  window.__push = { unsub: 0, sub: 0 };
  const mk = (endpoint, key) => ({
    endpoint, options: { applicationServerKey: key },
    toJSON: () => ({ endpoint, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } }),
    unsubscribe: async () => { window.__push.unsub++; current = null; return true; },
  });
  let current = null;
  Object.defineProperty(Notification, "permission", { get: () => "granted" });
  Notification.requestPermission = async () => "granted";
  const fake = {
    getSubscription: async () => current,
    subscribe: async (o) => { window.__push.sub++; current = mk(NEW, o.applicationServerKey.buffer); return current; },
  };
  const reg = { pushManager: fake, scope: location.origin + "/sis/" };
  navigator.serviceWorker.getRegistration = async () => reg;
  navigator.serviceWorker.register = async () => reg;
  Object.defineProperty(navigator.serviceWorker, "ready", { get: () => Promise.resolve(reg) });
  window.__setOld = (keyBuf) => { current = mk(OLD, keyBuf); };
  window.__oldKeyMatches = ${oldKeyMatches};
})()`;

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + "/login");
  await page.fill("#username", "director.test");
  await page.fill("#password", "pass1234");
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/sis/login"));
  const staff = sql("select id from staff where email = 'director.test@users.tsr-sis.local'");
  sql(`delete from push_subscriptions where staff_id = '${staff}'`);
  sql(`insert into push_subscriptions (endpoint, staff_id, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/old-key-endpoint-1234567890', '${staff}', 'x', 'y')`);

  console.log("● subscription เดิมสมัครด้วยคีย์เก่า → เปิดหน้าตั้งค่า สมัครใหม่ให้เอง");
  await ctx.addInitScript(`${MOCK(false)}; window.__setOld(new Uint8Array([4, 9, 9, 9]).buffer);`);
  await page.goto(BASE + "/saraban/settings");
  await page.getByText("เปิดการแจ้งเตือนแล้ว").waitFor({ timeout: 15000 });
  const p = await page.evaluate(() => window.__push);
  ok(p.unsub === 1 && p.sub === 1, `ยกเลิกของเดิม 1 ครั้งและสมัครใหม่ 1 ครั้ง (ได้ ${p.unsub}/${p.sub})`);
  await page.waitForTimeout(500);
  ok(sql(`select string_agg(endpoint, ',') from push_subscriptions where staff_id = '${staff}'`).endsWith("new-key-endpoint-1234567890")
    && sql(`select count(*) from push_subscriptions where staff_id = '${staff}'`) === "1", "แถวเดิมถูกลบ เหลือ subscription ใหม่ 1 แถว");

  console.log("● subscription สมัครด้วยคีย์ปัจจุบันอยู่แล้ว → ไม่สมัครซ้ำ");
  const ctx2 = await browser.newContext({ serviceWorkers: "block", storageState: await ctx.storageState() });
  const page2 = await ctx2.newPage();
  page2.on("pageerror", (e) => errors.push(e.message));
  const pub = require("fs").readFileSync(".env.local", "utf8").match(/^NEXT_PUBLIC_VAPID_PUBLIC_KEY=(.+)$/m)[1].trim();
  const bytes = [...Buffer.from(pub.replace(/-/g, "+").replace(/_/g, "/"), "base64")];
  await ctx2.addInitScript(`${MOCK(true)}; window.__setOld(new Uint8Array(${JSON.stringify(bytes)}).buffer);`);
  await page2.goto(BASE + "/saraban/settings");
  await page2.getByText("เปิดการแจ้งเตือนแล้ว").waitFor({ timeout: 15000 });
  const p2 = await page2.evaluate(() => window.__push);
  ok(p2.unsub === 0 && p2.sub === 0, `คีย์ตรง: ไม่ยกเลิก ไม่สมัครใหม่ (ได้ ${p2.unsub}/${p2.sub})`);

  ok(errors.length === 0, "ไม่มี error ในหน้าเว็บ" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close();
  console.log("✅ ผ่าน");
})().catch((e) => { console.error(e); process.exit(1); });
