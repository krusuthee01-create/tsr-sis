# สิ่งที่ส่งมาด้วย (Saraban attachments) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** หนังสือรับมีเมนู "สิ่งที่ส่งมาด้วย": แนบไฟล์ประกอบ (คำสั่ง แบบฟอร์ม ภาพ ฯลฯ) ได้หลายไฟล์ ทั้งตอนลงรับและภายหลังในหน้าหนังสือ และผู้มีสิทธิ์เห็นหนังสือเปิด/ดาวน์โหลดได้

**Architecture:** ฐานข้อมูลรองรับอยู่แล้ว (`saraban_files.kind = 'attachment'`, `saraban_can_upload(book,'attachment')` = ผอ./ธุรการ ทุกสถานะ + ผู้เขียนบันทึกข้อความขณะลงรับ, `saraban_add_file` ให้เลขรุ่นแยกตามชนิด, การย้ายเข้าแฟ้มจัดเก็บย้ายทุกไฟล์ของเล่ม) — **ไม่มี migration**. งานนี้คือ (1) ให้ทางอัปโหลด/เปิดไฟล์รับชนิดไฟล์อื่นนอกจาก PDF เฉพาะ `attachment` (2) ส่วน UI ในหน้าหนังสือและหน้าลงรับ

**Tech Stack:** Next.js 15 (App Router, basePath `/sis`), Supabase (RLS + RPC), Google Drive resumable upload, Playwright E2E, `node --test`

**Spec:** คำขอผู้ใช้ 3 ธ.ค. 2569 — "เพิ่มระบบหนังสือรับ ให้มีเมนูเพิ่มไฟล์ที่ส่งมาด้วย (เช่นคำสั่ง หรือเอกสารอื่นๆ)" ส่วนที่คำขอไม่ได้ระบุ ตัดสินใจไว้ใน Global Constraints (ผู้ใช้ตรวจแผนนี้ก่อนลงมือ)

## Global Constraints

- ชื่อเมนู/หัวข้อ: **"สิ่งที่ส่งมาด้วย"** (ตรง `FILE_KIND_LABEL.attachment`), ปุ่ม: **"เพิ่มไฟล์ที่ส่งมาด้วย"**
- ชนิดไฟล์ที่รับ (ตามนามสกุล ไม่สนตัวพิมพ์): `pdf` `jpg` `jpeg` `png` `doc` `docx` `xls` `xlsx` — อย่างอื่นปฏิเสธทั้งฝั่งเบราว์เซอร์และเซิร์ฟเวอร์ ข้อความ: `รองรับเฉพาะ PDF รูปภาพ (JPG/PNG) Word และ Excel`
- ไฟล์ละไม่เกิน `MAX_UPLOAD_BYTES` (30 MB, มีอยู่แล้ว) · เลือกได้ครั้งละไม่เกิน **10 ไฟล์**
- ไฟล์ต้นฉบับ/ฉบับประทับตรา (`original`/`stamped`) ยังรับเฉพาะ PDF เหมือนเดิม — ห้ามเปลี่ยนพฤติกรรม
- ผู้เพิ่มได้ = ตาม `saraban_can_upload(p_book, 'attachment')` เท่านั้น (ไม่แก้ฟังก์ชันนี้) · ผู้เห็น = ตาม RLS ของ `saraban_files` (`can_view_book`) เดิม
- ไม่มีการลบไฟล์ที่ส่งมาด้วยในงานนี้ (ระเบียบสารบรรณเก็บหลักฐาน; แนบผิดให้แนบไฟล์ใหม่ ชื่อชัดเจน)
- ไม่มี migration; ข้อความทุกจุดภาษาไทย; ปุ่ม/แตะ ≥ 44px

## Review Focus

