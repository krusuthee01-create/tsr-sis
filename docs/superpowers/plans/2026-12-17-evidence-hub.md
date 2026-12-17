# แฟ้มหลักฐานกลาง Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ฟังก์ชันสรุปหลักฐานกลางชุดเดียว ใช้ใน PA นิเทศ และอัตราจ้าง พร้อมเปิดสิทธิ์อ่านงานต้นทางให้ผู้ประเมิน

**Architecture:**
- ตรรกะทั้งหมดอยู่ในฟังก์ชัน security definer ของ Postgres (migration 0046)
- ฝั่ง Next.js เรียก RPC แล้วแสดงด้วยคอมโพเนนต์กลาง `EvidencePanel`
- ตรรกะฝั่ง TS ที่ไม่ใช่ UI อยู่ใน `src/lib/evidence.ts`

**Tech Stack:** Next.js 15 (basePath /sis), Supabase/Postgres RLS, node:test, psql SQL tests, Playwright e2e

**Spec:** docs/superpowers/specs/2026-12-17-evidence-hub-design.md

## Global Constraints
- ข้อความ UI ภาษาไทย · ข้อมูลทดสอบเป็นข้อมูลสมมติ
- migration รันซ้ำได้ · เขียนผ่านฟังก์ชันเท่านั้น
- errcode: 42501 = ไม่มีสิทธิ์
- `evidence_core` ห้ามให้ authenticated เรียกตรง
- บันทึกปฏิบัติงานแสดงเป็นจำนวนวันเท่านั้น
- ไม่ขยายสิทธิ์ตาราง PLC / ผลงาน / work_logs

## Review Focus
1. **ครูทั่วไปที่ไม่ใช่ผู้ประเมิน** เรียก staff_evidence หรืออ่าน work_submissions ของคนอื่น → ต้องถูกปฏิเสธหรือได้ 0 แถว
2. **ผู้นิเทศของรายการที่ยังรออนุมัติหรือถูกยกเลิก** → ยังอ่านงานของครูไม่ได้
3. **กรรมการอัตราจ้างในรอบที่เป็นร่าง** → อ่านไม่ได้
4. **ครูไม่มีข้อมูลเลย** → การ์ดแสดง 0 ไม่ error
5. **ct_evidence ต้องคืนรูปแบบเดิมครบทุกคีย์** หน้าอัตราจ้างเดิมจึงไม่พัง

---

### Task 1: migration 0046 + SQL tests
**Files:**
- Create: `supabase/migrations/0046_evidence_hub.sql`
- Create: `tests/sql/evidence_hub_test.sql`

**Interfaces:**
- Produces:
  - `evidence_can_see(p_staff uuid) → boolean`
  - `evidence_core(p_staff uuid, p_from date, p_to date) → jsonb` คืนคีย์ต่อไปนี้
    - `lesson_plan{submitted,approved,returned}`, `post_teaching{…}`, `teaching_media{…}`
    - `training{count,hours}`, `plc{count,hours}`, `achievements`
    - `supervision[{id,date,percent,rating}]`, `worklogs`
    - `items[{id,kind,title,date,status}]`, `plc_items[{title,date,hours}]`, `achievement_items[{title,date}]`
  - `staff_evidence(p_staff, p_from, p_to) → jsonb`
  - `ct_evidence` (รูปแบบเดิม)
  - `sup_work_evidence(p_booking uuid) → jsonb {plan:{id,title,status}|null, items:[{id,kind,title,date,status}]}`
  - นโยบายอ่าน `work_submissions_read` และ `work_files_read` เพิ่มเงื่อนไข `evidence_can_see(staff_id)`
- [ ] **ขั้น 1** เขียน test ตามเคสใน Review Focus 1–3 รวมกับเคสต่อไปนี้
  - เจ้าของ ผู้ดูแล กรรมการ PA และผู้นิเทศ (confirmed) เรียกได้
  - ตัวเลขถูกต้อง: แผน 2 (อนุมัติ 1), อบรม 6 ชม. (อนุมัติ), นอกช่วงวันไม่นับ
  - `ct_evidence` ยังมีคีย์ plans / training_hours / plc_hours / achievements / supervision / worklogs
