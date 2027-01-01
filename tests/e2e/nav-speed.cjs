// เมนูและเมนูย่อย (แท็บ) ตอบสนองทันที และไม่ยิงคำขอล่วงหน้าเกินจำเป็น
// - เปิดหน้าแล้วไม่ prefetch ทุกเมนูในแถบข้าง (เดิมยิง 20+ คำขอต่อการเปิดหนึ่งหน้า)
// - กดแท็บ/เมนูแล้วเห็นสถานะ "กำลังเปิด" ทันที แล้วไปหน้าใหม่ได้จริง
//   (Next 15.5 + React 19.2 canary: บางครั้งกดแท็บแล้วค้างถาวร — React ไม่ได้รับสัญญาณเมื่อ state ของ router พร้อม · แก้ด้วย Next 16)
// - กดแท็บหลายหน้า (ส่งงาน พัฒนาตนเอง นิเทศ PLC ผลงาน ตั้งค่า) ต้องไปได้ทุกครั้ง
// - ทั้งคอม (1280) และโทรศัพท์ (Pixel 7)
// รัน: node tests/e2e/nav-speed.cjs (ผู้ใช้ทดสอบจาก work.cjs)
// หรือใช้คุกกี้เข้าสู่ระบบจากไฟล์: E2E_AUTH_COOKIE=<ชื่อคุกกี้> E2E_AUTH_COOKIE_FILE=<ไฟล์ค่า> (ใช้กับเซิร์ฟเวอร์จำลอง)
const { chromium, devices } = require("playwright");
const fs = require("fs");
const B = process.env.E2E_BASE || "http://localhost:3000/sis";
let fails = 0;
const ok = (c, m) => { console.log(`   ${c ? "✓" : "✗"} ${m}`); if (!c) fails++; };

async function signIn(ctx, p) {
  if (process.env.E2E_AUTH_COOKIE_FILE) {
    const u = new URL(B);
    await ctx.addCookies([
      { name: "tsr-ck", value: "1", domain: u.hostname, path: "/sis" },
      { name: process.env.E2E_AUTH_COOKIE, value: fs.readFileSync(process.env.E2E_AUTH_COOKIE_FILE, "utf8").trim(), domain: u.hostname, path: "/sis" },
    ]);
    return;
  }
  await p.goto(B + "/login"); await p.fill("#username", "teacher.test"); await p.fill("#password", "pass1234");
  await p.click("button[type=submit]"); await p.waitForURL(/sis\/?$/);
}

/** กดลิงก์แล้ววัด: เห็นตัวบอกสถานะภายในกี่ ms และ URL เปลี่ยนไหม */
async function clickAndWatch(p, link) {
  const u0 = p.url();
  await p.evaluate(() => {
    window.__pendingAt = null;
    window.__navObs?.disconnect(); // ตัวเฝ้าของการกดครั้งก่อน
    const t0 = performance.now();
    window.__t0 = t0;
    const href0 = location.href;
    // สิ่งที่ผู้ใช้เห็นว่ากดติด: วงหมุนในลิงก์ หรือเปลี่ยนไปหน้าใหม่แล้ว (แสดงโครงหน้ากำลังโหลด)
    (window.__navObs = new MutationObserver(() => { if (window.__pendingAt == null && (document.querySelector("[data-nav-pending]") || location.href !== href0)) window.__pendingAt = performance.now() - t0; }))
      .observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  await link.click();
  let moved = false;
  for (let i = 0; i < 100; i++) { await p.waitForTimeout(100); if (p.url() !== u0) { moved = true; break; } }
  const pendingAt = await p.evaluate(() => window.__pendingAt);
  return { moved, pendingAt };
}

(async () => {
  const b = await chromium.launch();
  for (const [name, opts] of [["คอม 1280", { viewport: { width: 1280, height: 900 } }], ["โทรศัพท์ Pixel 7", devices["Pixel 7"]]]) {
    console.log(`▶ ${name}`);
    const ctx = await b.newContext({ ...opts, serviceWorkers: "block" });
    const p = await ctx.newPage();
    await signIn(ctx, p);
    const prefetches = [];
    p.on("request", (r) => { if (r.headers()["next-router-prefetch"]) prefetches.push(r.url()); });
    await p.goto(B + "/work?t=mine");
    await p.waitForLoadState("networkidle"); await p.waitForTimeout(2500);
    // เมนูหลัก (แถบข้าง/แถบล่าง) ไม่ prefetch — ปุ่มลัดบนหัวหน้ายัง prefetch ได้ (Next 16 แยกเป็นชิ้นเล็ก ๆ ต่อปุ่ม)
    const menuPf = prefetches.filter((u) => /\/sis\/(reports|staff|students|calendar|tasks|saraban)(\?|$)/.test(u.replace(/[?&]_rsc=[^&]*/, "")));
    ok(menuPf.length === 0, `เปิดหน้าแล้วไม่ prefetch เมนูหลัก (พบ ${menuPf.length} · prefetch ทั้งหมด ${prefetches.length})`);

    const tabs = p.locator('main nav a:not([aria-current])');
    if (await tabs.count()) {
      const r = await clickAndWatch(p, tabs.first());
      ok(r.pendingAt != null && r.pendingAt < 300, `กดแท็บแล้วเห็นสถานะกำลังเปิดใน ${r.pendingAt == null ? "-" : Math.round(r.pendingAt)} ms`);
      ok(r.moved, "กดแท็บแล้วไปหน้าใหม่ได้");
    } else console.log("   - ผู้ใช้นี้ไม่มีแท็บในหน้าส่งงาน (ข้าม)");

    const menu = name.startsWith("คอม") ? p.locator("aside a[href$='/reports']") : p.locator("nav.bottom-nav a[href$='/reports']");
    const r = await clickAndWatch(p, menu);
    ok(r.pendingAt != null && r.pendingAt < 300, `กดเมนูแล้วเห็นสถานะกำลังเปิดใน ${r.pendingAt == null ? "-" : Math.round(r.pendingAt)} ms`);
    ok(r.moved, "กดเมนูแล้วไปหน้าใหม่ได้");
    if (name.startsWith("คอม")) {
      // หน้าที่เคยค้าง: เริ่มจากแท็บที่ไม่ใช่แท็บแรก แล้วกดแท็บอื่น
      for (const path of ["/work", "/training", "/supervision", "/plc", "/achievements", "/settings", "/saraban"]) {
        await p.goto(B + path); await p.waitForLoadState("networkidle");
        const hrefs = await p.$$eval("main nav a:not([aria-current])", (as) => as.map((a) => a.getAttribute("href")));
        if (hrefs.length < 2) { console.log(`   - ${path}: ไม่มีแท็บให้ผู้ใช้นี้ (ข้าม)`); continue; }
        await p.goto(new URL(hrefs[0], B).href); await p.waitForLoadState("networkidle"); await p.waitForTimeout(800);
        const target = p.locator("main nav a:not([aria-current])").first();
        const r = await clickAndWatch(p, target);
        ok(r.moved, `${path}: กดแท็บต่อจาก ${hrefs[0].replace("/sis", "")} แล้วไปได้`);
      }
    }
    await ctx.close();
  }
  await b.close();
  if (fails) { console.error(`✗ ไม่ผ่าน ${fails} ข้อ`); process.exit(1); }
  console.log("✓ ผ่านทั้งหมด");
})();
