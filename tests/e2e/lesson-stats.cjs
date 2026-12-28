// E2E: แดชบอร์ดสารสนเทศแผน/บันทึกหลังสอน (หน้าสาธารณะ /lesson-stats)
// เปิดได้โดยไม่เข้าสู่ระบบ · ตัวเลขตรงกับ lesson_stats · เลือกภาคเรียนผ่านลิงก์ · มือถือไม่เลื่อนซ้าย-ขวา · ไม่มีข้อมูลรายคน
// E2E_EXPECT_PLAN = จำนวนแผนที่คาด (ไม่ใส่ = ข้ามการเทียบตัวเลข)
const { chromium } = require("playwright");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(BASE + "/lesson-stats");
    ok(!page.url().includes("/login"), `${mobile ? "มือถือ" : "คอม"}: เปิดได้โดยไม่เข้าสู่ระบบ`);
    ok((await page.locator("h1").textContent()).includes("แผนการจัดการเรียนรู้และ"), "มีหัวเรื่อง");
    const plan = (await page.getByTestId("kpi-plan").textContent()).trim();
    if (process.env.E2E_EXPECT_PLAN) ok(plan === Number(process.env.E2E_EXPECT_PLAN).toLocaleString("th-TH"), `จำนวนแผน ${plan}`);
    ok(await page.locator("table tfoot").count() === 1, "มีตารางสรุปพร้อมแถวรวม");
    const html = await page.content();
    ok(!/example\.com|\/work\/api\/file/.test(html), "ไม่มีอีเมลหรือลิงก์ไฟล์ในหน้า");
    ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) === 0, "ไม่เลื่อนซ้าย-ขวา");
    if (!mobile) {
      await page.getByRole("link", { name: "ภาคเรียน 1" }).click();
      await page.waitForURL(/t=1/);
      ok((await page.locator('[aria-current="page"]').first().textContent()).includes("ภาคเรียน 1"), "เลือกภาคเรียน 1 ผ่านลิงก์");
      ok(await page.locator('img[alt^="QR"]').count() === 1, "มี QR Code สำหรับแชร์");
    }
    await ctx.close();
  }
  ok(errors.length === 0, "ไม่มีข้อผิดพลาดในหน้า " + errors.join(" | "));
  await browser.close();
  console.log("ผ่าน: lesson-stats");
})();
