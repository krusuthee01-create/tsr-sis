# ระบบประเมินครูอัตราจ้าง — แผนพัฒนา

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ครูอัตราจ้างประเมินตนเอง → กรรมการ 3 คนให้คะแนน → ผอ. ประกาศผลพร้อมข้อเสนอการต่อสัญญา → ครูรับทราบ → พิมพ์ A4/Excel

**Architecture:** ตารางชุดใหม่ `ct_*` (migration 0045) อ่านผ่าน RLS เขียนผ่าน RPC security definer · หน้าใหม่ใต้ `src/app/(app)/contract-eval/` ต่อยอดรูปแบบ วPA (อัปโหลด Drive, push, พิมพ์ A4, ExportButton) · ตรรกะคะแนน/แบบฟอร์มอยู่ใน `src/lib/contract-eval.ts` ใช้ร่วมทั้งเซิร์ฟเวอร์และเบราว์เซอร์

**Tech Stack:** Next.js 15 (basePath `/sis`), Supabase Postgres + RLS, Google Drive (`src/lib/saraban/drive.ts`), Playwright e2e, node:test

**Spec:** `docs/superpowers/specs/2026-12-17-contract-teacher-eval-design.md`

## Global Constraints
- เมนู "ประเมินครูอัตราจ้าง" เส้นทาง `/contract-eval` · ตาราง/ฟังก์ชันขึ้นต้น `ct_`
- ผู้ดูแล = เงื่อนไขเดียวกับ `pa_is_admin()` (director / admin / executive)
- ระดับ 1–5 ต่อข้อ · คะแนนข้อ = ระดับ ÷ 5 × น้ำหนัก · น้ำหนักรวม = 100
- เกณฑ์: ≥90 ดีเยี่ยม ≥80 ดีมาก ≥70 ดี ≥60 พอใช้ <60 ควรปรับปรุง
- ข้อเสนอ: `renew` ต่อสัญญา · `renew_develop` ต่อสัญญาพร้อมพัฒนา · `not_renew` ไม่ต่อสัญญา
- ครูไม่เห็นคะแนนรายกรรมการ ไม่เห็นคะแนนก่อนประกาศ · กรรมการเห็นเฉพาะคนที่ได้รับมอบหมายและคะแนนของตนเอง
- ไฟล์: Drive โฟลเดอร์ `SIS - ประเมินครูอัตราจ้าง/ปี <พ.ศ.>/<ชื่อครู>` · ชนิด PDF Word Excel PowerPoint รูป ≤30 MB
- ข้อความ UI ภาษาไทย · ข้อมูลทดสอบสมมติเท่านั้น · มือถือ 390px ไม่มีแถบเลื่อนแนวนอน
- ทุกการเปลี่ยนสถานะ/คะแนน/ประกาศ ลง `audit_log` (table_name `contract_eval`)
- commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` + `Claude-Session: https://claude.ai/code/session_015ZZZ87hfgSnDwzvT6ahcNk`

## Review Focus
1. ครูถูกเปลี่ยนกรรมการหลังกรรมการเดิมให้คะแนนแล้ว → คะแนนของ slot นั้นต้องถูกลบ (ไม่ค้างคะแนนของคนที่ไม่ใช่กรรมการแล้ว) — ทดสอบใน Task 1
2. ผู้ดูแลแก้แบบประเมินหลังมีคะแนนกรรมการ → ต้องถูกปฏิเสธ (คะแนนเดิมอ้างรหัสข้อเก่า) — Task 1
3. ประกาศผลขณะกรรมการยังให้คะแนนไม่ครบ / ไม่มีกรรมการเลย → ปฏิเสธพร้อมข้อความ — Task 1
4. ครูส่งประเมินตนเองแต่ตอบไม่ครบทุกข้อ หรือรอบปิดแล้ว → ปฏิเสธ · ร่างบันทึกได้แม้ไม่ครบ — Task 1
5. ยกเลิกประกาศแล้วประกาศใหม่ → การรับทราบเดิมต้องถูกล้าง ครูต้องรับทราบใหม่ — Task 1

---

### Task 1: ฐานข้อมูล สิทธิ์ และ RPC (migration 0045)

