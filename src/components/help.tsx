import { helpFor } from "@/lib/help";
import { HelpDialog } from "./help-dialog";
export { HelpTopicBody } from "./help-body";

/** ปุ่ม "?" มุมบนของทุกหน้า เปิดคำอธิบายของหน้านั้น (ค้นหัวข้อฝั่งเซิร์ฟเวอร์) */
export function HelpButton({ topic, tone = "light" }: { topic: string; tone?: "light" | "dark" }) {
  const t = helpFor(topic);
  return t ? <HelpDialog t={t} tone={tone} /> : null;
}
