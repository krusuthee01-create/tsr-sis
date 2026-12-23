// ตรวจทุกหน้า SIS + สารบรรณ บนมือถือ/แท็บเล็ต — รัน: SHOT_DIR=/tmp/shots node tests/e2e/mobile-audit.cjs (หลังรันชุดทดสอบอื่นให้มีข้อมูล)
// - ชิ้นส่วนล้นจอแนวนอน · ช่องกรอก < 16px · กล่องโต้ตอบล้น/เลื่อนแนวนอน · ปุ่มท้ายหน้าถูกแถบเมนูล่างบัง
const { chromium, devices } = require("playwright");
const fs = require("fs");
const B = "http://localhost:3000/sis";
const SHOT = process.env.SHOT_DIR;
const STATIC = ["/", "/attendance", "/attendance/subject", "/audit", "/calendar", "/care", "/classrooms", "/grades", "/grades/import", "/library", "/manual", "/nutrition", "/reports", "/research", "/sar", "/saraban", "/saraban?f=todo", "/saraban/memo/new", "/saraban/new", "/saraban/out", "/saraban/register", "/saraban/settings", "/saraban/stats", "/settings", "/staff", "/students", "/students/import", "/students/numbers", "/students/promote", "/tasks", "/tasks/new", "/work", "/work/import", "/work/new", "/work/new?kind=teaching_media", "/work/new?kind=research", "/work/requests", "/worklog", "/work?t=track", "/work?t=stats", "/work?t=queue", "/work?t=library", "/privacy", "/training", "/training?t=queue", "/training?t=people", "/training?t=mine", "/training/new", "/training/import", "/supervision", "/supervision?t=overview", "/supervision?t=mine", "/supervision?t=assigned", "/supervision?t=manage&s=all", "/supervision/new", "/supervision/settings", "/supervision/report", "/supervision/report?p=2569", "/supervision/import", "/achievements", "/achievements/new", "/achievements/report", "/achievements/summary", "/calendar/checkin", "/calendar/report", "/contract-eval", "/contract-eval/settings", "/pa", "/pa?t=evaluate", "/pa?t=manage", "/pa/import", "/pa/settings", "/plc", "/plc/new", "/plc/import", "/report-cards", "/report-cards/import", "/salary", "/salary/manage", "/salary/manage/bases", "/salary/manage/import"];
const DYN = [/\/students\/[0-9a-f-]{8,}$/, /\/staff\/[0-9a-f-]{8,}$/, /\/saraban\/book\/[0-9a-f-]+$/, /\/tasks\/[0-9a-f-]+$/, /\/work\/[0-9a-f-]{8,}$/, /\/care\/eq\/[0-9a-f-]+/, /\/care\/sdq\/[0-9a-f-]+/, /\/care\/visit\/[0-9a-f-]+/, /\/research\/[0-9a-f-]{8,}$/, /\/tasks\/[0-9a-f-]+\/edit$/, /\/work\/[0-9a-f-]{8,}\/edit$/, /\/grades\/[^/]+$/, /\/attendance\/[^/]+$/, /\/training\/person\/[0-9a-f-]{8,}/, /\/training\/[0-9a-f-]{8,}\/edit$/, /\/supervision\/[0-9a-f-]{8,}$/, /\/supervision\/[0-9a-f-]{8,}\/evaluate$/, /\/supervision\/[0-9a-f-]{8,}\/print$/, /\/supervision\/[0-9a-f-]{8,}\/edit$/, /\/achievements\/[0-9a-f-]{8,}$/, /\/achievements\/portfolio\/[0-9a-f-]{8,}$/, /\/calendar\/[0-9a-f-]{8,}$/, /\/plc\/[0-9a-f-]{8,}$/, /\/report-cards\/[^/]+$/, /\/report-cards\/[^/]+\/[0-9a-f-]{8,}$/, /\/salary\/manage\/[0-9a-f-]{8,}$/, /\/pa\/evaluate\/\d+\/[0-9a-f-]{8,}$/, /\/pa\/result\/\d+\/[0-9a-f-]{8,}$/, /\/contract-eval\/(self|result|score)\/[^?]+$/];
const OPEN = /เพิ่ม|^\+|แก้ไข|QR|ตั้งค่า|ย้าย|เปลี่ยน|กำหนด|เกษียน|มอบหมาย|ขอเลข|ตัวกรอง|กรอง|รายละเอียด|เลือก/;
const SKIP = /ลบ|ยืนยัน|อนุมัติ|ส่งคืน|ออกจาก|ยกเลิก|^ส่ง|บันทึก$|ลงนาม|เสร็จ|ปิดงาน|นำเข้า/;