**Files:**
- Create: `supabase/migrations/0045_contract_eval.sql`
- Test: `tests/sql/contract_eval_test.sql` (รูปแบบเดียวกับ `tests/sql/salary_test.sql`: `pg_temp.as_user`, `pg_temp.sid`)

**Interfaces:**
- Produces ตาราง (ตามสเปก "ฐานข้อมูล"): `ct_form_template(id int pk check id=1, form jsonb)`, `ct_rounds`, `ct_members`, `ct_files`, `ct_committees`, `ct_scores`, `ct_results`
  - `form` jsonb = `{domains:[{key,title,items:[{key,title,weight}]}]}` (ตรวจรูปแบบใน `ct_check_form`)
  - `ct_members.self` = `{items:{<itemKey>:1..5}, notes:{<itemKey>:text}, summary:text}`
- Produces ฟังก์ชัน (ทุกตัว security definer, ผิดสิทธิ์ errcode 42501, ข้อมูลผิด 22023, สถานะไม่อนุญาต 55000):
  - `ct_is_admin() boolean` · `ct_is_committee(p_round uuid, p_staff uuid) boolean` · `ct_involved() boolean` (เป็นสมาชิก/กรรมการของรอบใดก็ได้ หรือผู้ดูแล)
  - `ct_check_form(p jsonb) void` — โดเมน ≥1, ข้อ ≥1, key ไม่ซ้ำ `^[a-z0-9_]{1,40}$`, weight > 0, รวม = 100
  - `ct_save_template(p jsonb) void` (admin)
  - `ct_save_round(p jsonb) uuid` — `{id?, year, title, start_date, end_date, self_due}`; ใหม่ = คัดลอก form จาก template, status `draft` (admin)
  - `ct_set_round_status(p_round uuid, p_status text) void` — draft|open|closed (admin)
  - `ct_save_form(p_round uuid, p jsonb) void` — ปฏิเสธ 55000 ถ้ามี `ct_scores` ในรอบ (admin)
  - `ct_seed_members(p_round uuid) integer` — เพิ่ม staff ที่ active/approved และ position in ('ครูอัตราจ้าง','ครูพี่เลี้ยงเด็กพิการ') (admin)
  - `ct_set_members(p_round uuid, p_staff uuid[]) void` — แทนที่รายชื่อ (ลบคนที่หายไปพร้อมข้อมูลเฉพาะเมื่อยังไม่มีคะแนน มิฉะนั้น 55000) (admin)
  - `ct_save_committee(p_round uuid, p_staff uuid, p_members uuid[]) void` — ≤3 คน ไม่ซ้ำ ไม่ใช่ตัวครู · slot ที่เปลี่ยนคน → ลบ `ct_scores` ของ slot นั้น (admin)
  - `ct_save_self(p_round uuid, p jsonb, p_submit boolean) void` — ผู้เป็นสมาชิกเท่านั้น, รอบ `open`, self_status ≠ submitted · submit ต้องครบทุกข้อ ระดับ 1–5
  - `ct_return_self(p_round uuid, p_staff uuid, p_note text) uuid` — คืน staff_id (admin)
  - `ct_add_file_core(p_actor uuid, p jsonb) uuid` / `ct_delete_file(p_id uuid) void` — core เรียกได้เฉพาะ service_role
  - `ct_save_score(p_round uuid, p_staff uuid, p_items jsonb, p_comment text) numeric` — กรรมการของ slot ตนเอง, ยังไม่ประกาศ, ครบทุกข้อ · คำนวณ total ในฐานข้อมูล (สูตร Global Constraints) คืน total
  - `ct_publish(p_round uuid, p_staff uuid, p_recommendation text, p_comment text) void` — ต้องมีกรรมการ ≥1 และทุก slot มีคะแนน · คำนวณ avg (2 ตำแหน่ง) level · ล้าง acknowledged_at (admin)
  - `ct_unpublish(p_round uuid, p_staff uuid) void` — ลบแถว `ct_results` (admin)
  - `ct_acknowledge(p_round uuid, p_note text) void` — เจ้าของ, ต้องประกาศแล้ว
  - `ct_evidence(p_round uuid, p_staff uuid) jsonb` — ผู้ดูแล/กรรมการ/เจ้าของ · ช่วง start_date–end_date: `{plans:{submitted,approved,returned}, training_hours, plc_hours, achievements, supervision:[{date,percent}], worklogs}` จาก `work_submissions` (kind lesson_plan/post_teaching ตาม submitted_at; kind training sum hours ตาม start_date), `plc_records`+`plc_members` (act_date), `achievement_people`+`achievements` status verified (award_date), `supervision_evaluations` published + `supervision_bookings.obs_date`, `work_logs.log_date`