- [ ] **ขั้น 2** รัน `tests/sql/run.sh -h 127.0.0.1 -p 54329 -U postgres` ผลที่คาด: FAIL (ยังไม่มี staff_evidence)
- [ ] **ขั้น 3** เขียน migration
- [ ] **ขั้น 4** รันอีกครั้ง ผลที่คาด: "ผ่านทุกการทดสอบ SQL"
- [ ] **ขั้น 5** commit

### Task 2: lib/evidence.ts + unit tests
**Files:**
- Create: `src/lib/evidence.ts`
- Create: `tests/evidence.test.ts`

**Interfaces:**
- Produces:
  - `type StaffEvidence` (ตรงกับ evidence_core)
  - `paFiscalRange(year: number): { from: string; to: string }` ตัวอย่าง: 2569 → 2025-10-01..2026-09-30
  - `EMPTY_EVIDENCE`
  - `paDomainGroups(e) → { id: "d1"|"d2"|"d3"; title; cards: EvidenceCard[] }[]`
  - `type EvidenceCard = { key; label; value; sub; href }`
  - `WORK_KIND_LABEL`
- [ ] **ขั้น 1** เขียน test: paFiscalRange(2569) และ paDomainGroups ที่แยกได้ 3 ด้าน
  - ด้าน 1 = plans / post / media / supervision
  - ด้าน 2 = worklogs
  - ด้าน 3 = training / plc / achievements
- [ ] **ขั้น 2** รัน `npm test` ผลที่คาด: FAIL
- [ ] **ขั้น 3** เขียนโค้ด
- [ ] **ขั้น 4** รัน `npm test` ผลที่คาด: PASS
- [ ] **ขั้น 5** commit

### Task 3: EvidencePanel กลาง + อัตราจ้างใช้ฟังก์ชันกลาง
**Files:**
- Create: `src/components/evidence-panel.tsx` มีการ์ด และ `<details>` รายการงานพร้อมลิงก์ไป `/work/{id}`, `/supervision/{id}`
- Modify: หน้าอัตราจ้าง self/score ให้ใช้ `staff_evidence` ตามช่วงวันของรอบ แล้วแสดงด้วย EvidencePanel
- Delete: `contract-eval/evidence.tsx`
- ตรวจ: `npx tsc --noEmit` และ e2e `contract-eval.cjs` ผ่าน
- commit

### Task 4: PA
**Files:**
- Modify: `pa/evaluate/[year]/[staffId]/page.tsx` เพิ่มการ์ด "หลักฐานจากระบบ" จัดกลุ่มตามด้าน
- Modify: `pa/page.tsx` แท็บ mine แสดงหลักฐานของตนเอง
- ตรวจ: tsc และ e2e `pa.cjs` ผ่าน แล้วเพิ่มการตรวจว่ามีหัวข้อ "หลักฐานจากระบบ"
- commit

### Task 5: นิเทศ
**Files:**
- Modify: `supervision/[id]/page.tsx` ในการ์ดเอกสาร เพิ่ม "งานของครูในภาคเรียนนี้" จาก `sup_work_evidence`
- Modify: `supervision/[id]/evaluate/page.tsx` แสดงรายการเดียวกันแบบย่อ
- ตรวจ: e2e `supervision.cjs` ผ่าน แล้วเพิ่มการตรวจว่าผู้นิเทศเปิดลิงก์แผนได้
- commit

### Task 6: คู่มือในระบบ + ตรวจรวม
- help.ts: เพิ่มย่อหน้า "หลักฐานจากระบบ" ในหัวข้อ pa และ supervision
- ตรวจรวม: tsc, eslint, npm test, SQL suite, e2e (pa, supervision, contract-eval)
- commit + push