1. **นามสกุลตัวใหญ่/ชื่อไฟล์ภาษาไทยมีวรรค** (`คำสั่ง ที่ 12.PDF`) → รับได้ เปิดได้ ชื่อดาวน์โหลดถูกต้อง — ทดสอบใน Task 1 และ E2E Task 4
2. **ไฟล์ชนิดไม่รองรับ / ไม่มีนามสกุล** (`.zip`, `.exe`, `README`) → ปฏิเสธก่อนอัปโหลด และเซิร์ฟเวอร์ตอบ 400 ถ้าเรียกตรง — Task 1, Task 2
3. **อัปโหลดหลายไฟล์แล้วบางไฟล์ล้มเหลว** (Drive ขัดข้องกลางทาง) → ไฟล์ที่สำเร็จคงอยู่ ไฟล์ที่ล้มเหลวแสดงชื่อพร้อมปุ่มลองใหม่ ไม่อัปโหลดซ้ำไฟล์ที่สำเร็จ — Task 3 (unit), Task 4 (E2E)
4. **หนังสือลับ**: ครูที่ไม่ได้รับมอบหมายเปิดไฟล์ที่ส่งมาด้วยไม่ได้ (404) — E2E Task 4
5. **ส่ง mime ปลอม**: เรียก upload-session ด้วย `kind:"original"` + mime Word หรือ `kind:"attachment"` + mime นอกรายการ → 400 — Task 2

---

### Task 1: ชนิดไฟล์ที่ส่งมาด้วย (ฟังก์ชันล้วน)

**Files:**
- Create: `src/lib/saraban/attachments.ts`
- Test: `tests/saraban.test.ts` (ต่อท้าย)

