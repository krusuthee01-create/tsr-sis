"use client";

// ช่องวันที่แสดงแบบไทย (อังคาร 1 ธ.ค. 2569) ไม่ขึ้นกับภาษาของเบราว์เซอร์
// ข้างในยังเป็น <input type="date"> (โปร่งใส วางทับ): แตะแล้วเปิดปฏิทินของเครื่อง · คีย์บอร์ด/โปรแกรมอ่านหน้าจอใช้ได้ตามปกติ
// ค่าเป็น ISO (YYYY-MM-DD) เหมือนเดิม · ใช้ได้ทั้งแบบควบคุม (value + onChange) และในฟอร์มส่งค่า (name + defaultValue)
import { useId, useState } from "react";
import { CalendarBlank, X } from "@phosphor-icons/react";
import { addDays, formatThaiDate, todayISO } from "@/lib/thai-date";

export function ThaiDateInput({ id, name, value, defaultValue, onChange, min, max, required, invalid, quick = false, clearable = false, ariaLabel, placeholder = "เลือกวันที่" }: {
  id?: string;
  /** ชื่อฟิลด์เมื่ออยู่ในฟอร์มที่ส่งค่า (GET/POST) */
  name?: string;
  value?: string | null;
  defaultValue?: string | null;
  onChange?: (iso: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  invalid?: boolean;
  /** ปุ่มลัด "วันนี้ / เมื่อวาน" */
  quick?: boolean;
  /** ช่องที่ไม่บังคับ: มีปุ่มล้างค่า (ส่ง "" ให้ onChange) */
  clearable?: boolean;
  /** ใช้เมื่อไม่มี <label> ชี้มาที่ช่อง */
  ariaLabel?: string;
  placeholder?: string;
}) {
  const autoId = useId();
  const [inner, setInner] = useState(defaultValue ?? "");
  const controlled = value !== undefined;
  const v = (controlled ? value : inner) ?? "";
  const set = (d: string) => { if (!controlled) setInner(d); onChange?.(d); };

  const today = todayISO();
  const inRange = (d: string) => (!min || d >= min) && (!max || d <= max);
  const shortcuts = quick ? [{ label: "วันนี้", d: today }, { label: "เมื่อวาน", d: addDays(today, -1) }].filter((s) => inRange(s.d)) : [];
  const canClear = clearable && !required && !!v;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="relative">
        <input id={id ?? autoId} name={name} type="date" value={v} min={min} max={max} required={required}
          aria-invalid={invalid || undefined} aria-label={ariaLabel}
          onChange={(e) => { if (e.target.value || clearable) set(e.target.value); }}
          onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* บางเบราว์เซอร์ไม่รองรับ: ใช้การแตะปกติ */ } }}
          className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0" />
        <div aria-hidden
          className={`flex min-h-[2.875rem] items-center justify-between gap-2 rounded-xl border-[1.5px] bg-white px-3.5 text-base font-normal text-ink peer-focus:border-sky-400 peer-focus:outline peer-focus:outline-[3px] peer-focus:outline-sky-200 ${invalid ? "border-red-600" : "border-slate-300"} ${canClear ? "pr-12" : ""}`}>
          <span className={`truncate ${v ? "" : "text-slate-500"}`}>{v ? formatThaiDate(v, "weekday") : placeholder}</span>
          {!canClear && <CalendarBlank size={22} className="shrink-0 text-slate-500" />}
        </div>
        {canClear && (
          <button type="button" onClick={() => set("")} aria-label="ล้างวันที่"
            className="absolute right-1.5 top-1/2 z-20 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
            <X size={18} weight="bold" />
          </button>
        )}
      </div>
      {shortcuts.length > 0 && (
        <div className="flex gap-1.5">
          {shortcuts.map((s) => (
            <button key={s.label} type="button" onClick={() => set(s.d)} aria-pressed={v === s.d}
              className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${v === s.d ? "bg-navy-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
              {s.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
