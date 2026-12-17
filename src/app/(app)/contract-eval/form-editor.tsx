"use client";
// แก้แบบประเมิน: ด้าน ข้อ น้ำหนัก (รวม 100) · locked = กรรมการให้คะแนนแล้ว แก้ไม่ได้
import { ArrowDown, ArrowUp, Plus, Trash } from "@phosphor-icons/react";
import { formErrors, type CtForm } from "@/lib/contract-eval";

const nextKey = (form: CtForm, prefix: string) => {
  const used = new Set(form.domains.flatMap((d) => [d.key, ...d.items.map((i) => i.key)]));
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
};

function move<T>(list: T[], i: number, by: number): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

const iconBtn = "inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30";

export function FormEditor({ value, onChange, locked }: { value: CtForm; onChange: (f: CtForm) => void; locked: boolean }) {
  const errs = formErrors(value);
  const total = value.domains.reduce((s, d) => s + d.items.reduce((t, i) => t + (Number(i.weight) || 0), 0), 0);
  const setDomain = (di: number, patch: Partial<CtForm["domains"][number]>) =>
    onChange({ domains: value.domains.map((d, k) => (k === di ? { ...d, ...patch } : d)) });

  return (
    <div className="flex flex-col gap-3">
      {value.domains.map((d, di) => {
        const sub = d.items.reduce((t, i) => t + (Number(i.weight) || 0), 0);
        return (
          <fieldset key={d.key} className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-slate-200 p-3" disabled={locked}>
            <legend className="sr-only">ด้านที่ {di + 1}</legend>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-teal-800">ด้านที่ {di + 1}</span>
              <input aria-label={`ชื่อด้านที่ ${di + 1}`} className="field-input min-w-0 flex-1" value={d.title}
                onChange={(e) => setDomain(di, { title: e.target.value })} />
              <span className="text-sm font-semibold text-muted">{sub} คะแนน</span>
              <button type="button" className={iconBtn} aria-label="ย้ายด้านขึ้น" disabled={di === 0} onClick={() => onChange({ domains: move(value.domains, di, -1) })}><ArrowUp size={18} /></button>
              <button type="button" className={iconBtn} aria-label="ย้ายด้านลง" disabled={di === value.domains.length - 1} onClick={() => onChange({ domains: move(value.domains, di, 1) })}><ArrowDown size={18} /></button>
              <button type="button" className={`${iconBtn} text-red-700`} aria-label={`ลบด้าน ${d.title}`} disabled={value.domains.length < 2}
                onClick={() => onChange({ domains: value.domains.filter((_, k) => k !== di) })}><Trash size={18} /></button>
            </div>
            <ol className="flex flex-col gap-2">
              {d.items.map((it, ii) => (
                <li key={it.key} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2 sm:flex-nowrap">
                  <span className="w-8 shrink-0 text-sm font-semibold text-muted">{di + 1}.{ii + 1}</span>
                  <input aria-label={`ชื่อข้อ ${di + 1}.${ii + 1}`} className="field-input min-w-0 flex-1 basis-48" value={it.title}
                    onChange={(e) => setDomain(di, { items: d.items.map((x, k) => (k === ii ? { ...x, title: e.target.value } : x)) })} />
                  <label className="flex items-center gap-1 text-sm">
                    <span className="sr-only">น้ำหนักข้อ {di + 1}.{ii + 1}</span>
                    <input type="number" min={1} max={100} step="any" inputMode="decimal" className="field-input w-20 text-right" value={Number.isFinite(it.weight) ? it.weight : ""}
                      onChange={(e) => setDomain(di, { items: d.items.map((x, k) => (k === ii ? { ...x, weight: e.target.value === "" ? NaN : Number(e.target.value) } : x)) })} />
                    คะแนน
                  </label>
                  <div className="flex">
                    <button type="button" className={iconBtn} aria-label="ย้ายข้อขึ้น" disabled={ii === 0} onClick={() => setDomain(di, { items: move(d.items, ii, -1) })}><ArrowUp size={18} /></button>
                    <button type="button" className={iconBtn} aria-label="ย้ายข้อลง" disabled={ii === d.items.length - 1} onClick={() => setDomain(di, { items: move(d.items, ii, 1) })}><ArrowDown size={18} /></button>
                    <button type="button" className={`${iconBtn} text-red-700`} aria-label={`ลบข้อ ${it.title}`} disabled={d.items.length < 2}
                      onClick={() => setDomain(di, { items: d.items.filter((_, k) => k !== ii) })}><Trash size={18} /></button>
                  </div>
                </li>
              ))}
            </ol>
            <div>
              <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-teal-800 hover:bg-teal-50"
                onClick={() => setDomain(di, { items: [...d.items, { key: nextKey(value, `${d.key}_`), title: "ข้อใหม่", weight: 5 }] })}>
                <Plus size={16} /> เพิ่มข้อ
              </button>
            </div>
          </fieldset>
        );
      })}
      {!locked && (
        <div>
          <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-xl border-[1.5px] border-dashed border-teal-400 px-4 text-sm font-semibold text-teal-800 hover:bg-teal-50"
            onClick={() => { const key = nextKey(value, "d"); onChange({ domains: [...value.domains, { key, title: "ด้านใหม่", items: [{ key: `${key}_1`, title: "ข้อใหม่", weight: 5 }] }] }); }}>
            <Plus size={16} /> เพิ่มด้าน
          </button>
        </div>
      )}
      <p className={`text-sm font-bold ${Math.abs(total - 100) < 1e-9 ? "text-green-700" : "text-red-700"}`}>น้ำหนักรวม {Math.round(total * 100) / 100} / 100 คะแนน</p>
      {errs.length > 0 && (
        <ul role="alert" className="list-disc rounded-xl bg-red-50 px-6 py-2 text-sm text-red-700">
          {[...new Set(errs)].map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
    </div>
  );
}
