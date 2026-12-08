// ติดตามงาน ปฏิทินโรงเรียน และบันทึกการปฏิบัติงาน: ป้ายและสีที่ใช้ร่วมกันทุกหน้า

export type TaskStatus = "todo" | "doing" | "blocked" | "done";
export const TASK_STATUS: Record<TaskStatus, { label: string; bg: string; fg: string }> = {
  todo: { label: "ยังไม่เริ่ม", bg: "#F1F5F9", fg: "#334155" },
  doing: { label: "กำลังทำ", bg: "#E0F2FE", fg: "#075985" },
  blocked: { label: "ติดปัญหา", bg: "#FEE2E2", fg: "#991B1B" },
  done: { label: "เสร็จแล้ว", bg: "#DCFCE7", fg: "#166534" },
};
export const PRIORITY: Record<string, string> = { normal: "ปกติ", urgent: "ด่วน" };

export const EVENT_KIND: Record<string, { label: string; bg: string; fg: string }> = {
  activity: { label: "กิจกรรม", bg: "#EDE9FE", fg: "#5B21B6" },
  meeting: { label: "ประชุม", bg: "#E0F2FE", fg: "#075985" },
  duty: { label: "เวร", bg: "#FEF3C7", fg: "#92400E" },
  official: { label: "ไปราชการ", bg: "#E0E7FF", fg: "#3730A3" },
  training: { label: "อบรม", bg: "#CCFBF1", fg: "#115E59" },
  deadline: { label: "กำหนดส่ง", bg: "#FFE4E6", fg: "#9F1239" },
  holiday: { label: "วันหยุด", bg: "#DCFCE7", fg: "#166534" },
};

export const LOG_CATEGORY: Record<string, string> = {
  teaching: "การจัดการเรียนการสอน",
  assigned: "งานที่ได้รับมอบหมาย",
  development: "การพัฒนาตนเอง / อบรม",
  plc: "PLC / ชุมชนการเรียนรู้",
  duty: "เวรและกิจกรรมโรงเรียน",
  other: "อื่น ๆ",
};

/** ข้อความกำหนดส่งเทียบกับวันนี้ (วันที่รูปแบบ YYYY-MM-DD) */
export function dueInfo(due: string | null, today: string, done = false): { text: string; tone: "red" | "amber" | "gray" | "green" } {
  if (done) return { text: "เสร็จแล้ว", tone: "green" };
  if (!due) return { text: "ไม่กำหนดส่ง", tone: "gray" };
  const days = Math.round((Date.parse(due) - Date.parse(today)) / 86400000);
  if (days < 0) return { text: `เลยกำหนด ${-days} วัน`, tone: "red" };
  if (days === 0) return { text: "ครบกำหนดวันนี้", tone: "amber" };
  if (days <= 2) return { text: `อีก ${days} วัน`, tone: "amber" };
  return { text: `อีก ${days} วัน`, tone: "gray" };
}

/** สถานะรวมของงานจากผู้รับผิดชอบทุกคน */
export function overallStatus(list: { status: TaskStatus }[]): TaskStatus {
  if (!list.length) return "todo";
  if (list.every((a) => a.status === "done")) return "done";
  if (list.some((a) => a.status === "blocked")) return "blocked";
  if (list.some((a) => a.status !== "todo")) return "doing";
  return "todo";
}