function measure(root) {
  const vw = window.innerWidth; const out = [];
  const r0 = root ? root.getBoundingClientRect() : { left: 0, right: vw };
  const clipped = (el) => {
    for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
      if (p === document.body || p === document.documentElement) return false;
      const o = getComputedStyle(p).overflowX;
      if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return true;
    }
    return false;
  };
  for (const el of (root || document.body).querySelectorAll("*")) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    if (!root && getComputedStyle(el).position === "fixed") continue;
    if ((r.right > Math.min(vw, r0.right) + 1 || r.left < Math.max(0, r0.left) - 1) && !clipped(el)) {
      const cls = typeof el.className === "string" ? "." + el.className.split(/\s+/).slice(0, 4).join(".") : "";
      out.push(`${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${cls} [${Math.round(r.left)}..${Math.round(r.right)}] "${(el.innerText || el.value || "").trim().slice(0, 30)}"`);
    }
  }
  const small = [...(root || document).querySelectorAll("input,select,textarea")]
    .filter((e) => !["checkbox", "radio", "range", "file", "hidden"].includes(e.type))
    .map((e) => [e.id || e.name || e.type, parseFloat(getComputedStyle(e).fontSize)]).filter(([, f]) => f < 16);
  return { over: out.slice(-4), n: out.length, small: small.slice(0, 4) };
}