- RLS อ่าน: ตามสเปก · `ct_rounds`, `ct_form_template` อ่านได้ทุกบุคลากร · grant select ให้ authenticated, revoke execute จาก public/anon แบบท้าย `0029_pa.sql`

- [ ] **Step 1: เขียน `tests/sql/contract_eval_test.sql`** ผู้ใช้สมมติ: director, admin, ครูประจำ c1, c2, c3 (เป็นกรรมการ), ครูอัตราจ้าง t1, t2, ครูอื่น x1 · ยืนยัน:
  - ครู/กรรมการเรียก `ct_save_round` → 42501 · insert ตรงตารางใดก็ได้ → insufficient_privilege
  - `ct_seed_members` คืน 2 (t1, t2) · `ct_check_form` น้ำหนักรวม 99 → 22023 · template ตั้งต้นรวม 100
  - t1 `ct_save_self` ตอนรอบ draft → 55000 · เปิดรอบแล้วบันทึกร่างไม่ครบได้ · submit ไม่ครบ → 22023 · submit ครบได้ · แก้หลัง submit → 55000 · `ct_return_self` แล้วแก้ได้
  - t1 อ่าน `ct_members` ได้แถวเดียว (ของตนเอง) · x1 อ่านได้ 0 แถว
  - กรรมการ c1 (slot 1 ของ t1) `ct_save_score` ระดับ 5 ทุกข้อ → 100 · c1 ให้คะแนน t2 (ไม่ใช่กรรมการ) → 42501 · c1 อ่าน `ct_scores` ได้เฉพาะแถวของตน
  - `ct_save_form` หลังมีคะแนน → 55000 (Review Focus 2)
  - เปลี่ยนกรรมการ slot 2 หลัง c2 ให้คะแนน → คะแนน slot 2 หาย (Review Focus 1)
  - `ct_publish` ขณะ slot 2 ยังไม่ให้คะแนน → 55000 · ไม่มีกรรมการ (t2) → 55000 (Review Focus 3)
  - ครบแล้วประกาศ: avg = ค่าเฉลี่ย 2 ตำแหน่ง, level ตามเกณฑ์ (เช่น total 100 และ 80 → 90.00 ดีเยี่ยม)
  - t1 อ่าน `ct_scores` ได้ 0 แถวเสมอ · อ่าน `ct_results` ได้หลังประกาศเท่านั้น
  - t1 `ct_acknowledge` ได้ · `ct_unpublish` แล้ว `ct_publish` ใหม่ → acknowledged_at เป็น null (Review Focus 5)
  - `ct_evidence` โดย x1 → 42501 · โดย t1 คืน jsonb มีครบทุกคีย์
  - anon เรียก `ct_evidence` → ไม่มีสิทธิ์ · `audit_log` มีแถว `contract_eval` ≥ 5
- [ ] **Step 2: รัน `bash tests/sql/run.sh -h 127.0.0.1 -p 54329 -U postgres`** — คาดว่า contract_eval_test ล้มเพราะไม่มีตาราง
- [ ] **Step 3: เขียน `0045_contract_eval.sql`** ตาม Interfaces (รันซ้ำได้: `if not exists`, `create or replace`, `drop policy if exists`) · insert template ตั้งต้นจากสเปก (3 ด้าน 13 ข้อ: 5×8, 3×10, 5×6) `on conflict do nothing` · key ด้าน `d1..d3` ข้อ `d1_1..`
- [ ] **Step 4: รันชุด SQL ทั้งหมด** — คาดว่า "ผ่านทุกการทดสอบ SQL"
- [ ] **Step 5: commit** `ประเมินครูอัตราจ้าง ขั้น 1: ฐานข้อมูล สิทธิ์ และ RPC`

### Task 2: ตรรกะแบบประเมินและคะแนน

