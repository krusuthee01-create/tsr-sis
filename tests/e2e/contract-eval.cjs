// E2E: ประเมินครูอัตราจ้าง — ผู้ดูแลสร้างรอบ/รายชื่อ/กรรมการ → ครูประเมินตนเอง (มือถือ แนบไฟล์) → กรรมการ 3 คนให้คะแนน
//      → ผู้ดูแลประกาศผล → ครูรับทราบ → พิมพ์ A4 / สรุป · ตรวจสิทธิ์ (ครูอื่น กรรมการ ไม่เข้าสู่ระบบ)
// ข้อมูลสมมติทั้งหมด (ปีทดสอบ 2599) · รันหลัง work.cjs (ผู้ใช้ชุดเดียวกัน) และ next start ที่ตั้ง SARABAN_DRIVE_FAKE_DIR (Drive จำลอง)
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.E2E_BASE || "http://localhost:3000/sis";
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) { console.error("   ✗ " + m); cleanup(); process.exit(1); } console.log("   ✓ " + m); };
const step = (s) => console.log("▶", s);
const YEAR = 2599;
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const errors = [];
let restore = "";
function cleanup() {
  try { sql(`delete from ct_rounds where year = ${YEAR}`); if (restore) sql(restore); } catch (e) { console.error("cleanup", e.message); }
}

async function login(browser, user, mobile) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" } : { viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  // หน้าแสดงผลแบบสตรีม (loading.tsx): รอให้เนื้อหาพร้อมก่อนตรวจ
  for (const fn of ["goto", "reload"]) {
    const orig = page[fn].bind(page);
    page[fn] = async (...args) => {
      const r = await orig(...args);
      await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
      if (await page.locator(".driver-popover").count()) await page.keyboard.press("Escape");
      return r;
    };
  }
  page.on("pageerror", (e) => errors.push(`${user}: ${e.message}`));
  page.on("dialog", (d) => d.accept());
  await page.goto(BASE + "/login");
  await page.fill("#username", user);
  await page.fill("#password", "pass1234");
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/sis/login"));
  return page;
}
const menuHas = async (page) => (await page.locator(`a[href="/sis/contract-eval"]`).count()) > 0;
async function noHScroll(page, label) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(w <= 1, `${label}: ไม่มีแถบเลื่อนแนวนอน (${w}px)`);
}
/** เลือกระดับ v ทุกข้อในกลุ่มที่ชื่อขึ้นต้นด้วย prefix */
async function pickAll(page, prefix, v) {
  const groups = page.locator(`[role=radiogroup][aria-label^="${prefix}"]`);
  const n = await groups.count();
  for (let i = 0; i < n; i++) await groups.nth(i).locator("[role=radio]").nth(v - 1).click();
  return n;
}

