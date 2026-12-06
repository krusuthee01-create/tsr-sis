"use client";

// ช่องวันที่แสดงแบบไทย (วันจันทร์ 7 ธ.ค. 2569) ไม่ขึ้นกับภาษาของเบราว์เซอร์
// ข้างในยังเป็น <input type="date"> (โปร่งใส วางทับ): แตะแล้วเปิดปฏิทินของเครื่อง · คีย์บอร์ด/โปรแกรมอ่านหน้าจอใช้ได้ตามปกติ
// ค่าที่รับ-ส่งเป็น ISO (YYYY-MM-DD) เหมือนเดิม
import { CalendarBlank } from "@phosphor-icons/react";
import { addDays, formatThaiDate, todayISO } from "@/lib/thai-date";

export function ThaiDateInput({ id, value, onChange, min, max, required, invalid, quick = false }: {
  id: string;
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  invalid?: boolean;
  /** แสดงปุ่มลัด "วันนี้ / เมื่อวาน" */
  quick?: boolean;
}) {
  const today = todayISO();
  const inRange = (d: string) => (!min || d >= min) && (!max || d <= max);
  const shortcuts = quick ? [{ label: "วันนี้", d: today }, { label: "เมื่อวาน", d: addDays(today, -1) }].filter((s) => inRange(s.d)) : [];
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <input id={id} type="date" value={value} min={min} max={max} required={required} aria-invalid={invalid || undefined}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* บางเบราว์เซอร์ไม่รองรับ: ใช้การแตะปกติ */ } }}
          className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0" />
        <div aria-hidden
          className={`flex min-h-[2.875rem] items-center justify-between gap-2 rounded-xl border-[1.5px] bg-white px-3.5 text-base peer-focus:border-sky-400 peer-focus:outline peer-focus:outline-[3px] peer-focus:outline-sky-200 ${invalid ? "border-red-600" : "border-slate-300"}`}>
          <span className={value ? "" : "text-slate-500"}>{value ? formatThaiDate(value, "weekday") : "เลือกวันที่"}</span>
          <CalendarBlank size={22} className="shrink-0 text-slate-500" />
        </div>
      </div>
      {shortcuts.length > 0 && (
        <div className="flex gap-1.5">
          {shortcuts.map((s) => (
            <button key={s.label} type="button" onClick={() => onChange(s.d)} aria-pressed={value === s.d}
              className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${value === s.d ? "bg-navy-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
              {s.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
