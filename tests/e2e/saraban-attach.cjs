// ทดสอบสิ่งที่ส่งมาด้วยของหนังสือรับ ผ่านเบราว์เซอร์ (ข้อมูลสมมติ) — รันหลัง tests/e2e/saraban.cjs (ใช้ผู้ใช้ชุดเดียวกัน)
// node tests/e2e/saraban-attach.cjs   (E2E_DB, SHOT_DIR, SARABAN_DRIVE_FAKE_DIR ปรับได้)
const { chromium } = require("playwright");
const { PDFDocument } = require("pdf-lib");
const fs = require("fs");
const { execSync } = require("child_process");
const sql = (q) => execSync(`psql "${process.env.E2E_DB || "postgres://postgres@127.0.0.1:54329/tsr_e2e"}" -Atc "${q}"`).toString().trim();
const ok = (c, m) => { if (!c) throw new Error(m); console.log("   ✓", m); };
const B = (process.env.E2E_ORIGIN || "http://localhost:3000") + "/sis";
const DIR = process.env.SHOT_DIR || "/tmp/tsr-shots/saraban";

async function login(b, u) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => { throw e; });
  await p.goto(B + "/login"); await p.fill("#username", u); await p.fill("#password", "pass1234"); await p.click("button[type=submit]");
  await p.waitForURL((x) => !x.pathname.startsWith("/sis/login"));
  return p;
}

async function register(p, subject, { secret = false, attachments = [] } = {}) {
  await p.goto(B + "/saraban/new");
  await p.setInputFiles("#saraban-file", DIR + "/main.pdf");
  await p.getByText("1 หน้า").waitFor();
  await p.fill("#fromOrg", "สำนักงานเขตพื้นที่การศึกษาทดสอบ");
  await p.fill("#subject", subject);
  if (secret) await p.getByText("หนังสือลับ", { exact: true }).click();
  await p.locator("input[name=category]").first().check();
  if (attachments.length) await p.setInputFiles("#saraban-attachments", attachments);
  return p;
}

