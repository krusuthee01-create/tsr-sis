# คลังแผน/บันทึกหลังสอน + แดชบอร์ดสารสนเทศ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ทำหน้าคลังแผนและบันทึกหลังสอนสำหรับบุคลากร (`/work/library`) และหน้าแดชบอร์ดสาธารณะ (`/lesson-stats`) จากข้อมูลส่งงานเดิม

**Architecture:**
- ใช้ฟังก์ชัน Postgres แบบ security definer 2 ตัว:
  - `lesson_stats` ให้สิทธิ์ anon ส่งออกเฉพาะตัวเลขรวม
  - `lesson_library` สำหรับบุคลากร คืนรายการงานที่อนุมัติแล้ว
- ขยายสิทธิ์อ่าน `work_files` ให้บุคลากรเปิดไฟล์ของงานที่อนุมัติแล้วผ่าน route ไฟล์เดิม
- หน้าเว็บเป็น Next.js server component อ่านจาก RPC ส่วนตัวกรองทำฝั่ง client

**Tech Stack:** Next.js 15 (basePath /sis), Supabase/Postgres RLS, Tailwind v4, node:test, Playwright (e2e `.cjs`)

**Spec:** `docs/superpowers/specs/2026-12-27-lesson-library-design.md`

**รูปแบบหน้าแดชบอร์ด:** แบบ ข. "ชั้นวางแผน" + ตารางสรุปของแบบ ก. ต้นแบบอยู่ที่ scratchpad `dash/b.html` และ `dash/a.html`
- แถบหัวสีกรมท่า `#172E6E` ตัวเลขใหญ่ 3 ค่า และตัวเลือกช่วงเวลา
- ชั้นวาง: แต่ละกลุ่มสาระมี 2 แถวช่อง คือแผน (สีกรมท่า `#1E3A8A`) และบันทึก (สีชมพู `#DB2777`) โดย 1 ช่องเท่ากับ 1 รายการ
- แถวตัวเลขตามระดับชั้น ตารางสรุปกลุ่มสาระ (จำนวนและร้อยละ) และส่วนแชร์ (QR, คัดลอกลิงก์, พิมพ์)

## Global Constraints
- ข้อความทั้งหมดเป็นภาษาไทย
- ข้อมูลทดสอบเป็นข้อมูลปลอมเท่านั้น (`@example.com` และชื่อปลอม)
- แดชบอร์ดไม่มีชื่อครู ชื่อแผน หรือไฟล์ แม้จะเรียก RPC ตรง
- นับเฉพาะ `status='approved'` และ kind `lesson_plan` / `post_teaching`
- ร้อยละ = จำนวนของกลุ่มสาระ ÷ ทั้งหมดของประเภทเดียวกันในช่วงที่เลือก แสดงทศนิยม 1 ตำแหน่ง
- migration ไฟล์ `supabase/migrations/0048_lesson_library.sql` ต้องผ่าน `psql -1` และลงฐานจริงหลังผู้ใช้ยืนยันเท่านั้น
- มือถือ 390px ต้องไม่มีการเลื่อนซ้าย-ขวา
- commit มี trailer ตามที่กำหนด และ push ไป main

## Review Focus
1. **ปีที่ไม่มีข้อมูล หรือยังไม่มีงานอนุมัติเลย:** แดชบอร์ดแสดง 0 ไม่ล้ม และไม่หารศูนย์ (ทดสอบใน Task 2 และ Task 1)
2. **งานที่ไม่มีกลุ่มสาระหรือระดับชั้น (null):** นับใน "ไม่ระบุ" ยอดรวมต้องตรงกับผลรวมของแถว (ทดสอบใน Task 1)
3. **ไฟล์ของงานที่ถูกส่งคืนหลังจากเคยอนุมัติ:** ครูคนอื่นต้องเปิดไม่ได้แล้ว (ทดสอบใน Task 1)
4. **anon เรียก `lesson_library` หรืออ่าน `work_files` ตรง:** ต้องถูกปฏิเสธ หรือได้ผลว่าง (ทดสอบใน Task 1)
5. **ค่า p_term ผิดรูป เช่น 3:** ฟังก์ชันคืนข้อผิดพลาด ไม่คืนข้อมูลแปลก ๆ (ทดสอบใน Task 1)

---

### Task 1: ฐานข้อมูล (migration 0048 + SQL test)

**Files:**
- Create: `supabase/migrations/0048_lesson_library.sql`
- Test: `tests/sql/lesson_library_test.sql`

**Interfaces:**
- Produces: `lesson_stats(p_year int default null, p_term int default null) returns jsonb`
  - `p_year` null หมายถึงปีล่าสุดที่มีงานอนุมัติ
  - `p_term` null หมายถึงทั้งปี ต้องเป็น 1 หรือ 2 ถ้าไม่ใช่ให้ raise
  - รูปผลลัพธ์:
    ```
    {year, term, plan, rec, teachers,
     areas:[{name, plan, rec}], grades:[{name, plan, rec}],
     periods:[{year, term}], updated_at}
    ```
  - name ที่เป็น null ให้คืนเป็น 'ไม่ระบุ'
  - grant execute ให้ anon และ authenticated
