"use client";
// หน้าโหลดไม่สำเร็จ (เครือข่ายขัดข้อง/เซิร์ฟเวอร์ตอบช้า): บอกสาเหตุและให้ลองใหม่ แทนหน้าว่างหรือ Application error
import { useEffect } from "react";
import { WarningCircle } from "@phosphor-icons/react";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-3 rounded-[var(--radius-card)] bg-white p-6 text-center shadow-sm" role="alert">
      <WarningCircle size={48} weight="duotone" className="text-amber-600" />
      <h1 className="text-xl font-semibold">เปิดหน้านี้ไม่สำเร็จ</h1>
      <p className="text-muted">อาจเป็นเพราะสัญญาณอินเทอร์เน็ตหรือเซิร์ฟเวอร์ตอบช้าชั่วคราว กด &ldquo;ลองอีกครั้ง&rdquo; ถ้ายังไม่ได้ให้กด &ldquo;โหลดหน้าใหม่&rdquo;</p>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" onClick={reset} className="min-h-11 rounded-xl bg-navy-700 px-5 font-semibold text-white hover:bg-navy-800">ลองอีกครั้ง</button>
        <button type="button" onClick={() => location.reload()} className="min-h-11 rounded-xl border-[1.5px] border-slate-300 bg-white px-5 font-semibold hover:bg-slate-50">โหลดหน้าใหม่</button>
      </div>
      {error.digest && <p className="text-xs text-muted">รหัสอ้างอิง {error.digest}</p>}
    </div>
  );
}