**Interfaces:**
- Produces:
  - `ATTACH_MAX_FILES = 10`
  - `ATTACH_ACCEPT: string` — ค่า `accept` ของ `<input type=file>`: `".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx"`
  - `attachmentMime(name: string): string | null` — mime ตามนามสกุล หรือ `null` ถ้าไม่รองรับ (`pdf→application/pdf`, `jpg/jpeg→image/jpeg`, `png→image/png`, `doc→application/msword`, `docx→application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `xls→application/vnd.ms-excel`, `xlsx→application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`)
  - `isAttachmentMime(mime: string): boolean`
  - `checkAttachments(files: { name: string; size: number }[]): { ok: true } | { ok: false; error: string }` — ตรวจจำนวน ≤ 10, ขนาด > 0 และ ≤ `MAX_UPLOAD_BYTES`, ชนิดรองรับ; ข้อความผิดพลาดระบุชื่อไฟล์แรกที่ผิด
  - `fileHeaders(name: string): { contentType: string; disposition: "inline" | "attachment" }` — ชนิดจาก `attachmentMime` (ไม่รู้จัก → `application/pdf` เพื่อคงพฤติกรรมเดิมของไฟล์หลัก); `inline` สำหรับ pdf/jpg/png, `attachment` สำหรับ Word/Excel

- [ ] **Step 1: เขียนเทสที่ล้มก่อน** ต่อท้าย `tests/saraban.test.ts`:

```ts
import { attachmentMime, checkAttachments, fileHeaders, isAttachmentMime, ATTACH_MAX_FILES } from "../src/lib/saraban/attachments.ts";

test("attachmentMime: นามสกุลตัวใหญ่/ชื่อไทยมีวรรค และชนิดที่ไม่รองรับ", () => {
  assert.equal(attachmentMime("คำสั่ง ที่ 12.PDF"), "application/pdf");
  assert.equal(attachmentMime("แบบรายงาน.xlsx"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.equal(attachmentMime("ภาพ.JPeG"), "image/jpeg");
  assert.equal(attachmentMime("ไฟล์.zip"), null);
  assert.equal(attachmentMime("README"), null);
  assert.equal(attachmentMime("x.pdf.exe"), null);
  assert.equal(isAttachmentMime("application/msword"), true);
  assert.equal(isAttachmentMime("application/zip"), false);
});

test("checkAttachments: จำนวน ขนาด ชนิด", () => {
  assert.deepEqual(checkAttachments([{ name: "a.pdf", size: 10 }]), { ok: true });
  const many = Array.from({ length: ATTACH_MAX_FILES + 1 }, (_, i) => ({ name: `${i}.pdf`, size: 1 }));
  assert.equal(checkAttachments(many).ok, false);
  const bad = checkAttachments([{ name: "a.pdf", size: 1 }, { name: "โปรแกรม.exe", size: 1 }]);
  assert.ok(!bad.ok && bad.error.includes("โปรแกรม.exe"));
  assert.equal(checkAttachments([{ name: "ว่าง.pdf", size: 0 }]).ok, false);
  assert.equal(checkAttachments([{ name: "ใหญ่.pdf", size: 31 * 1024 * 1024 }]).ok, false);
});

test("fileHeaders: PDF/ภาพเปิดในเบราว์เซอร์ Word/Excel ดาวน์โหลด ไม่รู้จัก = PDF เดิม", () => {
  assert.deepEqual(fileHeaders("รับ 0001-2569 หนังสือ.pdf"), { contentType: "application/pdf", disposition: "inline" });
  assert.deepEqual(fileHeaders("ภาพ.png"), { contentType: "image/png", disposition: "inline" });
  assert.deepEqual(fileHeaders("แบบฟอร์ม.docx").disposition, "attachment");
  assert.deepEqual(fileHeaders("ไม่มีนามสกุล"), { contentType: "application/pdf", disposition: "inline" });
});
```

- [ ] **Step 2: รันให้ล้ม** — `node --test tests/*.test.ts` → FAIL (`Cannot find module .../attachments.ts`)
- [ ] **Step 3: เขียน `src/lib/saraban/attachments.ts`** ตาม Interfaces (import `MAX_UPLOAD_BYTES` จาก `./types.ts`; นามสกุล = ส่วนหลัง `.` สุดท้าย ตัวพิมพ์เล็ก)
- [ ] **Step 4: รันให้ผ่าน** — `node --test tests/*.test.ts` → `# fail 0`
- [ ] **Step 5: Commit** — `git commit -m "สารบรรณ: ชนิดไฟล์ที่ส่งมาด้วย (PDF ภาพ Word Excel)"`

### Task 2: เซิร์ฟเวอร์รับ/ส่งไฟล์ชนิดอื่นเฉพาะสิ่งที่ส่งมาด้วย

**Files:**
- Modify: `src/lib/saraban/drive.ts` — `createUploadSession` opts `mime: string` (เดิม literal `"application/pdf"`)
- Modify: `src/app/(app)/saraban/api/upload-session/route.ts`
- Modify: `src/app/(app)/saraban/api/file/[id]/route.ts`
- Test: `tests/e2e/saraban-attach.cjs` (สร้างใน Task 4; ขั้นทดสอบ API ของ task นี้อยู่ในไฟล์นั้น)

**Interfaces:**
- Consumes: `attachmentMime`, `isAttachmentMime`, `fileHeaders` (Task 1)
- Produces:
  - `POST /saraban/api/upload-session` body เพิ่ม `mime?: string` — `kind === "attachment"`: ต้อง `isAttachmentMime(mime)` และ `attachmentMime(name) === mime`; ชนิดอื่น: `mime` ไม่ส่งหรือเป็น `application/pdf` เท่านั้น; ผิด → 400 `{ error: "ชนิดไฟล์ไม่รองรับ" }`
  - `GET /saraban/api/file/[id]` — `Content-Type`/`Content-Disposition` จาก `fileHeaders(file.name)` (ชื่อไฟล์ยังเข้ารหัส `filename*=UTF-8''…` เหมือนเดิม)

- [ ] **Step 1:** แก้ `createUploadSession` ให้รับ `mime: string` ส่งต่อไป `X-Upload-Content-Type` และ `mimeType` (ไม่เปลี่ยนอย่างอื่น)
- [ ] **Step 2:** upload-session: อ่าน `body.mime`, ตรวจตามกฎใน Interfaces ก่อนตรวจสิทธิ์, ส่ง mime ที่ผ่านการตรวจเข้า `createUploadSession`
- [ ] **Step 3:** file route: แทน header ตายตัวด้วย `fileHeaders(file.name)`
- [ ] **Step 4:** `npm run -s typecheck && npm run -s lint && node --test tests/*.test.ts` → ผ่าน และ E2E เดิม `saraban.cjs` ยังผ่าน (ไฟล์หลักยังเป็น PDF)
- [ ] **Step 5: Commit** — `git commit -m "สารบรรณ: อัปโหลด/เปิดไฟล์ที่ส่งมาด้วยชนิด PDF ภาพ Word Excel"`

### Task 3: อัปโหลดหลายไฟล์จากเบราว์เซอร์

**Files:**
- Modify: `src/app/(app)/saraban/upload.ts`
- Create: `src/lib/saraban/batch.ts` (ฟังก์ชันล้วนสำหรับรันทีละไฟล์ — ทดสอบด้วย node ได้)
- Test: `tests/saraban.test.ts`

**Interfaces:**
- Consumes: `attachmentMime` (Task 1); `POST /saraban/api/upload-session` + `mime` (Task 2); `finalizeUpload(bookId, "attachment", driveFileId)` (มีอยู่แล้ว)
- Produces:
  - `uploadPdf(bookId, kind, name, body)` คงเดิม (ภายในเรียก `uploadFile(..., "application/pdf")`)
  - `uploadFile(bookId: string, kind: FileKind, name: string, body: Blob, mime: string): Promise<string>` — PUT ด้วย `Content-Type: mime`
  - `runSequential<T>(items: T[], work: (item: T, index: number) => Promise<void>, onProgress?: (done: number, total: number) => void): Promise<{ failed: { item: T; error: string }[] }>` ใน `batch.ts` — ทำทีละรายการ ไม่หยุดเมื่อรายการหนึ่งล้ม, error = `err.message` หรือ `"ไม่ทราบสาเหตุ"`
  - `uploadAttachments(bookId: string, files: File[], onProgress?: (done: number, total: number) => void): Promise<{ failed: { file: File; error: string }[] }>` ใน `upload.ts` = `runSequential` + `uploadFile(bookId, "attachment", f.name, f, attachmentMime(f.name)!)`

- [ ] **Step 1: เทสที่ล้มก่อน** (`runSequential`):

```ts
import { runSequential } from "../src/lib/saraban/batch.ts";

test("runSequential: ทำครบทุกรายการ เก็บรายการที่ล้ม ไม่ทำซ้ำรายการที่สำเร็จ", async () => {
  const done: string[] = [];
  const progress: number[] = [];
  const r = await runSequential(["a", "b", "c"], async (x) => {
    if (x === "b") throw new Error("Drive ขัดข้อง");
    done.push(x);
  }, (d) => progress.push(d));
  assert.deepEqual(done, ["a", "c"]);
  assert.deepEqual(r.failed, [{ item: "b", error: "Drive ขัดข้อง" }]);
  assert.deepEqual(progress, [1, 2, 3]);
});
```

- [ ] **Step 2:** รันให้ล้ม → FAIL (module not found)
- [ ] **Step 3:** เขียน `batch.ts` และแก้ `upload.ts` ตาม Interfaces
- [ ] **Step 4:** `node --test tests/*.test.ts && npm run -s typecheck` → ผ่าน
- [ ] **Step 5: Commit** — `git commit -m "สารบรรณ: อัปโหลดไฟล์ที่ส่งมาด้วยทีละไฟล์ เก็บรายการที่ล้มเหลว"`

### Task 4: ส่วน "สิ่งที่ส่งมาด้วย" ในหน้าหนังสือ

**Files:**
- Create: `src/app/(app)/saraban/book/[id]/attachments-card.tsx`
- Modify: `src/app/(app)/saraban/book/[id]/page.tsx` — คำนวณ `canAttach` ด้วย `sb.rpc("saraban_can_upload", { p_book, p_kind: "attachment" })` ส่งเข้า `BookView`
- Modify: `src/app/(app)/saraban/book/[id]/book-view.tsx` — วาง `<AttachmentsCard>` ใต้การ์ด "ตัวหนังสือ"; รายการ "ไฟล์ทั้งหมด" เดิมกรองเหลือ `original`/`stamped`
- Test: Create `tests/e2e/saraban-attach.cjs`

**Interfaces:**
- Consumes: `uploadAttachments` (Task 3), `checkAttachments`, `ATTACH_ACCEPT`, `ATTACH_MAX_FILES` (Task 1), `detail.files` (มี `kind`, `name`, `size_bytes`, `created_at`, `id`)
- Produces: `AttachmentsCard({ bookId, files, canAttach }: { bookId: string; files: BookFile[]; canAttach: boolean })`

พฤติกรรม:
- หัวการ์ด "สิ่งที่ส่งมาด้วย (n)"; ไม่มีไฟล์และ `canAttach=false` → ไม่แสดงการ์ด; ไม่มีไฟล์และ `canAttach=true` → ข้อความ "ยังไม่มีไฟล์ที่ส่งมาด้วย"
- แต่ละไฟล์: ไอคอนตามชนิด (PDF/ภาพ/Word/Excel), ชื่อเป็นลิงก์ `withBase(/saraban/api/file/<id>)` เปิดแท็บใหม่, ขนาด + วันที่ (`formatThaiDateTime`)
- `canAttach`: ปุ่ม "เพิ่มไฟล์ที่ส่งมาด้วย" (`<input type=file multiple accept={ATTACH_ACCEPT}>`) → `checkAttachments` ไม่ผ่าน = toast error ไม่อัปโหลด; ผ่าน = แสดง "กำลังอัปโหลด d/n" → จบแล้ว `router.refresh()`; มีไฟล์ล้ม = รายการชื่อไฟล์ + สาเหตุ + ปุ่ม "ลองใหม่" (อัปโหลดเฉพาะไฟล์ที่ล้ม)

- [ ] **Step 1: E2E ที่ล้มก่อน** `tests/e2e/saraban-attach.cjs` (รูปแบบเดียวกับ `saraban-pages.cjs`; รันหลัง `saraban.cjs`): ธุรการลงรับหนังสือ PDF 1 ฉบับ → ในหน้าหนังสือกด "เพิ่มไฟล์ที่ส่งมาด้วย" เลือก `คำสั่ง ที่ 12.PDF`, `แบบรายงาน.xlsx`, `ภาพ.png` → ตรวจ:
  - การ์ดแสดง "สิ่งที่ส่งมาด้วย (3)" และชื่อทั้ง 3
  - SQL: `select count(*) from saraban_files where book_id=<id> and kind='attachment'` = `3`
  - `GET` ลิงก์ของ `.xlsx` ได้ `content-disposition` ขึ้นต้น `attachment;` และ `.PDF` ได้ `inline;`
  - เลือก `โปรแกรม.exe` → toast มีคำว่า `รองรับเฉพาะ` และจำนวนไฟล์ยังเป็น 3
  - `fetch` upload-session ตรงด้วย `{bookId, kind:"original", name:"x.docx", size:1, mime:"application/msword"}` → 400; `{kind:"attachment", name:"x.zip", mime:"application/zip"}` → 400
  - ลงรับหนังสือ**ลับ**แล้วแนบไฟล์ 1 ไฟล์ → `teacher2.test` GET ไฟล์นั้น → 404
  - ครูเห็นปุ่ม "เพิ่มไฟล์ที่ส่งมาด้วย"? → ไม่เห็น (`count() === 0`)
  - Drive ล้มกลางทาง: `page.route` ให้ PUT ไฟล์ที่ 2 ตอบ 500 ครั้งแรก → แสดงชื่อไฟล์ที่ล้ม + ปุ่ม "ลองใหม่" → กดแล้วสำเร็จ → รวม attachment ของเล่มนั้น = จำนวนไฟล์ที่เลือก (ไม่ซ้ำ)
- [ ] **Step 2:** รัน `node tests/e2e/saraban-attach.cjs` (local stack + `npm start`) → FAIL (ไม่พบปุ่ม)
- [ ] **Step 3:** เขียน `attachments-card.tsx` และแก้ `page.tsx`/`book-view.tsx` ตามพฤติกรรมข้างบน
- [ ] **Step 4:** รัน `saraban-attach.cjs` → `✅ ผ่าน`; รัน `saraban.cjs`, `saraban-pages.cjs`, `saraban-memo.cjs` → ผ่าน
- [ ] **Step 5: Commit** — `git commit -m "สารบรรณ: การ์ดสิ่งที่ส่งมาด้วยในหน้าหนังสือ + E2E"`

### Task 5: แนบสิ่งที่ส่งมาด้วยตอนลงรับ

**Files:**
- Modify: `src/app/(app)/saraban/new/register-form.tsx`
- Test: `tests/e2e/saraban-attach.cjs` (เพิ่มขั้น)

**Interfaces:**
- Consumes: `uploadAttachments`, `checkAttachments`, `ATTACH_ACCEPT` (Task 1, 3)

พฤติกรรม:
- ใต้การ์ด "1. ไฟล์หนังสือ" เพิ่มส่วน "สิ่งที่ส่งมาด้วย (ถ้ามี)": เลือกได้หลายไฟล์, แสดงรายการพร้อมปุ่มเอาออกทีละไฟล์ (`aria-label="เอา <ชื่อ> ออก"`), ตรวจด้วย `checkAttachments` ตอนเลือก
- หลัง `attachPdf` ของไฟล์หลักสำเร็จ (หรือไฟล์ถูกล็อก) → `uploadAttachments(res.id, files, …)` ขั้นตอนแสดง `ได้เลขรับ … · กำลังอัปโหลดสิ่งที่ส่งมาด้วย d/n`; มีไฟล์ล้ม → toast `ลงรับแล้ว แต่แนบสิ่งที่ส่งมาด้วยไม่สำเร็จ n ไฟล์ กรุณาเพิ่มอีกครั้งในหน้าหนังสือ` แล้วไปหน้าหนังสือตามเดิม (การลงรับไม่ล้มเพราะไฟล์แนบ)
- ไฟล์หลักอัปโหลดไม่สำเร็จ → ไม่อัปโหลดสิ่งที่ส่งมาด้วย (คงพฤติกรรม "แนบไฟล์อีกครั้ง" เดิม)

- [ ] **Step 1: เพิ่มขั้นใน E2E (ล้มก่อน):** ลงรับพร้อมเลือกสิ่งที่ส่งมาด้วย 2 ไฟล์ (`คำสั่ง.pdf`, `ภาพ.jpg`) แล้วเอาออก 1 ไฟล์ก่อนกดลงรับ → หน้าหนังสือแสดง "สิ่งที่ส่งมาด้วย (1)" และ SQL นับ `attachment` ของเล่มนั้น = `1`
- [ ] **Step 2:** รัน → FAIL
- [ ] **Step 3:** แก้ `register-form.tsx` ตามพฤติกรรม
- [ ] **Step 4:** รัน `saraban-attach.cjs` และ `saraban.cjs` → ผ่านทั้งคู่; `npm run -s typecheck && npm run -s lint && npm run -s build` → ผ่าน
- [ ] **Step 5: Commit** — `git commit -m "สารบรรณ: แนบสิ่งที่ส่งมาด้วยตอนลงรับ"`