- Produces: `lesson_library(p_year int default null, p_term int default null) returns jsonb`
  - คืน array ของ `{id, kind, year, term, learning_area, subject_code, title, grade_label, staff_id, staff_name, reviewed_at, files:[{id, name}]}` เฉพาะงานที่อนุมัติแล้ว
  - ถ้า `not is_staff()` ให้ raise insufficient_privilege
  - revoke จาก anon
  - ช่วงเวลาที่มีข้อมูลดึงจาก `lesson_stats(...)->'periods'`
- Produces: `lesson_file_shared(p_submission uuid) returns boolean` แบบ security definer และ stable
- Produces: policy `work_files_read` เดิม เพิ่มเงื่อนไข `or ((select public.is_staff()) and public.lesson_file_shared(submission_id))`

- [ ] **Step 1: เขียน SQL test**
  - ข้อมูล: ครู 2 คน (teach1@, teach2@example.com) งานอนุมัติ 3 รายการ (แผน 2 บันทึก 1) งานร่าง 1 และงาน research ที่อนุมัติแล้ว 1 แต่ละรายการมีไฟล์
  - ตรวจ:
    - anon: `lesson_stats()->>'plan' = '2'` และ `rec = '1'` และ `teachers = '2'` (ถ้าแผนมาจากครูคนละคน)
    - ผลลัพธ์ไม่มีคำว่า `example.com` และไม่มีชื่อแผนปลอม
    - anon เรียก `lesson_library()` แล้ว error
    - teach2 เรียก `lesson_library()` เห็นงานของ teach1 ที่อนุมัติแล้ว 3 รายการ และไม่เห็นงานร่าง
    - teach2 select `work_files` เห็นไฟล์ของงานที่อนุมัติแล้ว ไม่เห็นไฟล์ของงานร่างหรือ research
    - หลังเปลี่ยนงานหนึ่งเป็น `returned` แล้ว teach2 ไม่เห็นไฟล์นั้น
    - `lesson_stats(2569, 3)` raise
    - ยอดรวม `plan` เท่ากับผลรวมของ `areas[].plan`
    - ปีที่ไม่มีข้อมูลได้ `plan = 0`
- [ ] **Step 2:** รัน `bash tests/sql/run.sh -h /var/tmp/tsr-pg -p 54329 -U postgres` ผลที่คาด: FAIL ที่ lesson_library_test (function does not exist)
- [ ] **Step 3:** เขียน migration
  - ใช้ `drop policy if exists` แล้ว create ใหม่ โดยคงเงื่อนไขเดิมจาก 0046
- [ ] **Step 4:** รันชุดทดสอบ SQL ทั้งหมดให้ผ่าน แล้วรัน `psql -1 -f` บนฐานที่สร้างถึง 0047 ผลที่คาด: ไม่มี ERROR
- [ ] **Step 5:** commit

### Task 2: lib คำนวณร้อยละ (`src/lib/lesson-stats.ts`)

**Files:**
- Create: `src/lib/lesson-stats.ts`
- Test: `tests/lesson-stats.test.ts`

**Interfaces:**
- Produces:
  - `type LessonStats` ตรงกับ jsonb ของ Task 1
  - `shareRows(stats: LessonStats): { name: string; plan: number; rec: number; planPct: number; recPct: number }[]` เรียงจาก plan มากไปน้อย แล้วตามชื่อ โดย "ไม่ระบุ" อยู่ท้ายสุด
  - `pct(n: number, total: number): number` ปัดทศนิยม 1 ตำแหน่ง total = 0 ให้คืน 0
  - `formatPct(n: number): string` เช่น "12.6%"
  - `periodLabel(year: number, term: number | null): string` เช่น "ทั้งปีการศึกษา 2569" หรือ "ภาคเรียนที่ 1/2569"

- [ ] **Step 1:** เขียนเทส
  - `pct(52, 414) === 12.6`
  - `pct(0, 0) === 0`
  - `formatPct(12.6) === "12.6%"`
  - `formatPct(5) === "5.0%"`
  - `shareRows` เรียงถูก และ "ไม่ระบุ" อยู่ท้าย
  - `periodLabel(2569, null) === "ทั้งปีการศึกษา 2569"`
  - `periodLabel(2569, 1) === "ภาคเรียนที่ 1/2569"`
- [ ] **Step 2:** รัน `npm test` ผลที่คาด: FAIL (cannot find module)
- [ ] **Step 3:** เขียนโค้ด
- [ ] **Step 4:** รัน `npm test` ผลที่คาด: PASS ทั้งหมด
- [ ] **Step 5:** commit

### Task 3: หน้าแดชบอร์ดสาธารณะ `/lesson-stats`

**Files:**
- Create: `src/app/lesson-stats/page.tsx`
  - server component อ่าน searchParams `y` และ `t` แล้วเรียก `sb.rpc("lesson_stats", …)`
  - ใช้ `PublicHeader` และ `PublicFooter` จาก `src/app/research/public-shell.tsx`
