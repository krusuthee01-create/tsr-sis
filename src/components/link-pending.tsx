"use client";
// วงหมุนเล็ก ๆ ในลิงก์ที่เพิ่งกด ระหว่างรอเซิร์ฟเวอร์เตรียมหน้าใหม่
// เหตุผล: กดแท็บที่เปลี่ยนแค่ ?t= ในหน้าเดิม Next ไม่แสดง loading.tsx หน้าจอจึงนิ่งจนดูเหมือนกดไม่ติด
// ต้องวางเป็นลูกของ <Link> (useLinkStatus อ่านสถานะของลิงก์ที่ครอบอยู่)
import { useLinkStatus } from "next/link";

export function LinkPending({ className = "" }: { className?: string }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span data-nav-pending role="status" aria-label="กำลังเปิด"
      className={`inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} />
  );
}
