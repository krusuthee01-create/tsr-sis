// แถบเมนูล่างบนมือถือ: ติดขอบล่างจอ · ซ่อนขณะพิมพ์ (ไม่ลอยขึ้นมาบังช่องกรอก) · กลับมาเมื่อเลิกพิมพ์ · หน้าไม่เลื่อนแนวนอน
// รัน: node tests/e2e/bottom-nav.cjs (ต้องมีผู้ใช้ทดสอบจาก work.cjs)
const { chromium, devices } = require("playwright");
const B = process.env.E2E_BASE || "http://localhost:3000/sis";
let fails = 0;
const ok = (c, m) => { console.log(`   ${c ? "✓" : "✗"} ${m}`); if (!c) fails++; };

(async () => {
  const b = await chromium.launch();
  for (const [name, dev] of [["iPhone SE", devices["iPhone SE"]], ["iPhone 13", devices["iPhone 13"]]]) {
    console.log(`▶ ${name}`);
    const ctx = await b.newContext({ ...dev, serviceWorkers: "block" });
    const p = await ctx.newPage();
    await p.goto(B + "/login"); await p.fill("#username", "teacher.test"); await p.fill("#password", "pass1234");
    await p.click("button[type=submit]"); await p.waitForURL(/sis\/?$/);
    const nav = p.locator("nav.bottom-nav");
    const state = () => nav.evaluate((n) => {
      const r = n.getBoundingClientRect();
      return { visible: getComputedStyle(n).visibility === "visible", gap: Math.round(window.innerHeight - r.bottom) };
    });

    await p.goto(B + "/pa"); await p.locator("#pa-title").waitFor();
    let s = await state();
    ok(s.visible && s.gap === 0, `เมนูล่างติดขอบล่างจอ (ห่าง ${s.gap}px)`);
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    s = await state();
    ok(s.visible && s.gap === 0, `เลื่อนลงสุดแล้วเมนูยังติดขอบล่าง (ห่าง ${s.gap}px)`);

    await p.locator("#pa-title").tap();
    await p.waitForTimeout(250);
    ok(!(await state()).visible, "แตะช่องพิมพ์: ซ่อนเมนูล่าง ไม่ลอยขึ้นมาบัง");
    await p.locator("#pa-url").tap();
    await p.waitForTimeout(250);
    ok(!(await state()).visible, "ย้ายไปช่องถัดไป: เมนูยังซ่อนอยู่ (ไม่กระพริบ)");
    // จับเวลาในหน้า: ช่องหลุดโฟกัส → เมนูกลับมา (เวลาของ tap ใน Playwright เองไม่แน่นอน จึงไม่ใช้ waitForTimeout วัด)
    const docTop = () => p.locator("#pa-url").evaluate((e) => Math.round(e.getBoundingClientRect().top + window.scrollY));
    const before = await docTop();
    await p.evaluate(() => {
      window.__kbd = {};
      document.addEventListener("focusout", () => { window.__kbd.out ??= performance.now(); }, { capture: true, once: true });
      new MutationObserver((_, mo) => { if (!document.documentElement.dataset.kbd) { window.__kbd.back = performance.now(); mo.disconnect(); } })
        .observe(document.documentElement, { attributes: true, attributeFilter: ["data-kbd"] });
    });
    await p.locator("h2", { hasText: "ส่งงาน วPA" }).tap();
    await p.waitForTimeout(700);
    const t = await p.evaluate(() => window.__kbd);
    const delay = Math.round(t.back - t.out);
    ok(delay >= 350, `เลิกพิมพ์แล้วเมนูรอ ${delay}ms ก่อนโผล่ (กันนิ้วที่กำลังแตะไปโดนเมนู)`);
    ok((await docTop()) === before, "เลิกพิมพ์แล้วเนื้อหาไม่ขยับ (ปุ่มไม่หนีนิ้ว)");
    ok((await state()).visible, "แตะนอกช่อง: เมนูล่างกลับมา");
    await p.locator("input[name=round][value=PA2]").check();
    await p.waitForTimeout(250);
    ok((await state()).visible, "เลือกปุ่มตัวเลือก (ไม่ใช่การพิมพ์): เมนูไม่ซ่อน");

    for (const path of ["/", "/work", "/pa", "/supervision", "/contract-eval", "/training", "/worklog"]) {
      await p.goto(B + path, { waitUntil: "networkidle" });
      const over = await p.evaluate(() => { window.scrollTo(500, 0); return { sx: window.scrollX, sw: document.documentElement.scrollWidth - window.innerWidth }; });
      ok(over.sx === 0, `${path}: เลื่อนซ้าย-ขวาไม่ได้ (scrollX ${over.sx}, ล้น ${over.sw}px)`);
    }
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `ไม่ผ่าน ${fails} ข้อ` : "ผ่านทั้งหมด");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