**Files:**
- Create: `src/lib/contract-eval.ts`
- Test: `tests/contract-eval.test.ts`

**Interfaces:**
- Produces:
  - `type CtItem = { key: string; title: string; weight: number }`, `type CtDomain = { key: string; title: string; items: CtItem[] }`, `type CtForm = { domains: CtDomain[] }`
  - `DEFAULT_FORM: CtForm` (ตรงกับ template ใน Task 1)
  - `formErrors(f: unknown): string[]` (ข้อความไทย; ว่าง = ถูกต้อง, กฎเดียวกับ `ct_check_form`)
  - `itemKeys(f: CtForm): string[]`
  - `totalOf(f: CtForm, levels: Record<string, number>): number | null` (null ถ้าไม่ครบ, ปัด 2 ตำแหน่ง)
  - `LEVELS = [{min:90,label:"ดีเยี่ยม"},{min:80,label:"ดีมาก"},{min:70,label:"ดี"},{min:60,label:"พอใช้"},{min:0,label:"ควรปรับปรุง"}]`, `levelOf(score: number): string`
  - `RECOMMENDATIONS: Record<"renew"|"renew_develop"|"not_renew", string>`, `isRecommendation(x: unknown)`
  - `ROUND_STATUS: Record<"draft"|"open"|"closed", string>` = ร่าง / เปิดประเมินตนเอง / ปิดรับ
  - `CT_COLOR = "#0F766E"`

- [ ] **Step 1: เขียนทดสอบ** `DEFAULT_FORM` ไม่มี formErrors และรวม 100 · `formErrors` จับ key ซ้ำ/น้ำหนักรวม 99/ข้อว่าง · `totalOf` ระดับ 5 ทุกข้อ = 100, ระดับ 3 ทุกข้อ = 60, ขาด 1 ข้อ = null · `levelOf(89.99)` = "ดีมาก", `levelOf(90)` = "ดีเยี่ยม", `levelOf(59.5)` = "ควรปรับปรุง"
- [ ] **Step 2: `npm test`** — ล้ม (ไม่มีโมดูล)
- [ ] **Step 3: เขียน `src/lib/contract-eval.ts`**
- [ ] **Step 4: `npm test`** — ผ่าน
- [ ] **Step 5: commit**

### Task 3: อัปโหลดไฟล์หลักฐานเข้า Drive และ server actions

**Files:**
- Create: `src/app/(app)/contract-eval/folders.ts`, `src/app/(app)/contract-eval/actions.ts`, `src/app/(app)/contract-eval/api/upload-session/route.ts`, `src/app/(app)/contract-eval/api/file/[id]/route.ts`, `src/app/(app)/contract-eval/upload.ts`
- Test: ทดสอบผ่าน e2e (Task 10) + `tests/contract-eval.test.ts` สำหรับ `ctFolderSteps`

**Interfaces:**
- Consumes: RPC จาก Task 1, `pushToStaff`, `getFileMeta`/`trashFile`/`createUploadSession`/`folderResolver` (แบบ `src/app/(app)/pa/api/upload-session/route.ts`)
- Produces:
  - `ctFolderSteps(year: number, staffId: string, name: string)` → `[{path:"ct",name:"SIS - ประเมินครูอัตราจ้าง"},{path:"ct/<year>",name:"ปี <year>"},{path:"ct/<year>/<staffId>",name}]`
  - POST `/contract-eval/api/upload-session` body `{round, name, size}` → `{uploadUrl, mime}`; ตรวจว่าผู้เรียกเป็นสมาชิกของรอบ, รอบ `open`, ยังไม่ submit · appProperties `{kind:"ct", round, uploader}`
  - GET `/contract-eval/api/file/[id]` — สตรีมไฟล์หลังตรวจ RLS ว่าอ่านแถว `ct_files` นั้นได้
  - `uploadCtFile(file: File, round: string): Promise<string>` (ฝั่งเบราว์เซอร์ คืน drive id)
  - actions (คืน `{ok:true,...}|{ok:false,error}` แบบ `pa/actions.ts`): `saveTemplate(form)`, `saveRound(input)`, `setRoundStatus(id, status)` (เปิดรอบ → push ถึงสมาชิก), `saveRoundForm(id, form)`, `seedMembers(id)`, `setMembers(id, staffIds)`, `saveCommittee(id, staffId, members)`, `saveSelf(id, payload, submit)` (submit → push ถึงกรรมการ), `returnSelf(id, staffId, note)` (push ถึงครู), `addFile(id, driveId, itemKey|null)` (ตรวจ meta `kind==="ct"`, `round`, `uploader===me` ก่อนเรียก core ด้วย service_role; ล้มเหลว → trash), `deleteFile(fileId)`, `saveScore(id, staffId, items, comment)` (ครบทุก slot → push ถึงผู้ดูแล), `publish(id, staffId, rec, comment)` (push ถึงครู), `unpublish(id, staffId)`, `acknowledge(id, note)`
  - ทุก action `revalidatePath("/contract-eval", "layout")`