- Create: `src/app/lesson-stats/stats-view.tsx` แสดงหน้าตามแบบ ข. + ตาราง ก.
  - ตัวเลือกช่วงเวลาเป็นลิงก์ `?y=&t=` จึงใช้ได้โดยไม่ต้องมี JS
- Create: `src/app/lesson-stats/share-box.tsx` (client) ทำ QR และปุ่มคัดลอกลิงก์
  - ใช้ไลบรารี QR ที่โปรเจกต์มีอยู่แล้ว (ค้นด้วย grep หา `qrcode`)
  - ปุ่มพิมพ์เรียก `window.print()`
- Modify: `src/lib/supabase/middleware.ts` เพิ่ม `"/lesson-stats"` ใน PUBLIC_PATHS
- Modify: `src/app/library/library-view.tsx` เพิ่มลิงก์ "สารสนเทศแผนการสอน"
- Test: `tests/e2e/lesson-stats.cjs`
  - ไม่ล็อกอินแล้วเปิดได้ เห็น h1 "แผนการจัดการเรียนรู้และบันทึกหลังสอน"
  - เห็นตัวเลขแผนตรงกับ RPC
  - ที่ 390px `scrollWidth - innerWidth === 0`
  - กด "ภาคเรียน 1" แล้ว URL มี `t=1`

**Interfaces:** Consumes `shareRows`, `pct`, `formatPct`, `periodLabel` และ `LessonStats` จาก Task 2

- [ ] **Step 1:** เขียน e2e
- [ ] **Step 2:** สร้างหน้า ช่องในชั้นวางเป็น `<i>` ที่มี `aria-hidden` และแต่ละแถวมี `aria-label` สรุปตัวเลข
  - สไตล์พิมพ์: ซ่อน header และส่วนแชร์
- [ ] **Step 3:** รัน `npx tsc --noEmit` และ `npx eslint src/app/lesson-stats` ผลที่คาด: ไม่มีข้อผิดพลาด
- [ ] **Step 4:** commit

### Task 4: คลังสำหรับบุคลากร `/work/library`

**Files:**
- Create: `src/app/(app)/work/library/page.tsx`
  - server component ตรวจว่าเป็นบุคลากรที่อนุมัติแล้ว (ใช้แบบเดียวกับหน้า work อื่น) แล้วเรียก `lesson_library`
- Create: `src/app/(app)/work/library/library-browser.tsx` (client)
  - แท็บแผน/บันทึกพร้อมจำนวน
  - ค้นหาจาก title และ subject_code
  - ตัวกรองกลุ่มสาระ ระดับชั้น และครู
  - แถบจำนวนตามกลุ่มสาระที่กดเพื่อกรองได้
  - รายการแสดงชื่อแผน วิชา ชั้น ครูพร้อม `StaffAvatar` วันที่อนุมัติ และลิงก์ไฟล์ `/work/api/file/{id}`
  - ตัวกรองบนมือถือพับเก็บได้
  - แสดงทีละ 50 รายการ มีปุ่ม "แสดงเพิ่ม"
- Modify: `src/components/nav-items.ts`
  - เพิ่มเมนู `{ href: "/work/library", label: "คลังแผนและบันทึกหลังสอน", icon: "library", … }` ต่อจาก `/work`
  - ให้บุคลากรทุกคนเห็น
- Modify: `src/lib/help.ts` เพิ่มหัวข้อคู่มือของหน้านี้และของแดชบอร์ด
- Test: `tests/e2e/lesson-library.cjs` เข้าสู่ระบบเป็นครูปลอม เปิดหน้า เลือกกลุ่มสาระแล้วจำนวนรายการลดลง และลิงก์ไฟล์มี `/work/api/file/`

**Interfaces:** Consumes `lesson_library` จาก Task 1 และ `WORK_KINDS` / `LEARNING_AREAS` จาก `src/lib/work.ts`

- [ ] **Step 1:** เขียน e2e
- [ ] **Step 2:** สร้างหน้าและเมนู
- [ ] **Step 3:** รัน tsc, eslint, `npm test` และ `npx next build` ผลที่คาด: ผ่านทั้งหมด และมี BUILD_OK
- [ ] **Step 4:** commit แล้ว push

### Task 5: ลงฐานข้อมูลจริง (หลังผู้ใช้ยืนยัน)
- [ ] ขอให้ผู้ใช้ยืนยันก่อนลง 0048
- [ ] ลงด้วย `apply_migration`
- [ ] ตรวจด้วยตัวเลขรวม: เรียก `lesson_stats()` แล้วยอดแผนตรงกับ count ของงานที่อนุมัติแล้ว ตรวจว่ามี policy และ anon เรียก `lesson_library` ไม่ได้
- [ ] แจ้งผู้ใช้รัน update-server.sh

> e2e ต้องใช้ stack ในเครื่อง (postgrest/auth) ซึ่งตอนนี้ไม่มี ถ้ายังติดตั้งไม่ได้ ให้ตรวจหน้า `/lesson-stats` ด้วยการ render จากข้อมูลปลอม แล้วรายงานตามจริงว่า e2e ยังไม่ได้รัน
