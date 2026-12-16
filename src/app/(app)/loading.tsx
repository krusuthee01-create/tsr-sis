// แสดงทันทีเมื่อกดเมนู ระหว่างรอเซิร์ฟเวอร์เตรียมหน้า (ไม่ให้หน้าค้างนิ่งเหมือนกดไม่ติด)
import { Spinner } from "@/components/ui";

export default function Loading() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4" aria-busy="true">
      <div className="h-28 animate-pulse rounded-[1.5rem] bg-slate-200" />
      <Spinner label="กำลังเปิดหน้า..." />
    </div>
  );
}