- [ ] **Step 1: ทดสอบ `ctFolderSteps`** ปีนอกช่วง/รหัสผิด throw · ชื่อมี `/` ถูกแทนด้วยช่องว่าง
- [ ] **Step 2: `npm test`** ล้ม → **Step 3:** เขียนไฟล์ทั้งหมด → **Step 4:** `npm test` + `npx tsc --noEmit -p .` ผ่าน
- [ ] **Step 5: commit**

### Task 4: เมนู และหน้าตั้งค่าของผู้ดูแล

**Files:**
- Modify: `src/components/nav-items.ts` (เพิ่ม `{href:"/contract-eval", label:"ประเมินครูอัตราจ้าง", icon:"contract", color:"#5EEAD4", flag:"contract_eval"}` ต่อจาก `/pa`; `NavItem.flag?: string`; `navFor(roles: string[], flags: string[] = [])` กรอง item ที่มี flag ไม่อยู่ใน flags), `src/components/app-shell.tsx` (ไอคอน `contract` = phosphor `UserCheck`; prop ใหม่ `flags: string[]`), `src/app/(app)/layout.tsx` (เรียก `ct_involved` คู่กับ getProfile → `flags`)
- Create: `src/app/(app)/contract-eval/settings/page.tsx`, `src/app/(app)/contract-eval/settings/settings-view.tsx`, `src/app/(app)/contract-eval/form-editor.tsx`
- Test: `tests/nav-items.test.ts` (มีอยู่แล้วถ้ามี; ไม่มีให้สร้าง)

**Interfaces:**
- Consumes: actions Task 3, `formErrors`/`DEFAULT_FORM` Task 2
- Produces: หน้า `/contract-eval/settings` (ไม่ใช่ผู้ดูแล → redirect `/contract-eval`) แท็บ: รอบ (สร้าง/แก้ช่วงวัน/เปลี่ยนสถานะ), รายชื่อ (ปุ่ม "เติมจากตำแหน่ง" + เลือกเพิ่ม/ลบ), กรรมการ (ครูแต่ละคน เลือก 1–3 คนจากบุคลากร), แบบประเมิน (`FormEditor({value, onChange, locked})` เพิ่ม/ลบ/ย้ายข้อ แก้ชื่อ/น้ำหนัก แสดงผลรวมและ formErrors; `locked` เมื่อมีคะแนนแล้ว)

- [ ] **Step 1: ทดสอบ** `navFor(["teacher"])` ไม่มี `/contract-eval` · `navFor(["teacher"], ["contract_eval"])` มี
- [ ] **Step 2:** รันล้ม → **Step 3:** เขียน → **Step 4:** `npm test`, tsc, eslint ผ่าน
- [ ] **Step 5: commit**

### Task 5: หน้าหลักและการประเมินตนเองของครู

**Files:**
- Create: `src/app/(app)/contract-eval/page.tsx`, `src/app/(app)/contract-eval/data.ts`, `src/app/(app)/contract-eval/self/[round]/page.tsx`, `src/app/(app)/contract-eval/self/[round]/self-form.tsx`, `src/app/(app)/contract-eval/evidence.tsx`

