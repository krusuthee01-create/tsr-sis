// E2E: แท็บ "การมอบหมายงาน" — แถบ "จัดเก็บตอนนี้" อยู่ในแท็บนี้ และจัดเก็บแล้วหายจากรายการทันที
// รันหลัง tests/e2e/saraban.cjs (ใช้เล่มที่ ผอ. มอบหมายและผู้รับอ่านครบแล้ว)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); process.exit(1); } console.log("   ✓ " + m); };

(async () => {
  // เตรียม: เล่มที่มอบหมายแล้ว ผู้รับอ่านครบ (รันซ้ำได้)
  const id = sql("select b.id from saraban_books b where b.deleted_at is null and exists (select 1 from saraban_recipients r where r.book_id = b.id) order by receive_no limit 1");
  ok(!!id, "มีเล่มที่มอบหมายผู้รับแล้ว");
  sql(`update saraban_books set status = 'assigned', closed_at = null, closed_by = null where id = '${id}'`);
  sql(`delete from saraban_actions where book_id = '${id}' and action in ('archive', 'reopen')`);
  sql(`update saraban_recipients set read_at = coalesce(read_at, now()) where book_id = '${id}'`);
  const subj = sql(`select subject from saraban_books where id = '${id}'`);

  const browser = await chromium.launch();
  const page = await (await browser.newContext({ serviceWorkers: "block" })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + "/login");
  await page.fill("#username", "director.test");
  await page.fill("#password", "pass1234");
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/sis/login"));

  console.log("● กำลังดำเนินการ: บอกว่าเป็นเรื่องที่รอเกษียน และชี้ไปแท็บการมอบหมายงาน");
  await page.goto(BASE + "/saraban?f=active");
  await page.getByText(/ที่รอเสนอ\/รอเกษียน/).waitFor();
  ok(await page.locator("p", { hasText: "ที่รอเสนอ/รอเกษียน" }).getByRole("link", { name: "การมอบหมายงาน" }).isVisible(), "ข้อความจำนวนมีลิงก์ไปแท็บการมอบหมายงาน");

  console.log("● การมอบหมายงาน: แถบผู้รับอ่านครบ → จัดเก็บตอนนี้");
  await page.goto(BASE + "/saraban?f=assigned");
  await page.getByText(subj, { exact: true }).first().waitFor();
  const countBefore = Number((await page.getByText(/\d+ ฉบับ/).first().textContent()).match(/(\d+) ฉบับ/)[1]);
  await page.getByText(/ผู้รับอ่านครบแล้ว \d+ เรื่อง/).waitFor({ timeout: 5000 });
  ok(true, "แถบผู้รับอ่านครบแล้วอยู่ในแท็บการมอบหมายงาน");
  await page.getByRole("button", { name: "จัดเก็บตอนนี้" }).click();
  await page.getByText(/จัดเก็บเข้าแฟ้มแล้ว/).waitFor();
  await page.getByText(subj, { exact: true }).waitFor({ state: "detached", timeout: 5000 });
  ok(true, "จัดเก็บแล้วหายจากรายการทันที");
  // รายการว่าง: แสดงข้อความว่างแทนบรรทัดจำนวน
  const line = page.getByText(/\d+ ฉบับ/).first();
  const countAfter = (await line.count()) ? Number((await line.textContent()).match(/(\d+) ฉบับ/)[1]) : 0;
  ok(countAfter < countBefore, `จำนวนลดลง (${countBefore} → ${countAfter})`);
  ok(sql(`select status from saraban_books where id = '${id}'`) === "closed", "สถานะเป็นจัดเก็บแล้ว");

  ok(errors.length === 0, "ไม่มี error ในหน้าเว็บ" + (errors.length ? ": " + errors.join(" | ") : ""));
  await browser.close();
  console.log("✅ ผ่าน");
})().catch((e) => { console.error(e.message); process.exit(1); });