async function submit(p) {
  await p.getByRole("button", { name: "ลงรับ", exact: true }).click();
  await p.waitForURL(/\/saraban\/book\//, { timeout: 60000 });
  return p.url().split("/").pop();
}

/**
 * ไฟล์ตัวอย่าง (ชื่อไทย นามสกุลตัวใหญ่) เป็นข้อมูลในหน่วยความจำ:
 * Playwright ไม่เลือกไฟล์ (ไม่เกิด change) เมื่อพาธบนดิสก์มีอักษรไทย จึงส่ง {name, mimeType, buffer} แทน
 */
function makeFiles() {
  const pdf = fs.readFileSync(DIR + "/main.pdf");
  return {
    pdf: { name: "คำสั่ง ที่ 12.PDF", mimeType: "application/pdf", buffer: pdf },
    xlsx: { name: "แบบรายงาน.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("PK\u0003\u0004 fake xlsx") },
    png: { name: "ภาพ.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") },
    jpg: { name: "ภาพถ่าย.jpg", mimeType: "image/jpeg", buffer: Buffer.from("ffd8ffe0", "hex") },
    exe: { name: "โปรแกรม.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") },
  };
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const doc = await PDFDocument.create(); doc.addPage();
  fs.writeFileSync(DIR + "/main.pdf", await doc.save());
  const f = makeFiles();
  const b = await chromium.launch();
  const c = await login(b, "krusomjai");

  // ---------- API: ชนิดไฟล์ตอนเปิดการอัปโหลด และ header ตอนเปิดไฟล์ ----------
  const apiBook = await submit(await register(c, "ทดสอบ API สิ่งที่ส่งมาด้วย"));
  const post = (body) => c.evaluate(async ([url, b]) => (await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) })).status, [B + "/saraban/api/upload-session", body]);
  ok(await post({ bookId: apiBook, kind: "original", name: "x.docx", size: 1, mime: "application/msword" }) === 400, "ไฟล์หลักที่ไม่ใช่ PDF ถูกปฏิเสธ (400)");
  ok(await post({ bookId: apiBook, kind: "attachment", name: "x.zip", size: 1, mime: "application/zip" }) === 400, "สิ่งที่ส่งมาด้วยชนิด zip ถูกปฏิเสธ (400)");
  ok(await post({ bookId: apiBook, kind: "attachment", name: "x.xlsx", size: 1, mime: "application/pdf" }) === 400, "mime ไม่ตรงนามสกุลถูกปฏิเสธ (400)");
  ok(await post({ bookId: apiBook, kind: "attachment", name: "x.xlsx", size: 1, mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }) === 200, "สิ่งที่ส่งมาด้วยชนิด xlsx เปิดการอัปโหลดได้");
  // แถวไฟล์ .xlsx/.PDF ชี้ไฟล์จริงใน Drive จำลอง แล้วตรวจ header
  const drive = sql(`select drive_file_id from saraban_files where book_id = '${apiBook}' and kind = 'original'`);
  const staff = sql("select id from staff where email = 'krusomjai@users.tsr-sis.local'");
  const xlsxId = sql(`insert into saraban_files (book_id, kind, version, drive_file_id, name, size_bytes, created_by) values ('${apiBook}', 'attachment', 1, '${drive}-x', 'แบบรายงาน.xlsx', 10, '${staff}') returning id`).split("\n")[0];
  fs.copyFileSync(`${FAKE()}/${drive}.pdf`, `${FAKE()}/${drive}-x.pdf`);
  const pdfId = sql(`insert into saraban_files (book_id, kind, version, drive_file_id, name, size_bytes, created_by) values ('${apiBook}', 'attachment', 2, '${drive}-p', 'คำสั่ง ที่ 12.PDF', 10, '${staff}') returning id`).split("\n")[0];
  fs.copyFileSync(`${FAKE()}/${drive}.pdf`, `${FAKE()}/${drive}-p.pdf`);
  const head = (id) => c.evaluate(async (url) => { const r = await fetch(url); return [r.status, r.headers.get("content-type"), r.headers.get("content-disposition")]; }, `${B}/saraban/api/file/${id}`);
  const hx = await head(xlsxId);
  ok(hx[0] === 200 && hx[1].startsWith("application/vnd.openxmlformats") && hx[2].startsWith("attachment;"), `xlsx ดาวน์โหลด (${hx[1]}, ${hx[2].slice(0, 11)})`);
  const hp = await head(pdfId);
  ok(hp[0] === 200 && hp[1] === "application/pdf" && hp[2].startsWith("inline;"), "PDF นามสกุลตัวใหญ่เปิดในเบราว์เซอร์");
  sql(`delete from saraban_actions where file_id in ('${xlsxId}','${pdfId}'); delete from saraban_files where id in ('${xlsxId}','${pdfId}')`);

  // ---------- หน้าหนังสือ: เพิ่มสิ่งที่ส่งมาด้วยหลายไฟล์ ----------
  const count = (id) => sql(`select count(*) from saraban_files where book_id = '${id}' and kind = 'attachment'`);
  await c.goto(`${B}/saraban/book/${apiBook}`);
  await c.setInputFiles("#saraban-add-attachments", [f.pdf, f.xlsx, f.png]);
  await c.getByText("สิ่งที่ส่งมาด้วย (3)").waitFor({ timeout: 60000 });
  for (const n of ["คำสั่ง ที่ 12.PDF", "แบบรายงาน.xlsx", "ภาพ.png"]) ok(await c.getByRole("link", { name: n }).isVisible(), `แสดงลิงก์ ${n}`);
  ok(count(apiBook) === "3", "บันทึกสิ่งที่ส่งมาด้วย 3 ไฟล์");
  const linkBox = await c.getByRole("link", { name: "แบบรายงาน.xlsx" }).boundingBox();
  ok(linkBox.height >= 44, `ลิงก์ไฟล์แตะง่าย สูง ${Math.round(linkBox.height)}px (≥ 44)`);
  await c.screenshot({ path: DIR + "/attach-card.png", fullPage: true });
  // ชนิดไม่รองรับ: แจ้งเตือน ไม่อัปโหลด
  await c.setInputFiles("#saraban-add-attachments", [f.exe]);
  await c.getByText(/รองรับเฉพาะ/).first().waitFor();
  ok(count(apiBook) === "3", "ไฟล์ .exe ถูกปฏิเสธ จำนวนไฟล์ยังเป็น 3");

  // Drive ล้มกลางทาง: PUT ไฟล์ที่ 2 ล้มครั้งแรก → แสดงไฟล์ที่ล้ม + ลองใหม่ → สำเร็จ ไม่ซ้ำ
  const retryBook = await submit(await register(c, "ทดสอบลองใหม่"));
  let puts = 0;
  await c.route("**/saraban/api/fake-drive/**", (route) => {
    if (route.request().method() === "PUT" && ++puts === 2) return route.fulfill({ status: 500, body: "{}" });
    return route.continue();
  });
  await c.setInputFiles("#saraban-add-attachments", [f.pdf, f.jpg, f.png]);
  await c.getByRole("button", { name: "ลองใหม่" }).waitFor({ timeout: 60000 });
  ok(await c.getByText("ภาพถ่าย.jpg").first().isVisible(), "แสดงชื่อไฟล์ที่อัปโหลดไม่สำเร็จ");
  ok(count(retryBook) === "2", "ไฟล์ที่สำเร็จบันทึกแล้ว 2 ไฟล์");
  await c.getByRole("button", { name: "ลองใหม่" }).click();
  await c.getByText("สิ่งที่ส่งมาด้วย (3)").waitFor({ timeout: 60000 });
  ok(count(retryBook) === "3", "ลองใหม่แล้วครบ 3 ไฟล์ ไม่ซ้ำ");
  await c.unroute("**/saraban/api/fake-drive/**");

  // ---------- ลงรับพร้อมสิ่งที่ส่งมาด้วย: เลือก 2 เอาออก 1 ----------
  await register(c, "ลงรับพร้อมสิ่งที่ส่งมาด้วย", { attachments: [f.pdf, f.jpg] });
  await c.getByText("ภาพถ่าย.jpg").first().waitFor();
  await c.getByRole("button", { name: `เอา ${f.pdf.name} ออก` }).click();
  ok((await c.getByRole("button", { name: `เอา ${f.pdf.name} ออก` }).count()) === 0, "เอาไฟล์ที่เลือกออกได้ก่อนลงรับ");
  const withAtt = await submit(c);
  await c.getByText("สิ่งที่ส่งมาด้วย (1)").waitFor({ timeout: 60000 });
  ok(count(withAtt) === "1", "ลงรับแล้วมีสิ่งที่ส่งมาด้วย 1 ไฟล์ (ภาพถ่าย.jpg)");
  ok(sql(`select name from saraban_files where book_id = '${withAtt}' and kind = 'attachment'`) === "ภาพถ่าย.jpg", "ชื่อไฟล์ภาษาไทยถูกต้อง");
  await c.screenshot({ path: DIR + "/attach-register.png", fullPage: true });

  // ---------- ไฟล์หนังสืออัปโหลดไม่สำเร็จ: สิ่งที่ส่งมาด้วยที่เลือกไว้ต้องไม่หาย ----------
  await register(c, "ไฟล์หลักล้มแต่มีสิ่งที่ส่งมาด้วย", { attachments: [f.jpg] });
  await c.getByText("ภาพถ่าย.jpg").first().waitFor();
  let firstPut = true;
  await c.route("**/saraban/api/fake-drive/**", (route) => {
    if (route.request().method() === "PUT" && firstPut) { firstPut = false; return route.fulfill({ status: 500, body: "{}" }); }
    return route.continue();
  });
  const mainFail = await submit(c);
  await c.unroute("**/saraban/api/fake-drive/**");
  ok(sql(`select count(*) from saraban_files where book_id = '${mainFail}' and kind = 'original'`) === "0", "จำลอง: ไฟล์หนังสืออัปโหลดไม่สำเร็จ");
  ok(count(mainFail) === "1", "สิ่งที่ส่งมาด้วยยังบันทึกแม้ไฟล์หนังสือล้ม");

  // ---------- เพิ่มหลังจัดเก็บเข้าแฟ้มแล้ว: ไฟล์ใหม่ต้องย้ายเข้าแฟ้มบน Drive ด้วย ----------
  const archBook = await submit(await register(c, "จัดเก็บแล้วค่อยแนบ"));
  await c.getByRole("button", { name: "จัดเก็บเข้าแฟ้ม" }).click();
  const until = async (q, want, ms = 30000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 500))) if (sql(q) === want) return true; return false; };
  ok(await until(`select (drive_archived_at is not null)::text from saraban_books where id = '${archBook}'`, "true"), "จัดเก็บและย้ายไฟล์เข้าแฟ้มบน Drive แล้ว");
  await c.goto(`${B}/saraban/book/${archBook}`);
  await c.setInputFiles("#saraban-add-attachments", [f.png]);
  await c.getByText("สิ่งที่ส่งมาด้วย (1)").waitFor({ timeout: 60000 });
  const lateDrive = sql(`select drive_file_id from saraban_files where book_id = '${archBook}' and kind = 'attachment'`);
  const lateName = async () => JSON.parse(fs.readFileSync(`${FAKE()}/${lateDrive}.json`, "utf8")).name;
  let moved = false;
  for (const t0 = Date.now(); Date.now() - t0 < 30000 && !moved; await new Promise((r) => setTimeout(r, 500))) moved = (await lateName()).startsWith("รับ ");
  ok(moved, `ไฟล์ที่แนบหลังจัดเก็บถูกย้ายเข้าแฟ้ม (${await lateName()})`);

  // ---------- หนังสือลับ: ครูที่ไม่ได้รับมอบหมายเปิดไฟล์ไม่ได้ · ครูไม่เห็นปุ่มเพิ่ม ----------
  const secretBook = await submit(await register(c, "หนังสือลับมีสิ่งที่ส่งมาด้วย", { secret: true }));
  await c.setInputFiles("#saraban-add-attachments", [f.png]);
  await c.getByText("สิ่งที่ส่งมาด้วย (1)").waitFor({ timeout: 60000 });
  const secretFile = sql(`select id from saraban_files where book_id = '${secretBook}' and kind = 'attachment'`);
  const t2 = await login(b, "teacher2.test");
  const st = await t2.evaluate(async (url) => (await fetch(url)).status, `${B}/saraban/api/file/${secretFile}`);
  ok(st === 404, "ครูที่ไม่ได้รับมอบหมายเปิดไฟล์แนบของหนังสือลับไม่ได้ (404)");
  const t = await login(b, "teacher.test");
  const anyBook = sql("select b.id from saraban_books b join saraban_recipients r on r.book_id = b.id join staff s on s.id = r.staff_id where s.email = 'teacher.test@users.tsr-sis.local' limit 1");
  await t.goto(`${B}/saraban/book/${anyBook}`);
  await t.getByText("ผู้รับ").first().waitFor();
  ok((await t.locator("#saraban-add-attachments").count()) === 0, "ครูไม่เห็นปุ่มเพิ่มไฟล์ที่ส่งมาด้วย");

  await b.close();
  console.log("✅ ผ่าน");
})().catch((e) => { console.error(e); process.exit(1); });

function FAKE() { return process.env.SARABAN_DRIVE_FAKE_DIR || "/tmp/saraban-fake"; }