**Interfaces:**
- Consumes: Task 1–4
- Produces:
  - `data.ts`: `currentRound(sb)` (รอบล่าสุดที่ไม่ใช่ draft หรือ draft สำหรับผู้ดูแล), `roundMembers(sb, roundId)` (พร้อม staff name/photo, self_status, จำนวน slot ที่ให้คะแนนแล้ว, published)
  - `/contract-eval`: ครู — การ์ดรอบปัจจุบัน สถานะ ปุ่ม "ประเมินตนเอง"/"ดูผลการประเมิน" · กรรมการ — รายชื่อที่ต้องประเมิน (StaffAvatar + สถานะ) · ผู้ดูแล — ตารางความคืบหน้าทุกคน + ลิงก์ตั้งค่า/พิมพ์ · เลือกปีได้ (`?y=`)
  - `SelfForm`: แต่ละด้าน → แต่ละข้อ ปุ่มระดับ 1–5 (min-h-11) + ช่องคำอธิบาย + แนบไฟล์รายข้อ · สรุปท้าย · "บันทึกร่าง" / "ส่งการประเมิน" (confirm) · แสดงคะแนนประเมินตนเองรวมสด (`totalOf`) · อ่านอย่างเดียวเมื่อส่งแล้ว/ปิดรอบ · แสดง return_note ถ้าถูกส่งคืน
  - `Evidence({data})`: การ์ดตัวเลข 6 ช่องจาก `ct_evidence` พร้อมลิงก์ `/work`, `/training`, `/plc`, `/achievements`, `/supervision`, `/worklog`
- [ ] **Step 1:** เขียนหน้า → **Step 2:** tsc + eslint ผ่าน · smoke ด้วย Playwright 390px ไม่มีแถบเลื่อนแนวนอน (ทดสอบเต็มใน Task 10)
- [ ] **Step 3: commit**

### Task 6: หน้าให้คะแนนของกรรมการ และกล่องงานที่รอ

**Files:**
- Create: `src/app/(app)/contract-eval/score/[round]/[staff]/page.tsx`, `.../score-form.tsx`
- Modify: `src/app/(app)/director-inbox.tsx` (ส่วน "ประเมินครูอัตราจ้าง": กรรมการ — ครูที่ส่งแล้วแต่ตนยังไม่ให้คะแนน · ผู้ดูแล — ครูที่กรรมการให้คะแนนครบแต่ยังไม่ประกาศ)

**Interfaces:**
- Consumes: `saveScore`, `Evidence`, `totalOf`
- Produces: หน้าให้คะแนน (ไม่ใช่กรรมการ/ผู้ดูแล → redirect) จอกว้าง 2 คอลัมน์ ซ้าย = การประเมินตนเอง+ไฟล์+หลักฐาน ขวา = ระดับรายข้อของตน + ความเห็น + รวมสด · มือถือซ้อนกันโดยแต่ละข้อแสดงระดับที่ครูให้ตนเองข้างปุ่ม · ผู้ดูแลเปิดได้ (อ่านอย่างเดียว เห็นคะแนนทุก slot) · หลังประกาศอ่านอย่างเดียว
- [ ] **Step 1:** เขียน → **Step 2:** tsc + eslint → **Step 3: commit**

### Task 7: หน้าผล ประกาศ และรับทราบ

**Files:**
- Create: `src/app/(app)/contract-eval/result/[round]/[staff]/page.tsx`, `.../result-view.tsx`

**Interfaces:**
- Consumes: `publish`, `unpublish`, `acknowledge`, `RECOMMENDATIONS`, `levelOf`
- Produces: ครู — คะแนนเฉลี่ย ระดับ คะแนนรายด้าน (เฉลี่ยของกรรมการ) ข้อเสนอ ความเห็น ผอ. ปุ่ม "รับทราบผลการประเมิน" + หมายเหตุ · ก่อนประกาศแสดง "ยังไม่ประกาศผล" · ผู้ดูแล — ตารางคะแนนราย slot, เลือกข้อเสนอ (ค่าเริ่มต้นตามระดับ: ≥70 renew, 60–69.99 renew_develop, <60 not_renew), ความเห็น, ประกาศ/ยกเลิกประกาศ
- [ ] **Step 1:** เขียน → **Step 2:** tsc + eslint → **Step 3: commit**

### Task 8: พิมพ์ A4 และ Excel

**Files:**
- Create: `src/app/(app)/contract-eval/print/[round]/page.tsx`