(async () => {
  const id = (u) => sql(`select id from staff where email = '${u}@users.tsr-sis.local'`);
  const t1 = id("teacher.test"), t2 = id("teacher2.test"), dir = id("director.test"), head = id("head.test"), som = id("krusomjai");
  ok([t1, t2, dir, head, som].every((x) => x.length === 36), "มีผู้ใช้ทดสอบครบ (รัน work.cjs แล้ว)");
  const name1 = sql(`select first_name from staff where id = '${t1}'`);
  const name2 = sql(`select first_name from staff where id = '${t2}'`);
  const pos = sql(`select coalesce(position, '') from staff where id = '${t1}'`), pos2 = sql(`select coalesce(position, '') from staff where id = '${t2}'`);
  restore = `update staff set position = nullif('${pos}', '') where id = '${t1}'; update staff set position = nullif('${pos2}', '') where id = '${t2}'`;
  sql(`delete from ct_rounds where year = ${YEAR}`);
  sql(`update staff set position = 'ครูอัตราจ้าง' where id in ('${t1}', '${t2}')`);
  const expectSeed = sql("select count(*) from staff where active and approved and position in ('ครูอัตราจ้าง', 'ครูพี่เลี้ยงเด็กพิการ')");
  const browser = await chromium.launch();

  step("0) ผู้ที่ไม่เกี่ยวข้องไม่เห็นเมนู");
  const som0 = await login(browser, "krusomjai");
  await som0.goto(BASE + "/");
  ok(!(await menuHas(som0)), "krusomjai (ยังไม่เป็นกรรมการ) ไม่เห็นเมนูประเมินครูอัตราจ้าง");
  const anon = await (await browser.newContext()).request.get(BASE + "/contract-eval", { maxRedirects: 0 });
  ok(anon.status() === 307, `ไม่เข้าสู่ระบบ → ${anon.status()}`);

  step("1) ผู้ดูแลสร้างรอบ รายชื่อ กรรมการ แล้วเปิดรอบ");
  const admin = await login(browser, "admin.test");
  await admin.goto(BASE + "/");
  ok(await menuHas(admin), "ผู้ดูแลเห็นเมนู");
  await admin.goto(BASE + "/contract-eval/settings?new=1");
  await admin.fill("#ct-year", String(YEAR));
  await admin.fill("#ct-title", `ประเมินครูอัตราจ้าง ทดสอบ ${YEAR}`);
  await admin.fill("#ct-start", "2026-05-16");
  await admin.fill("#ct-end", "2027-03-31");
  await admin.getByRole("button", { name: "สร้างรอบ" }).click();
  await admin.waitForURL(/t=members/);
  const round = sql(`select id from ct_rounds where year = ${YEAR}`);
  ok(round.length === 36, "สร้างรอบแล้ว");
  await admin.getByRole("button", { name: "เติมจากตำแหน่ง" }).click();
  await admin.getByText(`เพิ่มแล้ว ${expectSeed} คน`).waitFor();
  ok(sql(`select count(*) from ct_members where round_id = '${round}' and staff_id in ('${t1}', '${t2}')`) === "2", "เติมรายชื่อครูอัตราจ้างทั้ง 2 คน");

  await admin.goto(`${BASE}/contract-eval/settings?y=${YEAR}&t=committee`);
  async function setCommittee(name, ids) {
    const li = admin.locator("li").filter({ has: admin.locator("span.font-semibold", { hasText: name }) }).filter({ has: admin.locator("select") }).first();
    for (let i = 0; i < ids.length; i++) await li.locator("select").nth(i).selectOption(ids[i]);
    await li.getByRole("button", { name: "บันทึกกรรมการ" }).click();
    await li.getByText("บันทึกกรรมการแล้ว").waitFor();
  }
  await setCommittee(name1, [dir, head, som]);
  await setCommittee(name2, [dir]);
  ok(sql(`select string_agg(slot::text, ',' order by slot) from ct_committees where round_id = '${round}' and staff_id = '${t1}'`) === "1,2,3", "ตั้งกรรมการ 3 คนให้ครูคนที่ 1");

  await som0.goto(BASE + "/");
  ok(!(await menuHas(som0)), "รอบยังเป็นร่าง: กรรมการยังไม่เห็นเมนู");
  await admin.goto(`${BASE}/contract-eval/settings?y=${YEAR}&t=round`);
  await admin.getByRole("button", { name: "เปิดประเมินตนเอง" }).click();
  await admin.getByText(/เปลี่ยนเป็น/).waitFor();
  ok(sql(`select status from ct_rounds where id = '${round}'`) === "open", "เปิดรอบแล้ว");
  await som0.goto(BASE + "/");
  ok(await menuHas(som0), "กรรมการเห็นเมนูหลังเปิดรอบ");

  step("2) ครูประเมินตนเองบนมือถือ");
  const tp = await login(browser, "teacher.test", true);
  await tp.goto(BASE + "/contract-eval");
  await tp.getByRole("link", { name: "ประเมินตนเอง" }).click();
  await tp.waitForURL(/\/self\//);
  await tp.waitForLoadState("networkidle").catch(() => {});
  await noHScroll(tp, "หน้าประเมินตนเอง 390px");
  await tp.locator(`[role=radiogroup][aria-label="ระดับ ข้อ 1.1"] [role=radio]`).nth(4).click();
  await tp.getByRole("button", { name: "บันทึกร่าง" }).click();
  await tp.getByText("บันทึกร่างแล้ว").waitFor();
  ok(sql(`select self->'items'->>'d1_1' from ct_members where round_id = '${round}' and staff_id = '${t1}'`) === "5", "บันทึกร่างไม่ครบได้");
  ok(await tp.getByRole("button", { name: "ส่งการประเมิน" }).isDisabled(), "ยังไม่ครบ: ปุ่มส่งใช้ไม่ได้");

  const [chooser] = await Promise.all([tp.waitForEvent("filechooser"), tp.getByRole("button", { name: "แนบไฟล์หลักฐาน" }).first().click()]);
  await chooser.setFiles({ name: "แผนการสอนสมมติ.pdf", mimeType: "application/pdf", buffer: PDF });
  await tp.getByText("แนบไฟล์แล้ว 1 ไฟล์").waitFor({ timeout: 20000 });
  ok(sql(`select item_key from ct_files where round_id = '${round}' and staff_id = '${t1}'`) === "d1_1", "แนบไฟล์หลักฐานรายข้อแล้ว");
  const fileId = sql(`select id from ct_files where round_id = '${round}' and staff_id = '${t1}'`);
  ok((await tp.request.get(`${BASE}/contract-eval/api/file/${fileId}`)).status() === 200, "เจ้าของเปิดไฟล์ได้");

  const n = await pickAll(tp, "ระดับ ข้อ", 4);
  ok(n === 13, `เลือกระดับครบ ${n} ข้อ`);
  ok(await tp.getByText("80.00").count() > 0, "คะแนนประเมินตนเองสด 80.00");
  await tp.getByRole("button", { name: "ส่งการประเมิน" }).click();
  await tp.getByText("ส่งการประเมินตนเองแล้ว").first().waitFor();
  ok(sql(`select self_status from ct_members where round_id = '${round}' and staff_id = '${t1}'`) === "submitted", "ส่งการประเมินตนเองแล้ว");
  ok(await tp.getByRole("button", { name: "บันทึกร่าง" }).count() === 0, "ส่งแล้วเป็นแบบอ่านอย่างเดียว");
  await noHScroll(tp, "หลังส่ง 390px");

  step("3) ครูคนอื่นดูของเพื่อนไม่ได้");
  const t2p = await login(browser, "teacher2.test");
  for (const pth of [`result/${round}/${t1}`, `score/${round}/${t1}`, `print/${round}?staff=${t1}`, `print/${round}`]) {
    await t2p.goto(`${BASE}/contract-eval/${pth}`);
    ok(!t2p.url().includes(t1) && !t2p.url().includes("/print/"), `teacher2 เปิด ${pth.split("/")[0]} ของเพื่อนไม่ได้ → ${new URL(t2p.url()).pathname}`);
  }
  ok((await t2p.request.get(`${BASE}/contract-eval/api/file/${fileId}`)).status() === 404, "teacher2 เปิดไฟล์ของเพื่อนไม่ได้");
  ok(await t2p.getByText(name1).count() === 0, "หน้าหลักของ teacher2 ไม่มีชื่อเพื่อน");

  step("4) กรรมการ 3 คนให้คะแนน");
  async function score(user, v, expectTotal) {
    const p = user === "krusomjai" ? som0 : await login(browser, user);
    await p.goto(`${BASE}/contract-eval/score/${round}/${t1}`);
    ok(await p.getByText("ครูประเมินตนเอง:").count() > 0, `${user}: เห็นการประเมินตนเองของครู`);
    await pickAll(p, "ระดับที่กรรมการให้", v);
    await p.getByRole("button", { name: "บันทึกคะแนน" }).click();
    await p.getByText(`บันทึกคะแนนแล้ว ${expectTotal}`).waitFor();
    return p;
  }
  await score("director.test", 5, "100.00");
  const hp = await score("head.test", 4, "80.00");
  await score("krusomjai", 3, "60.00");
  ok(sql(`select string_agg(total::text, ',' order by slot) from ct_scores where round_id = '${round}' and staff_id = '${t1}'`) === "100.00,80.00,60.00", "คะแนน 3 คนบันทึกแล้ว");
  await hp.reload();
  ok(await hp.getByText("คะแนนรวมรายกรรมการ").count() === 0 && await hp.getByText("100.00").count() === 0, "head.test ไม่เห็นคะแนนของ ผอ.");

  step("5) ผู้ดูแลประกาศผล ครูรับทราบ");
  await admin.goto(`${BASE}/contract-eval/result/${round}/${t1}`);
  ok(await admin.getByRole("radio", { name: "ต่อสัญญาจ้าง", exact: true }).isChecked(), "ค่าเริ่มต้นข้อเสนอ = ต่อสัญญาจ้าง (เฉลี่ย 80)");
  await admin.getByLabel("ความเห็นของผู้อำนวยการ").fill("ปฏิบัติงานดี ควรพัฒนาสื่อเพิ่มเติม (ข้อความทดสอบ)");
  await admin.getByRole("button", { name: "ประกาศผล", exact: true }).click();
  await admin.getByText("ประกาศผลแล้ว").first().waitFor();
  ok(sql(`select avg || '|' || level || '|' || recommendation from ct_results where round_id = '${round}' and staff_id = '${t1}'`) === "80.00|ดีมาก|renew", "ผล: (100+80+60)/3 = 80.00 ดีมาก ต่อสัญญา");

  await tp.goto(`${BASE}/contract-eval/result/${round}/${t1}`);
  ok(await tp.getByText("80.00").count() > 0 && await tp.getByText("ดีมาก").count() > 0, "ครูเห็นคะแนนเฉลี่ยและระดับ");
  const shown = await tp.locator("main").innerText(); // innerText = เฉพาะที่มองเห็น (ไม่รวมหน้าต่างคู่มือที่ปิดอยู่)
  ok(!shown.includes("100.00") && !shown.includes("60.00") && !shown.includes("คนที่ 1"), "ครูไม่เห็นคะแนนรายกรรมการ");
  ok(await tp.getByText("ด้านการจัดการเรียนรู้").count() > 0, "ครูเห็นคะแนนรายด้าน");
  await noHScroll(tp, "หน้าผล 390px");
  await tp.getByRole("button", { name: "รับทราบผลการประเมิน" }).click();
  // ข้อความสถานะชั่วคราวอาจถูกแทนทันทีเมื่อหน้ารีเฟรช — รอสถานะสุดท้าย "รับทราบแล้วเมื่อ …"
  await tp.getByText(/รับทราบผลการประเมินแล้ว|รับทราบแล้วเมื่อ/).first().waitFor();
  ok(sql(`select acknowledged_at is not null from ct_results where round_id = '${round}' and staff_id = '${t1}'`) === "t", "บันทึกการรับทราบแล้ว");

  step("6) พิมพ์ A4 และสรุป");
  await admin.goto(`${BASE}/contract-eval/print/${round}?staff=${t1}`);
  ok(await admin.getByText(name1).count() > 0 && await admin.getByText("กก.3").count() > 0, "A4 รายบุคคล: ชื่อ และคะแนนรายกรรมการ (ผู้ดูแล)");
  await admin.emulateMedia({ media: "print" });
  const pdf = await admin.pdf({ format: "A4", printBackground: true });
  const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
  ok(pages >= 1 && pages <= 2, `A4 รายบุคคล ${pages} หน้า`);
  await admin.emulateMedia({ media: "screen" });
  await admin.goto(`${BASE}/contract-eval/print/${round}`);
  ok(await admin.getByText(name1).count() > 0 && await admin.getByRole("button", { name: /ส่งออก Excel/ }).count() > 0, "สรุปทั้งรอบ + ปุ่ม Excel");
  await tp.goto(`${BASE}/contract-eval/print/${round}?staff=${t1}`);
  ok(await tp.getByText("80.00").count() > 0 && await tp.getByText("กก.1").count() === 0, "ครูพิมพ์ของตนเองได้ ไม่มีคะแนนรายกรรมการ");

  step("7) ตรวจข้อผิดพลาดและล้างข้อมูลทดสอบ");
  ok(Number(sql(`select count(*) from audit_log where table_name = 'contract_eval' and record_key like '${round}%'`)) >= 8, "ลงประวัติการแก้ไข");
  ok(errors.length === 0, `ไม่มีข้อผิดพลาดในหน้าเว็บ${errors.length ? ": " + errors.join(" | ") : ""}`);
  await browser.close();
  cleanup();
  ok(sql(`select count(*) from ct_rounds where year = ${YEAR}`) === "0", "ล้างข้อมูลทดสอบแล้ว");
  console.log("ผ่านทั้งหมด");
})().catch((e) => { console.error(e); cleanup(); process.exit(1); });
