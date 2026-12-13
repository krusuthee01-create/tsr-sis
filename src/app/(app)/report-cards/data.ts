import type { SupabaseClient } from "@supabase/supabase-js";

export type TermRow = {
  id: string; year: number; term: number; status: "draft" | "published";
  open_at: string | null; close_at: string | null; grades: string[] | null; note: string | null; published_at: string | null;
};
export const TERM_COLS = "id, year, term, status, open_at, close_at, grades, note, published_at";

export async function canManageReports(sb: SupabaseClient) {
  const { data } = await sb.rpc("can_manage_reports");
  return data === true;
}

/** สถานะที่ผู้ปกครองเห็นตอนนี้ */
export function termState(t: TermRow, now = new Date()): { label: string; tone: "green" | "amber" | "gray" } {
  if (t.status !== "published") return { label: "ร่าง — ผู้ปกครองยังไม่เห็น", tone: "gray" };
  if (t.open_at && now < new Date(t.open_at)) return { label: "ประกาศแล้ว รอถึงเวลาเปิด", tone: "amber" };
  if (t.close_at && now > new Date(t.close_at)) return { label: "ปิดการดูผลแล้ว", tone: "gray" };
  return { label: "เปิดให้ผู้ปกครองดูอยู่", tone: "green" };
}

export const PUBLIC_URL_PATH = "/results";
