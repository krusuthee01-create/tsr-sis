"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, Lightbulb, Plus, Question, Trash, UploadSimple, Warning, X } from "@phosphor-icons/react";
import { Button, Card, Field } from "@/components/ui";
import { ThaiDateInput } from "@/components/thai-date-input";
import { supabaseBrowser } from "@/lib/supabase/client";
import { encodeFileName, decodeFileName } from "@/lib/schedule";
import { LEARNING_AREAS } from "@/lib/work";
import { CYCLE_STEPS, MEMBER_ROLES, PLAN_CHECK, PLC_ITEMS, TOPIC_TYPES, completeness, plcHours, type PlcItemKey } from "@/lib/plc";
import { formatThaiDate } from "@/lib/thai-date";
import { deletePlc, savePlc, setPlcFiles, type PlcInput, type PlcMemberInput } from "./actions";

const input = "min-h-11 w-full rounded-xl border border-line bg-white px-3 text-base";
const IMG_MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
const PLAN_MIME: Record<string, string> = {
  pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", ...IMG_MIME,
};
const MAX = 10 * 1024 * 1024;
const ext = (n: string) => n.split(".").pop()?.toLowerCase() ?? "";

export type StaffOpt = { id: string; name: string; area?: string | null };
export type SupOpt = { id: string; staff_id: string; teacher: string; obs_date: string; room_label: string; subject_label: string; topic: string | null; learning_area: string | null };
export type PrevRec = { id: string; title: string; act_date: string; cycle_step: string | null; issue: string | null; cause: string | null; principle: string | null; activity: string | null };
export type PlcFormInit = Omit<PlcInput, "members" | "draft"> & { id?: string; status?: string; photos: string[]; plan_file: string | null; members: PlcMemberInput[] };

