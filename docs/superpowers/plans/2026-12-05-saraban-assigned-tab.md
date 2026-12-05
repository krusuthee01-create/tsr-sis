# แท็บการมอบหมายงาน + ซ่อมการแจ้งเตือน ผอ. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** แยกหนังสือที่ ผอ. เกษียนแล้วไปแท็บ "การมอบหมายงาน" และทำให้เครื่องที่สมัครแจ้งเตือนด้วยคีย์เก่าสมัครใหม่อัตโนมัติ

**Architecture:** ตัวกรองใหม่ `assigned` ใน RPC `saraban_list` (migration 0018) + แท็บใน `inbox.tsx`; helper ล้วน `push-key.ts` เทียบคีย์ VAPID ใช้ใน `PushToggle`

**Tech Stack:** Next.js 15, Supabase Postgres (plpgsql), node --test, Playwright E2E

**Spec:** docs/superpowers/specs/2026-12-05-saraban-assigned-tab-design.md

## Global Constraints
- ชื่อแท็บ "การมอบหมายงาน" · ข้อความว่าง "ยังไม่มีหนังสือที่มอบหมายแล้ว"
- `assigned` = status in ('assigned','endorsed') เรียง received_at desc · `active` = status in ('registered','proposed')
- signature ของ `saraban_list` ไม่เปลี่ยน · ไม่แก้ข้อมูลหนังสือ
- ไม่ log คีย์/ค่าลับ

## Review Focus
- ค้นหา (q) ในแท็บใหม่ต้องกรองเหมือนแท็บอื่น — SQL test ค้นด้วยเลขรับ
- ปุ่ม "จัดเก็บที่พร้อมแล้ว" (readyToArchive) ยังโผล่ในแท็บใหม่ — E2E/ตรวจด้วยตา
- ครูที่ไม่ใช่ผู้รับต้องไม่เห็นเล่มในแท็บใหม่ (RLS) — SQL test
- เบราว์เซอร์ไม่บอกคีย์ (null) ต้องไม่สมัครใหม่วนซ้ำ — unit test
- สมัครใหม่ล้มเหลว (เช่นสิทธิ์ถูกถอน) ต้องไม่ค้าง "กำลังตรวจ" — state "off"

---

### Task 1: ตัวกรอง `assigned` + แท็บ
**Files:** Create `supabase/migrations/0018_saraban_assigned_tab.sql`; Modify `src/lib/saraban/inbox.ts`, `src/app/(app)/saraban/inbox.tsx`; Test `tests/sql/saraban_archive_test.sql` (หรือไฟล์ใหม่ `tests/sql/saraban_assigned_tab_test.sql`), `tests/saraban.test.ts`
**Produces:** `InboxFilter` รวม `"assigned"`; RPC `saraban_list(p_filter => 'assigned')`
- [ ] unit: `isInboxFilter("assigned") === true`; `inboxArgs({q:"",filter:"assigned"},0)?.p_filter === "assigned"` → FAIL
- [ ] SQL test: เล่ม assigned อยู่ใน 'assigned' ไม่อยู่ใน 'active'; เล่ม proposed อยู่ใน 'active' ไม่อยู่ใน 'assigned'; ค้นด้วยเลขรับในแท็บ assigned ได้; ครูไม่ใช่ผู้รับไม่เห็น → FAIL (filter ไม่ถูกต้อง)
- [ ] migration: create or replace saraban_list เดิมทั้งก้อน เพิ่ม 'assigned' ใน whitelist, `active` → status in ('registered','proposed'), `assigned` → status in ('assigned','endorsed'), order received_at desc เมื่อ assigned เหมือน archive
- [ ] inbox.ts + แท็บ/EMPTY_TEXT ใน inbox.tsx ตามลำดับใน spec
- [ ] รัน unit + SQL + E2E saraban → PASS; commit

### Task 2: สมัครแจ้งเตือนใหม่เมื่อคีย์เปลี่ยน
**Files:** Create `src/lib/saraban/push-key.ts`; Modify `src/app/(app)/saraban/settings/settings-forms.tsx`, `src/lib/saraban/push.ts`; Test `tests/saraban.test.ts`
**Produces:** `vapidBytes(key: string): Uint8Array<ArrayBuffer>`, `keyMatches(subKey: ArrayBuffer | null | undefined, vapidKey: string): boolean`
- [ ] unit: ตรง → true; ต่าง 1 byte → false; null/undefined → true; vapidBytes ถอด base64url ไม่มี padding ถูก → FAIL
- [ ] implement push-key.ts; PushToggle: ตอนโหลด ถ้า `!keyMatches(sub.options.applicationServerKey, vapidKey)` และ permission granted → `removePushSubscription(old.endpoint)`, `sub.unsubscribe()`, subscribe ใหม่, `savePushSubscription` → "on"; ล้มเหลว → "off". ปุ่มเปิด: subscription เดิมคีย์ไม่ตรง → ทำแบบเดียวกันแทนการใช้ซ้ำ
- [ ] push.ts: catch รหัสอื่น → `console.error("push send failed", code, new URL(endpoint).host)`
- [ ] รัน unit + tsc → PASS; commit