// ปุ่ม/ลิงก์ท้ายหน้าที่ถูกแถบเมนูล่าง (position: fixed) บัง เมื่อเลื่อนลงสุด
function covered() {
  window.scrollTo(0, document.documentElement.scrollHeight);
  const bad = [];
  const els = [...document.querySelectorAll("main a, main button, main input, main select, main textarea")].filter((e) => {
    const r = e.getBoundingClientRect(); return r.width && r.height && r.bottom > 0 && r.top < window.innerHeight;
  });
  for (const e of els) {
    const r = e.getBoundingClientRect();
    const x = Math.min(window.innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(window.innerHeight - 1, r.top + r.height / 2);
    // อยู่นอกกรอบของกล่องเลื่อนภายใน (เช่นรายชื่อที่เลื่อนในกล่อง) = ถูกกล่องนั้นซ่อน ไม่ใช่ถูกแถบเมนูบัง
    let hidden = false;
    for (let q = e.parentElement; q && q !== document.body; q = q.parentElement) {
      if (!["auto", "scroll", "hidden", "clip"].includes(getComputedStyle(q).overflowY)) continue;
      const qr = q.getBoundingClientRect(); if (y < qr.top || y > qr.bottom) { hidden = true; break; }
    }
    if (hidden) continue;
    const hit = document.elementFromPoint(x, y);
    if (hit && !e.contains(hit) && !hit.contains(e)) {
      let f = hit; while (f && f !== document.body && getComputedStyle(f).position !== "fixed") f = f.parentElement;
      if (f && f !== document.body) bad.push(`"${(e.innerText || e.getAttribute("aria-label") || e.id || e.tagName).trim().slice(0, 24)}"`);
    }
  }
  window.scrollTo(0, 0);
  return bad.slice(0, 4);
}

(async () => {
  const b = await chromium.launch();
  const report = [];
  const DEV = [["SE", devices["iPhone SE"]], ["390", devices["iPhone 13"]], ["land", devices["iPhone 13 landscape"]], ["iPad", devices["iPad Mini"]]];
  const USERS = ["admin.test", "director.test", "teacher.test", "krusomjai", "head.test"];
  for (const [dn, dev] of DEV) for (const user of USERS) {
    if (dn !== "SE" && !["admin.test", "teacher.test"].includes(user)) continue;
    if (process.env.ONLY_DEV && dn !== process.env.ONLY_DEV) continue;
    const ctx = await b.newContext({ ...dev, serviceWorkers: "block" });
    const p = await ctx.newPage();
    p.on("dialog", (d) => d.dismiss());
    await p.goto(B + "/login"); await p.fill("#username", user); await p.fill("#password", "pass1234");
    await p.click("button[type=submit]");
    try { await p.waitForURL((u) => !u.pathname.startsWith("/sis/login"), { timeout: 15000 }); } catch { report.push(`${dn} ${user}: เข้าสู่ระบบไม่ได้`); await ctx.close(); continue; }
    // ใช้ A− (ขนาดเล็กสุด) ครึ่งหนึ่งของรอบ เพื่อจับช่องกรอกเล็ก
    if (user === "teacher.test" || user === "krusomjai") await p.evaluate(() => localStorage.setItem("tsr-font-scale", "0.9"));
    const dyn = new Set(); const seen = new Set(); let shots = 0;
    const visit = async (path) => {
      if (seen.has(path)) return; seen.add(path);
      try { await p.goto(B + path, { waitUntil: "networkidle", timeout: 20000 }); } catch { report.push(`${dn} ${user} ${path}: โหลดไม่ได้`); return; }
      if (path !== "/" && !p.url().includes(path.split("?")[0])) return;
      await p.keyboard.press("Escape").catch(() => {});
      const hrefs = await p.$$eval("a[href]", (as) => as.map((a) => new URL(a.href, location.href).pathname.replace(/^\/sis/, "")));
      for (const h of hrefs) for (const re of DYN) if (re.test(h) && ![...dyn].some((x) => re.test(x))) dyn.add(h);
      const m = await p.evaluate(measure, null);
      const cov = await p.evaluate(covered);
      if (m.n || m.small.length || cov.length) report.push(`${dn} ${user} ${path}: ล้น ${m.n} ${m.over.join(" | ")}${m.small.length ? " · ตัวอักษรเล็ก " + JSON.stringify(m.small) : ""}${cov.length ? " · ถูกแถบล่างบัง " + cov.join(",") : ""}`);
      if (SHOT && dn === "SE" && user === "admin.test") await p.screenshot({ path: `${SHOT}/${String(++shots).padStart(2, "0")}-${path.replace(/[/?=&]/g, "_").slice(0, 40)}.png` });
      const btns = await p.$$("main button:visible, main summary:visible");
      let tried = 0;
      for (const bt of btns) {
        if (tried >= 10) break;
        const t = ((await bt.innerText().catch(() => "")) || (await bt.getAttribute("aria-label").catch(() => "")) || "").trim();
        if (!OPEN.test(t) || SKIP.test(t)) continue;
        tried++;
        await bt.click({ timeout: 3000 }).catch(() => {});
        await p.waitForTimeout(350);
        const dlg = await p.$("dialog[open]");
        if (dlg) {
          const dm = await dlg.evaluate((d, src) => {
            const f = new Function("return " + src)();
            const r = f(d);
            r.sw = d.scrollWidth > d.clientWidth + 1 || [...d.querySelectorAll("*")].some((e) => e.scrollWidth > e.clientWidth + 1 && ["auto", "scroll"].includes(getComputedStyle(e).overflowX) && !e.classList.contains("table-wrap"));
            const rr = d.getBoundingClientRect(); r.fits = rr.left >= 0 && rr.right <= window.innerWidth;
            return r;
          }, measure.toString());
          if (dm.n || dm.sw || dm.small.length || !dm.fits) report.push(`${dn} ${user} ${path} [กล่อง "${t.slice(0, 20)}"]: ล้น ${dm.n} เลื่อนแนวนอน=${dm.sw} พอดีจอ=${dm.fits} ${dm.over.join(" | ")}${dm.small.length ? " · ตัวอักษรเล็ก " + JSON.stringify(dm.small) : ""}`);
          await p.keyboard.press("Escape"); await p.waitForTimeout(150);
        } else {
          // เมนู/แผงที่เปิดในหน้า (ไม่ใช่ dialog) ก็อาจล้น
          const m2 = await p.evaluate(measure, null);
          if (m2.n > m.n || m2.small.length > m.small.length) report.push(`${dn} ${user} ${path} [หลังกด "${t.slice(0, 20)}"]: ล้น ${m2.n} ${m2.over.join(" | ")}${m2.small.length ? " · ตัวอักษรเล็ก " + JSON.stringify(m2.small) : ""}`);
        }
        if (!p.url().includes(path.split("?")[0])) { await p.goto(B + path).catch(() => {}); break; }
      }
    };
    for (const s of STATIC) await visit(s);
    for (const d of [...dyn]) await visit(d);
    console.log(`${dn} ${user}: ตรวจ ${seen.size} หน้า (หน้าเฉพาะรายการ ${dyn.size})`);
    await ctx.close();
  }
  fs.writeFileSync((SHOT || ".") + "/report.txt", report.join("\n"));
  console.log(report.length ? report.join("\n") : "ไม่พบปัญหา");
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