export function PlcForm({ init, staff, supervisions, prev, recent, fileUrls, canDelete }: {
  init: PlcFormInit;
  staff: StaffOpt[];
  supervisions: SupOpt[];
  /** บันทึกขั้นก่อนหน้า (แสดงเป้าหมายเดิมเมื่อสะท้อนผล) */
  prev: PrevRec | null;
  /** บันทึกล่าสุดของฉันที่ใช้ต่อวงจรได้ */
  recent: { id: string; title: string; act_date: string; cycle_step: string | null }[];
  fileUrls: Record<string, string>;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [f, setF] = useState<PlcFormInit>(init);
  const set = (p: Partial<PlcFormInit>) => setF((x) => ({ ...x, ...p }));
  const [photos, setPhotos] = useState<string[]>(init.photos);
  const [newPhotos, setNewPhotos] = useState<File[]>([]);
  const [plan, setPlan] = useState<string | null>(init.plan_file);
  const [newPlan, setNewPlan] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [check, setCheck] = useState(false);
  const [why, setWhy] = useState(false);
  const tt = TOPIC_TYPES[f.topic_type] ?? TOPIC_TYPES.other;
  const hours = plcHours(f.start_time, f.end_time);
  const comp = useMemo(() => completeness(f, photos.length + newPhotos.length), [f, photos.length, newPhotos.length]);
  const certified = init.status === "certified";

  function pickSupervision(id: string) {
    const s = supervisions.find((x) => x.id === id);
    if (!s) return set({ supervision_id: null });
    set({
      supervision_id: s.id, model_staff_id: s.staff_id, model_name: s.teacher, subject_label: s.subject_label, class_label: s.room_label,
      lesson_topic: s.topic ?? f.lesson_topic, learning_area: f.learning_area || s.learning_area, act_date: f.act_date || s.obs_date,
    });
  }

  function addPhotos(files: FileList | null) {
    if (!files) return;
    const ok: File[] = [];
    for (const file of Array.from(files)) {
      if (!IMG_MIME[ext(file.name)]) { setErr(`${file.name}: รองรับเฉพาะไฟล์รูปภาพ`); continue; }
      if (file.size > MAX) { setErr(`${file.name}: ไฟล์ใหญ่เกิน 10 MB`); continue; }
      ok.push(file);
    }
    const room = 6 - photos.length - newPhotos.length;
    if (ok.length > room) setErr("รูปภาพได้ไม่เกิน 6 รูป");
    setNewPhotos((x) => [...x, ...ok.slice(0, Math.max(0, room))]);
  }
  function pickPlan(file: File | undefined) {
    if (!file) return;
    if (!PLAN_MIME[ext(file.name)]) return setErr(`${file.name}: รองรับ PDF Word PowerPoint และรูปภาพ`);
    if (file.size > MAX) return setErr(`${file.name}: ไฟล์ใหญ่เกิน 10 MB`);
    setNewPlan(file);
  }

  function save(draft: boolean) {
    setErr(null);
    if (!draft && !check && (comp.missing.length || comp.short.length)) { setCheck(true); window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }); return; }
    start(async () => {
      const r = await savePlc(f.id ?? null, { ...f, draft });
      if (!r.ok) return setErr(r.error);
      const id = r.id;
      // อัปโหลดไฟล์ใหม่หลังได้รหัสบันทึก
      if (newPhotos.length || newPlan || photos.join() !== init.photos.join() || plan !== init.plan_file) {
        const sb = supabaseBrowser();
        const up = async (file: File, mime: string) => {
          const path = `${id}/${Date.now()}-${encodeFileName(file.name)}`;
          const { error } = await sb.storage.from("plc-files").upload(path, file, { contentType: mime });
          return error ? null : path;
        };
        const added: string[] = [];
        for (const p of newPhotos) { const path = await up(p, IMG_MIME[ext(p.name)]); if (path) added.push(path); else setErr(`${p.name}: อัปโหลดไม่สำเร็จ`); }
        let planPath = plan;
        if (newPlan) planPath = (await up(newPlan, PLAN_MIME[ext(newPlan.name)])) ?? plan;
        const fr = await setPlcFiles(id, { photos: [...photos, ...added], plan_file: planPath });
        if (!fr.ok) setErr(fr.error);
        // ไฟล์เดิมที่ถูกเอาออก
        const removed = [...init.photos.filter((p) => !photos.includes(p)), ...(init.plan_file && init.plan_file !== planPath ? [init.plan_file] : [])].filter((p) => p.startsWith(`${id}/`));
        if (removed.length) await sb.storage.from("plc-files").remove(removed);
      }
      router.push(`/plc/${id}`);
      router.refresh();
    });
  }
  function remove() {
    if (!f.id || !confirm("ลบบันทึก PLC นี้? ลบแล้วกู้คืนไม่ได้")) return;
    start(async () => {
      const r = await deletePlc(f.id!);
      if (!r.ok) return setErr(r.error);
      router.push("/plc");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {certified && <p className="rounded-xl bg-amber-50 p-3 font-medium text-amber-900">บันทึกนี้รับรองแล้ว — การแก้ไขทำได้เฉพาะผู้บริหาร/หัวหน้าวิชาการ</p>}

      {/* ส่วนหัว */}
      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">ข้อมูลกิจกรรม</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ชื่อกลุ่ม PLC" htmlFor="p-group" required><input id="p-group" className={input} maxLength={200} placeholder="เช่น กลุ่มครูภาษาไทย ป.1–3" value={f.group_name ?? ""} onChange={(e) => set({ group_name: e.target.value })} /></Field>
          <Field label="กลุ่มสาระการเรียนรู้" htmlFor="p-area">
            <select id="p-area" className={input} value={f.learning_area ?? ""} onChange={(e) => set({ learning_area: e.target.value || null })}>
              <option value="">— ไม่ระบุ / หลายกลุ่มสาระ —</option>
              {LEARNING_AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
              {f.learning_area && !(LEARNING_AREAS as readonly string[]).includes(f.learning_area) && <option value={f.learning_area}>{f.learning_area}</option>}
            </select>
          </Field>
          <div className="sm:col-span-2"><Field label="ชื่อกิจกรรม" htmlFor="p-title" required><input id="p-title" className={input} maxLength={300} placeholder="เช่น การแก้ปัญหานักเรียนอ่านไม่คล่อง" value={f.title ?? ""} onChange={(e) => set({ title: e.target.value })} /></Field></div>
          <Field label="ครั้งที่" htmlFor="p-round"><input id="p-round" type="number" min={1} max={99} inputMode="numeric" className={input} value={f.round_no ?? ""} onChange={(e) => set({ round_no: e.target.value ? Number(e.target.value) : null })} /></Field>
          <Field label="วันที่" htmlFor="p-date" required><ThaiDateInput id="p-date" value={f.act_date ?? ""} quick onChange={(d) => set({ act_date: d })} /></Field>
          <Field label="เวลาเริ่ม" htmlFor="p-st"><input id="p-st" type="time" className={input} value={f.start_time?.slice(0, 5) ?? ""} onChange={(e) => set({ start_time: e.target.value || null })} /></Field>
          <Field label="เวลาสิ้นสุด" htmlFor="p-et" hint={hours ? `รวม ${hours} ชั่วโมง` : "ใช้คำนวณชั่วโมง PLC"}><input id="p-et" type="time" className={input} value={f.end_time?.slice(0, 5) ?? ""} onChange={(e) => set({ end_time: e.target.value || null })} /></Field>
          <Field label="สถานที่" htmlFor="p-loc"><input id="p-loc" className={input} maxLength={300} placeholder="เช่น ห้องประชุมโรงเรียน" value={f.location ?? ""} onChange={(e) => set({ location: e.target.value })} /></Field>
          <Field label="ตำแหน่งผู้บันทึก (ใต้ลายมือชื่อ)" htmlFor="p-pos"><input id="p-pos" className={input} maxLength={200} placeholder="เช่น ครู" value={f.recorder_position ?? ""} onChange={(e) => set({ recorder_position: e.target.value })} /></Field>
        </div>
      </Card>

      {/* ประเภทหัวข้อ + วงจร */}
      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">ประเภทหัวข้อ</h2>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="ประเภทหัวข้อ">
          {Object.entries(TOPIC_TYPES).map(([k, t]) => (
            <button key={k} type="button" role="radio" aria-checked={f.topic_type === k} onClick={() => set({ topic_type: k })}
              className={`min-h-11 rounded-full border-2 px-3 py-1.5 text-sm font-semibold ${f.topic_type === k ? "text-white" : "bg-white"}`}
              style={f.topic_type === k ? { background: t.color, borderColor: t.color } : { borderColor: t.color, color: t.color }}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ขั้นของวงจร PLC (ไม่บังคับ)" htmlFor="p-step" hint="ค้นหาปัญหา → ออกแบบ/ลงมือ → สะท้อนผล">
            <select id="p-step" className={input} value={f.cycle_step ?? ""} onChange={(e) => set({ cycle_step: e.target.value || null })}>
              <option value="">— ไม่ระบุ (บันทึกครั้งเดียวจบ) —</option>
              {Object.entries(CYCLE_STEPS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          {f.cycle_step && f.cycle_step !== "problem" && (
            <Field label="ต่อจากบันทึก" htmlFor="p-prev" hint="เลือกบันทึกขั้นก่อนหน้า เพื่อเชื่อมวงจร">
              <select id="p-prev" className={input} value={f.prev_id ?? ""} onChange={(e) => set({ prev_id: e.target.value || null })}>
                <option value="">— ไม่เชื่อม —</option>
                {prev && !recent.some((r) => r.id === prev.id) && <option value={prev.id}>{formatThaiDate(prev.act_date)} · {prev.title}</option>}
                {recent.filter((r) => r.id !== f.id).map((r) => <option key={r.id} value={r.id}>{formatThaiDate(r.act_date)} · {r.title}{r.cycle_step ? ` (${CYCLE_STEPS[r.cycle_step]?.short})` : ""}</option>)}
              </select>
            </Field>
          )}
        </div>
        {prev && f.prev_id === prev.id && f.cycle_step === "reflect" && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
            <p className="font-bold text-emerald-900">เป้าหมาย/ปัญหาจากขั้นก่อนหน้า ({formatThaiDate(prev.act_date)})</p>
            <p className="mt-1 whitespace-pre-wrap">{prev.issue || "—"}</p>
            {prev.activity && <><p className="mt-2 font-bold text-emerald-900">สิ่งที่วางแผนไว้</p><p className="mt-1 whitespace-pre-wrap">{prev.activity}</p></>}
            <p className="mt-2 text-emerald-800">ข้อ 5 ควรเทียบผลที่เกิดขึ้นจริงกับเป้าหมายนี้</p>
          </div>
        )}
      </Card>

      {/* ข้อมูลแผน/การนิเทศ */}
      {tt.lesson && (
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">{tt.supervision ? "ข้อมูลการนิเทศ" : "แผนการจัดการเรียนรู้ที่พิจารณา"}</h2>
          {tt.supervision && (
            <Field label="เชื่อมกับบันทึกการนิเทศภายใน" htmlFor="p-sup" hint={supervisions.length ? "เลือกแล้วจะเติมครู วิชา ชั้น และวันที่ให้" : "ยังไม่มีรายการนิเทศที่เห็นได้"}>
              <select id="p-sup" className={input} value={f.supervision_id ?? ""} onChange={(e) => pickSupervision(e.target.value)}>
                <option value="">— ไม่เชื่อม —</option>
                {supervisions.map((s) => <option key={s.id} value={s.id}>{formatThaiDate(s.obs_date)} · {s.teacher} · {s.subject_label} {s.room_label}</option>)}
              </select>
            </Field>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tt.supervision ? "ครูผู้รับการนิเทศ" : "ครูต้นแบบ (Model Teacher)"} htmlFor="p-model">
              <select id="p-model" className={input} value={f.model_staff_id ?? ""} onChange={(e) => { const s = staff.find((x) => x.id === e.target.value); set({ model_staff_id: s?.id ?? null, model_name: s?.name ?? null }); }}>
                <option value="">— เลือก —</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="รายวิชา" htmlFor="p-subj"><input id="p-subj" className={input} maxLength={200} value={f.subject_label ?? ""} onChange={(e) => set({ subject_label: e.target.value })} /></Field>
            <Field label="ชั้น" htmlFor="p-class"><input id="p-class" className={input} maxLength={60} placeholder="เช่น ป.4/1" value={f.class_label ?? ""} onChange={(e) => set({ class_label: e.target.value })} /></Field>
            <Field label="เรื่อง/หน่วยการเรียนรู้" htmlFor="p-topic"><input id="p-topic" className={input} maxLength={300} value={f.lesson_topic ?? ""} onChange={(e) => set({ lesson_topic: e.target.value })} /></Field>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold">รายการพิจารณาแผน <span className="font-normal text-muted">(บันทึกข้อสังเกตแต่ละข้อ)</span></legend>
            {PLAN_CHECK.map((label, i) => (
              <label key={i} className="flex flex-col gap-1 text-sm">
                <span className="font-semibold">{i + 1}. {label}</span>
                <input className={input} maxLength={600} placeholder="เช่น ครบถ้วน / ควรเพิ่ม…" value={f.plan_check?.[String(i)] ?? ""}
                  onChange={(e) => set({ plan_check: { ...(f.plan_check ?? {}), [String(i)]: e.target.value } })} />
              </label>
            ))}
          </fieldset>
          <FileSlot label="ไฟล์แผนการจัดการเรียนรู้" path={plan} file={newPlan} url={plan ? fileUrls[plan] : undefined}
            onPick={pickPlan} onClear={() => { setPlan(null); setNewPlan(null); }} />
        </Card>
      )}

      {/* แบบบันทึก 7 ข้อ */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">บันทึกกิจกรรม 7 ข้อ</h2>
          <span className="rounded-full px-2.5 py-0.5 text-sm font-bold text-white" style={{ background: tt.color }}>{tt.label}</span>
        </div>
        {PLC_ITEMS.map((it) => (
          <ItemBox key={it.key} no={it.no} label={it.label} k={it.key} value={f[it.key] ?? ""} guide={tt.guide[it.key]}
            onChange={(v) => set({ [it.key]: v } as Partial<PlcFormInit>)}
            extra={
              it.key === "cause" ? (
                <Button size="sm" variant="ghost" onClick={() => setWhy((x) => !x)}><Question size={18} /> ช่วยคิด: ถาม “ทำไม” 5 ครั้ง</Button>
              ) : it.key === "principle" ? (
                <div className="flex flex-wrap gap-1.5" aria-label="หลักการที่ใช้บ่อย">
                  {tt.principles.map((p) => (
                    <button key={p} type="button" className="min-h-9 rounded-full border border-line bg-white px-3 py-1 text-sm hover:bg-slate-50"
                      onClick={() => set({ principle: (f.principle ?? "").includes(p) ? f.principle : `${(f.principle ?? "").trim()}${f.principle?.trim() ? "\n" : ""}${p}: ` })}>
                      + {p}
                    </button>
                  ))}
                </div>
              ) : null
            }
            below={it.key === "cause" && why ? <FiveWhys issue={f.issue ?? ""} onUse={(t) => { set({ cause: `${(f.cause ?? "").trim()}${f.cause?.trim() ? "\n" : ""}${t}` }); setWhy(false); }} /> : null}
          />
        ))}

        {/* ข้อ 7 รูปภาพ */}
        <div className="flex flex-col gap-2">
          <p className="font-bold">7. รูปภาพประกอบ <span className="font-normal text-muted">(ไม่เกิน 6 รูป)</span></p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {photos.map((p) => (
              <div key={p} className="relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {fileUrls[p] || p.startsWith("https://") ? <img src={fileUrls[p] ?? p} alt={decodeFileName(p)} className="size-full object-cover" /> : <span className="p-2 text-sm">{decodeFileName(p)}</span>}
                <button type="button" aria-label="เอารูปนี้ออก" className="absolute right-1 top-1 flex size-9 items-center justify-center rounded-full bg-black/60 text-white" onClick={() => setPhotos((x) => x.filter((y) => y !== p))}><X size={18} /></button>
              </div>
            ))}
            {newPhotos.map((p, i) => (
              <div key={`${p.name}-${i}`} className="relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-100">
                <PreviewImg file={p} />
                <button type="button" aria-label="เอารูปนี้ออก" className="absolute right-1 top-1 flex size-9 items-center justify-center rounded-full bg-black/60 text-white" onClick={() => setNewPhotos((x) => x.filter((_, j) => j !== i))}><X size={18} /></button>
              </div>
            ))}
            {photos.length + newPhotos.length < 6 && (
              <label className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line text-muted hover:bg-slate-50">
                <UploadSimple size={28} /><span className="text-sm font-semibold">เพิ่มรูป</span>
                <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
              </label>
            )}
          </div>
          <Field label="ลิงก์วิดีโอ (ถ้ามี)" htmlFor="p-video" hint="เช่น YouTube หรือ Google Drive"><input id="p-video" type="url" className={input} placeholder="https://" value={f.video_url ?? ""} onChange={(e) => set({ video_url: e.target.value })} /></Field>
        </div>
      </Card>

      <Members members={f.members} staff={staff} onChange={(members) => set({ members })} />

      {/* ตรวจความครบถ้วน */}
      {check && (comp.missing.length > 0 || comp.short.length > 0) && (
        <Card className="flex flex-col gap-2 border-2 border-amber-300 bg-amber-50">
          <p className="flex items-center gap-2 font-bold text-amber-900"><Warning size={22} /> ตรวจความครบถ้วนก่อนส่ง</p>
          {comp.missing.length > 0 && <p>ยังไม่ได้กรอก: {comp.missing.join(" · ")}</p>}
          {comp.short.length > 0 && <p>ควรเขียนเพิ่ม (สั้นเกินไป): {comp.short.join(" · ")}</p>}
          <p className="text-sm text-amber-900">กด “ส่งบันทึก” อีกครั้งเพื่อส่งตามนี้ หรือ “บันทึกร่าง” แล้วกลับมาเติมภายหลัง</p>
        </Card>
      )}
      {check && !comp.missing.length && !comp.short.length && <p className="flex items-center gap-2 font-semibold text-emerald-700"><CheckCircle size={22} /> กรอกครบทุกข้อแล้ว</p>}

      {err && <p role="alert" className="font-medium text-red-700">{err}</p>}
      <div className="sticky bottom-[calc(var(--nav-h)+0.5rem)] z-10 flex flex-wrap gap-2 rounded-2xl border border-line bg-white/95 p-3 shadow-lg backdrop-blur">
        <Button onClick={() => save(false)} disabled={pending}>{pending ? "กำลังบันทึก…" : certified ? "บันทึกการแก้ไข" : "ส่งบันทึก"}</Button>
        {!certified && <Button variant="secondary" onClick={() => save(true)} disabled={pending}>บันทึกร่าง</Button>}
        <Button variant="ghost" onClick={() => router.back()} disabled={pending}>ยกเลิก</Button>
        <div className="flex-1" />
        {f.id && canDelete && <Button variant="ghost" className="text-red-700" onClick={remove} disabled={pending}><Trash size={18} /> ลบ</Button>}
      </div>
    </div>
  );
}

function ItemBox({ no, label, k, value, guide, onChange, extra, below }: {
  no: number; label: string; k: PlcItemKey; value: string; guide: { hint: string; examples?: string[] };
  onChange: (v: string) => void; extra?: React.ReactNode; below?: React.ReactNode;
}) {
  const [ex, setEx] = useState(false);
  const max = k === "activity" ? 12000 : 8000;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`p-${k}`} className="font-bold">{no}. {label}</label>
      <p className="flex items-start gap-1.5 text-sm text-muted"><Lightbulb size={18} className="mt-0.5 shrink-0 text-amber-500" />{guide.hint}
        {guide.examples?.length ? <button type="button" className="ml-1 shrink-0 font-semibold text-navy-700 underline" onClick={() => setEx((x) => !x)}>{ex ? "ซ่อนตัวอย่าง" : "ดูตัวอย่าง"}</button> : null}
      </p>
      {ex && guide.examples?.map((e) => <p key={e} className="rounded-lg bg-slate-50 px-3 py-2 text-sm italic">“{e}”</p>)}
      {extra}
      <textarea id={`p-${k}`} rows={k === "activity" ? 6 : 4} maxLength={max} className={`${input} py-2`} value={value} onChange={(e) => onChange(e.target.value)} />
      {below}
    </div>
  );
}

function FiveWhys({ issue, onUse }: { issue: string; onUse: (t: string) => void }) {
  const [w, setW] = useState<string[]>(["", "", "", "", ""]);
  const filled = w.filter((x) => x.trim());
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3">
      <p className="text-sm font-semibold text-sky-900">เริ่มจากปัญหา แล้วถาม “ทำไม” ต่อจากคำตอบก่อนหน้า จนถึงสาเหตุที่กลุ่มแก้ได้</p>
      {issue.trim() && <p className="text-sm"><b>ปัญหา:</b> {issue.trim().slice(0, 200)}</p>}
      {w.map((v, i) => (i === 0 || w[i - 1].trim()) && (
        <label key={i} className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">ทำไม ครั้งที่ {i + 1}?</span>
          <input className={input} value={v} onChange={(e) => setW((x) => x.map((y, j) => (j === i ? e.target.value : y)))} />
        </label>
      ))}
      <div><Button size="sm" disabled={!filled.length} onClick={() => onUse(`วิเคราะห์ด้วยคำถาม “ทำไม”:\n${filled.map((x, i) => `${i + 1}) ${x.trim()}`).join("\n")}\nสาเหตุหลัก: ${filled[filled.length - 1]?.trim() ?? ""}`)}>ใส่ในข้อ 2</Button></div>
    </div>
  );
}

function Members({ members, staff, onChange }: { members: PlcMemberInput[]; staff: StaffOpt[]; onChange: (m: PlcMemberInput[]) => void }) {
  const [q, setQ] = useState("");
  const [ext, setExt] = useState("");
  const ids = new Set(members.map((m) => m.staff_id).filter(Boolean));
  const qq = q.replace(/\s/g, "");
  const upd = (i: number, p: Partial<PlcMemberInput>) => onChange(members.map((m, j) => (j === i ? { ...m, ...p } : m)));
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">สมาชิกที่เข้าร่วม <span className="text-base font-normal text-muted">({members.length} คน)</span></h2>
      {members.length > 0 && (
        <ol className="flex flex-col divide-y divide-line rounded-xl border border-line">
          {members.map((m, i) => (
            <li key={`${m.staff_id ?? m.name}-${i}`} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="w-6 text-right text-muted">{i + 1}.</span>
              <span className="min-w-40 flex-1 font-medium">{m.name}{!m.staff_id && <span className="ml-1 text-sm text-muted">(บุคคลภายนอก)</span>}</span>
              <select aria-label={`บทบาทของ ${m.name}`} className="min-h-10 rounded-lg border border-line bg-white px-2 text-sm" value={m.role ?? ""} onChange={(e) => upd(i, { role: e.target.value || null })}>
                <option value="">สมาชิก</option>
                {MEMBER_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                {m.role && !(MEMBER_ROLES as readonly string[]).includes(m.role) && <option value={m.role}>{m.role}</option>}
              </select>
              <button type="button" aria-label={`เอา ${m.name} ออก`} className="flex size-10 items-center justify-center rounded-lg text-red-700 hover:bg-red-50" onClick={() => onChange(members.filter((_, j) => j !== i))}><X size={18} /></button>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap gap-2">
        <input aria-label="ค้นหาครูเพื่อเพิ่ม" className={`${input} flex-1`} placeholder="ค้นหาชื่อครูเพื่อเพิ่ม" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {qq && (
        <div className="flex max-h-48 flex-col overflow-y-auto rounded-xl border border-line">
          {staff.filter((s) => !ids.has(s.id) && s.name.replace(/\s/g, "").includes(qq)).slice(0, 20).map((s) => (
            <button key={s.id} type="button" className="min-h-11 px-3 py-2 text-left hover:bg-slate-50" onClick={() => { onChange([...members, { staff_id: s.id, name: s.name, role: null }]); setQ(""); }}>{s.name}</button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <input aria-label="ชื่อบุคคลภายนอก" className={`${input} flex-1`} placeholder="บุคคลภายนอก เช่น ศึกษานิเทศก์ (พิมพ์ชื่อแล้วกดเพิ่ม)" maxLength={200} value={ext} onChange={(e) => setExt(e.target.value)} />
        <Button variant="secondary" disabled={!ext.trim()} onClick={() => { onChange([...members, { staff_id: null, name: ext.trim(), role: "Expert" }]); setExt(""); }}><Plus size={18} /> เพิ่ม</Button>
      </div>
    </Card>
  );
}

function FileSlot({ label, path, file, url, onPick, onClear }: { label: string; path: string | null; file: File | null; url?: string; onPick: (f: File | undefined) => void; onClear: () => void }) {
  const name = file?.name ?? (path ? (path.startsWith("https://") ? "ไฟล์จากระบบเดิม" : decodeFileName(path)) : null);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-semibold">{label}</p>
      {name ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2">
          {url || path?.startsWith("https://") ? <a href={url ?? path!} target="_blank" rel="noreferrer" className="flex-1 font-medium text-navy-700 underline">{name}</a> : <span className="flex-1 font-medium">{name}</span>}
          <button type="button" aria-label="เอาไฟล์ออก" className="flex size-10 items-center justify-center rounded-lg text-red-700 hover:bg-red-50" onClick={onClear}><X size={18} /></button>
        </div>
      ) : (
        <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-line px-3 py-2 text-muted hover:bg-slate-50">
          <UploadSimple size={20} /> เลือกไฟล์ (PDF Word PowerPoint หรือรูป ไม่เกิน 10 MB)
          <input type="file" className="sr-only" accept=".pdf,.doc,.docx,.ppt,.pptx,image/*" onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
    </div>
  );
}

function PreviewImg({ file }: { file: File }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={file.name} className="size-full object-cover" />;
}
