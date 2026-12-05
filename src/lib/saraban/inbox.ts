// ตัวกรองรายการหนังสือรับ (ใช้ทั้งหน้าเว็บและ server action)
// ไฟล์นี้ต้อง import ได้จาก node --test ตรง ๆ จึงห้ามใช้ alias @/
import { isCategory } from "./types.ts";

export type InboxFilter = "todo" | "active" | "assigned" | "unread" | "mine" | "archive" | "uncategorized" | "all";
export const INBOX_FILTERS: readonly InboxFilter[] = ["todo", "active", "assigned", "unread", "mine", "archive", "uncategorized", "all"];


export function isInboxFilter(v: unknown): v is InboxFilter {
  return typeof v === "string" && (INBOX_FILTERS as readonly string[]).includes(v);
}

/** อ่านค่าตัวกรองจาก query string — ค่าที่ไม่ถูกต้องถือว่าไม่ได้กรอง */
export function parseArchiveParams(sp: { y?: string; m?: string; c?: string }): { year: number | null; month: number | null; category: string | null } {
  const year = /^\d{4}$/.test(sp.y ?? "") ? Number(sp.y) : null;
  const m = /^\d{1,2}$/.test(sp.m ?? "") ? Number(sp.m) : null;
  const month = m !== null && m >= 1 && m <= 12 ? m : null;
  const category = sp.c && (isCategory(sp.c) || sp.c === "none") ? sp.c : null;
  return { year: year && year >= 2400 && year <= 2700 ? year : null, month, category };
}

/** พารามิเตอร์ของ RPC saraban_list — null เมื่อข้อมูลไม่ถูกต้อง */
export function inboxArgs(
  query: { q: unknown; filter: unknown; year?: unknown; month?: unknown; category?: unknown },
  offset: unknown,
): { p_q: string | null; p_filter: InboxFilter; p_offset: number; p_year: number | null; p_month: number | null; p_category: string | null } | null {
  if (!query || typeof query.q !== "string" || !isInboxFilter(query.filter) || typeof offset !== "number") return null;
  const int = (v: unknown, lo: number, hi: number) =>
    v == null ? null : typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined;
  const year = int(query.year, 2400, 2700);
  const month = int(query.month, 1, 12);
  if (year === undefined || month === undefined) return null;
  const c = query.category;
  if (c != null && !(isCategory(c) || c === "none")) return null;
  return {
    p_q: query.q.slice(0, 200) || null,
    p_filter: query.filter,
    p_offset: Math.max(0, Math.floor(offset) || 0),
    p_year: year,
    p_month: month,
    p_category: (c as string | null | undefined) ?? null,
  };
}