**Interfaces:**
- Consumes: ข้อมูล Task 5–7, `PrintButton` (`@/components/export-button`), `ExportButton` (`../work/export-button`)
- Produces: `?staff=<id>` → แบบประเมินรายบุคคล A4 (หัวโรงเรียน ชื่อ ตำแหน่ง รอบ ตารางข้อ×(ตนเอง, กรรมการ 1–3, เฉลี่ย) รวมรายด้าน คะแนนเฉลี่ย ระดับ ข้อเสนอ ความเห็น ผอ. ช่องลงนามกรรมการ 3, ผอ., ผู้รับการประเมิน+วันที่รับทราบ) · ไม่ระบุ staff → สรุปทั้งรอบ (ที่ ชื่อ ตำแหน่ง คะแนน ระดับ ข้อเสนอ รับทราบ) + ปุ่ม Excel · ผู้ดูแลเห็นทุกคน, ครูเห็นของตนเองเมื่อประกาศแล้ว (ไม่มีคะแนนราย slot), อื่น → redirect
- [ ] **Step 1:** เขียน → **Step 2:** tsc + eslint · ตรวจภาพพิมพ์ A4 ด้วย `page.pdf` 1 หน้าต่อคน → **Step 3: commit**

### Task 9: คู่มือในระบบ

**Files:**
- Modify: `src/lib/help.ts` (หัวข้อ `contract-eval` 3 ส่วนในหัวข้อเดียว: ครู / กรรมการ / ผู้ดูแล) · ใส่ `help="contract-eval"` ที่ PageHeader ทุกหน้า
- [ ] **Step 1:** เขียน → **Step 2:** `npm test` (มีทดสอบ help keys ถ้ามี) → **Step 3: commit**

### Task 10: e2e ทั้งเส้นทาง และส่งมอบ

**Files:**
- Create: `tests/e2e/contract-eval.cjs` (รูปแบบ `tests/e2e/staff-photo.cjs` รวม wrapper goto/reload รอ networkidle แบบ `tests/e2e/pa.cjs`)

ผู้ใช้ทดสอบ: admin.test (ผู้ดูแล), director.test, teacher.test + teacher2.test (ตั้ง position = 'ครูอัตราจ้าง' ด้วย SQL), head.test + krusomjai (กรรมการ)

- [ ] **Step 1: เขียน e2e** ยืนยันทีละขั้น:
  1. admin สร้างรอบ เติมรายชื่อ (2 คน) ตั้งกรรมการ teacher.test = [director, head, krusomjai], teacher2.test = [director] เปิดรอบ
  2. teacher.test มือถือ: บันทึกร่างไม่ครบได้ · ส่งไม่ครบถูกปฏิเสธ · แนบไฟล์ PDF สมมติ · ส่งครบได้ · 390px ไม่มีแถบเลื่อนแนวนอน
  3. teacher2.test เปิดหน้าประเมินตนเอง/ผล/ให้คะแนนของ teacher.test ไม่ได้ · ไม่เห็นเมนูถ้าไม่ได้อยู่ในรอบ (ทดสอบกับ krusomjai ก่อนตั้งกรรมการ)
  4. กรรมการ 3 คนให้คะแนน (ค่าต่างกัน) · head.test ไม่เห็นคะแนนของ director
  5. admin ประกาศ → avg และระดับตรงกับคำนวณใน test · teacher.test เห็นผล ไม่เห็นคะแนนราย slot · รับทราบ
  6. พิมพ์ A4 รายบุคคลและสรุป แสดงชื่อและคะแนน · ไม่เข้าสู่ระบบเปิด `/contract-eval` → 307 · ไม่มี pageerror
  7. ล้างข้อมูลทดสอบ (ลบรอบ, คืน position เดิม)
- [ ] **Step 2: รัน** `node tests/e2e/contract-eval.cjs` หลัง `npx next build` + `next start` — "ผ่านทั้งหมด"
- [ ] **Step 3: ตรวจทั้งระบบ** tsc, eslint, `npm test`, ชุด SQL, e2e pa + supervision + staff-photo (ยังผ่าน)
- [ ] **Step 4: commit + push main** แล้วแจ้งผู้ใช้: ลง migration 0045 ที่ Supabase ก่อน (ยืนยันกับผู้ใช้ก่อนใช้ `apply_migration`) แล้วจึง `bash /opt/tsr-sis/scripts/update-server.sh`
