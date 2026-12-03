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

/** ไฟล์ตัวอย่าง (ชื่อไทย นามสกุลตัวใหญ่) */
function makeFiles() {
  fs.mkdirSync(DIR + "/att", { recursive: true });
  const files = {
    pdf: DIR + "/att/คำสั่ง ที่ 12.PDF",
    xlsx: DIR + "/att/แบบรายงาน.xlsx",
    png: DIR + "/att/ภาพ.png",
    jpg: DIR + "/att/ภาพถ่าย.jpg",
    exe: DIR + "/att/โปรแกรม.exe",
  };
  fs.copyFileSync(DIR + "/main.pdf", files.pdf);
  fs.writeFileSync(files.xlsx, Buffer.from("PK\u0003\u0004 fake xlsx"));
  fs.writeFileSync(files.png, Buffer.from("89504e470d0a1a0a", "hex"));
  fs.writeFileSync(files.jpg, Buffer.from("ffd8ffe0", "hex"));
  fs.writeFileSync(files.exe, Buffer.from("MZ"));
  return files;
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

  await b.close();
  console.log("✅ ผ่าน");
})().catch((e) => { console.error(e); process.exit(1); });

function FAKE() { return process.env.SARABAN_DRIVE_FAKE_DIR || "/tmp/saraban-fake"; }
