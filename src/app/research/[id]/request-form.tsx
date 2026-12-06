"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LockKey } from "@phosphor-icons/react";
import { REQUEST_PURPOSES, REQUESTER_ROLES } from "@/lib/work";
import { createResearchRequest, type RequestInput } from "../actions";

/** แบบขอดาวน์โหลดไฟล์วิจัย (ป้องกันการคัดลอกผลงาน + แจ้งการเก็บข้อมูลส่วนบุคคลตาม PDPA) */
export function RequestForm({ researchId, title }: { researchId: string; title: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<RequestInput>({ name: "", organization: "", role: "", contact: "", purpose: "", purpose_detail: "", consent: false, website: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<RequestInput>) => setF((x) => ({ ...x, ...p }));
  const input = "field-input w-full";
  // ปุ่ม "ขอดาวน์โหลดไฟล์" ด้านข้าง (#request) เปิดแบบฟอร์มให้เลย
  useEffect(() => {
    const go = () => { if (location.hash === "#request") setOpen(true); };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await createResearchRequest(researchId, f);
    if (!r.ok) { setBusy(false); return setError(r.error); }
    router.push(`/research/request/${r.token}?new=1`);
  }

  if (!open) {
    return (
      <section id="request" className="flex scroll-mt-20 flex-col items-start gap-3 rounded-[1.5rem] bg-white p-5 shadow-[0_2px_12px_rgba(15,118,110,0.08)] md:flex-row md:items-center md:p-6">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-[#0F766E]"><LockKey size={28} weight="duotone" /></span>
        <div className="flex-1">
          <h2 className="font-semibold">ต้องการไฟล์ฉบับเต็ม?</h2>
          <p className="text-sm text-muted">เพื่อคุ้มครองผลงานทางวิชาการของครู ไฟล์ฉบับเต็มต้องขออนุญาตก่อน เมื่อผู้อำนวยการอนุมัติแล้วดาวน์โหลดได้ภายใน 7 วัน</p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="min-h-11 rounded-xl bg-[#0F766E] px-5 font-bold text-white hover:bg-[#115E59]">ขอดาวน์โหลดไฟล์</button>
      </section>
    );
  }

  return (
    <form id="request" onSubmit={submit} className="flex scroll-mt-20 flex-col gap-4 rounded-[1.5rem] bg-white p-5 shadow-[0_2px_12px_rgba(15,118,110,0.08)] md:p-6" aria-labelledby="req-title">
      <div>
        <h2 id="req-title" className="text-lg font-semibold">แบบขอดาวน์โหลดไฟล์งานวิจัย</h2>
        <p className="text-sm text-muted">เรื่อง {title}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Field id="r-name" label="ชื่อ-สกุล" required>
          <input id="r-name" className={input} value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} autoComplete="name" required />
        </Field>
        <Field id="r-org" label="หน่วยงาน / สถานศึกษา" required>
          <input id="r-org" className={input} value={f.organization} onChange={(e) => set({ organization: e.target.value })} maxLength={200} autoComplete="organization" required />
        </Field>
        <Field id="r-role" label="สถานะผู้ขอ">
          <select id="r-role" className={input} value={f.role} onChange={(e) => set({ role: e.target.value })}>
            <option value="">— เลือก —</option>{REQUESTER_ROLES.map((r) => <option key={r}>{r}</option>)}
          </select>
        </Field>
        <Field id="r-contact" label="อีเมล หรือเบอร์โทรศัพท์" required hint="ใช้ติดต่อกลับกรณีจำเป็นเท่านั้น">
          <input id="r-contact" className={input} value={f.contact} onChange={(e) => set({ contact: e.target.value })} maxLength={120} autoComplete="email" inputMode="email" required />
        </Field>
        <Field id="r-purpose" label="วัตถุประสงค์" required>
          <select id="r-purpose" className={input} value={f.purpose} onChange={(e) => set({ purpose: e.target.value })} required>
            <option value="">— เลือก —</option>{REQUEST_PURPOSES.map((r) => <option key={r}>{r}</option>)}
          </select>
        </Field>
        <Field id="r-detail" label="รายละเอียดเพิ่มเติม" required={f.purpose === "อื่น ๆ"}>
          <input id="r-detail" className={input} value={f.purpose_detail} onChange={(e) => set({ purpose_detail: e.target.value })} maxLength={1000} />
        </Field>
      </div>
      {/* กับดักบอท — ผู้ใช้จริงมองไม่เห็น */}
      <input type="text" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] size-px" value={f.website} onChange={(e) => set({ website: e.target.value })} name="website" />

      <div className="rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">
        <p className="font-semibold text-slate-900">เงื่อนไขการใช้ผลงาน และการเก็บข้อมูลส่วนบุคคล</p>
        <ul className="list-disc pl-5">
          <li>ใช้ไฟล์เพื่อการศึกษาตามวัตถุประสงค์ที่แจ้งเท่านั้น อ้างอิงชื่อผู้วิจัยและโรงเรียนทุกครั้ง ไม่คัดลอก ดัดแปลง หรือเผยแพร่ต่อโดยไม่ได้รับอนุญาต</li>
          <li>ไฟล์ที่ดาวน์โหลดมีลายน้ำและเลขอ้างอิงคำขอนี้ทุกหน้า</li>
          <li>โรงเรียนเก็บชื่อ หน่วยงาน ช่องทางติดต่อ และวัตถุประสงค์ เพื่อพิจารณาคำขอและตรวจสอบการใช้ผลงานเท่านั้น เห็นเฉพาะผู้อำนวยการและผู้ดูแลระบบ และลบอัตโนมัติเมื่อครบ 1 ปี</li>
        </ul>
      </div>
      <label className="flex items-start gap-3 font-medium">
        <input type="checkbox" checked={f.consent} onChange={(e) => set({ consent: e.target.checked })} className="mt-1 size-5 shrink-0 accent-[#0F766E]" required />
        <span>ข้าพเจ้ายอมรับเงื่อนไขการใช้ผลงาน และยินยอมให้โรงเรียนเก็บข้อมูลข้างต้นตามที่แจ้ง</span>
      </label>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 font-medium text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-[#0F766E] px-5 font-bold text-white hover:bg-[#115E59] disabled:opacity-60">{busy ? "กำลังส่งคำขอ…" : "ส่งคำขอ"}</button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} className="min-h-11 rounded-xl px-4 font-semibold text-slate-700 hover:bg-slate-100">ยกเลิก</button>
      </div>
    </form>
  );
}

function Field({ id, label, required, hint, children }: { id: string; label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">{label}{required && <span className="text-red-600"> *</span>}</label>
      {children}
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );
}
