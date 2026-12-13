"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Buildings, FilePdf, Plus, Student, Trash, UploadSimple, User, X } from "@phosphor-icons/react";
import { Button, Card, Field } from "@/components/ui";
import { ThaiDateInput } from "@/components/thai-date-input";
import { supabaseBrowser } from "@/lib/supabase/client";
import { encodeFileName } from "@/lib/schedule";
import { CATEGORIES, LEVELS, PERSON_ROLES, RESULTS, SAR_ORDER, SAR_STANDARDS, SCHOOL_CATEGORIES, validate, type AchPerson } from "@/lib/achievements";
import { deleteAchievement, saveAchievement, searchStudents, setAchievementFiles, type AchInput } from "./actions";

const input = "min-h-11 w-full rounded-xl border border-line bg-white px-3 text-base";
const IMG_MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const CERT_MIME: Record<string, string> = { pdf: "application/pdf", ...IMG_MIME };
const MAX = 10 * 1024 * 1024;
const ext = (n: string) => n.split(".").pop()?.toLowerCase() ?? "";

export type StaffOpt = { id: string; name: string };
export type AchFormInit = AchInput & { id?: string; status?: string; certificate: string | null; photos: string[] };

export function AchievementForm({ init, staff, fileUrls, canDelete, reviewer }: {
  init: AchFormInit; staff: StaffOpt[]; fileUrls: Record<string, string>; canDelete: boolean; reviewer: boolean;
}) {
  const router = useRouter();
  const [f, setF] = useState<AchFormInit>(init);
  const set = (p: Partial<AchFormInit>) => setF((x) => ({ ...x, ...p }));
  const [photos, setPhotos] = useState<string[]>(init.photos);
  const [newPhotos, setNewPhotos] = useState<File[]>([]);
  const [cert, setCert] = useState<string | null>(init.certificate);
  const [newCert, setNewCert] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cat = CATEGORIES[f.category] ?? CATEGORIES.other;
  const schoolCat = SCHOOL_CATEGORIES.has(f.category);
  const verified = init.status === "verified";

  function addPhotos(files: FileList | null) {
    if (!files) return;
    const ok: File[] = [];
    for (const file of Array.from(files)) {
      if (!IMG_MIME[ext(file.name)]) { setErr(`${file.name}: รองรับเฉพาะไฟล์รูปภาพ`); continue; }
      if (file.size > MAX) { setErr(`${file.name}: ไฟล์ใหญ่เกิน 10 MB`); continue; }
      ok.push(file);
    }
    const room = 6 - photos.length - newPhotos.length;
    if (ok.length > room) setErr("ภาพได้ไม่เกิน 6 ภาพ");
    setNewPhotos((x) => [...x, ...ok.slice(0, Math.max(0, room))]);
  }
  function pickCert(file: File | undefined) {
    if (!file) return;
    if (!CERT_MIME[ext(file.name)]) return setErr(`${file.name}: รองรับ PDF และรูปภาพ`);
    if (file.size > MAX) return setErr(`${file.name}: ไฟล์ใหญ่เกิน 10 MB`);
    setNewCert(file);
  }

  function save() {
    setErr(null);
    const bad = validate({ ...f, for_school: f.for_school || schoolCat });
    if (bad) return setErr(bad);
    start(async () => {
      const r = await saveAchievement(f.id ?? null, { ...f, for_school: f.for_school || schoolCat });
      if (!r.ok) return setErr(r.error);
      const id = r.id;
      if (newPhotos.length || newCert || photos.join() !== init.photos.join() || cert !== init.certificate) {
        const sb = supabaseBrowser();
        const up = async (file: File, mime: string) => {
          const path = `${id}/${Date.now()}-${encodeFileName(file.name)}`;
          const { error } = await sb.storage.from("achievement-files").upload(path, file, { contentType: mime });
          return error ? null : path;
        };
        const added: string[] = [];
        for (const p of newPhotos) { const path = await up(p, IMG_MIME[ext(p.name)]); if (path) added.push(path); else setErr(`${p.name}: อัปโหลดไม่สำเร็จ`); }
        let certPath = cert;
        if (newCert) certPath = (await up(newCert, CERT_MIME[ext(newCert.name)])) ?? cert;
        const fr = await setAchievementFiles(id, { photos: [...photos, ...added], certificate: certPath });
        if (!fr.ok) setErr(fr.error);
        const removed = [...init.photos.filter((p) => !photos.includes(p)), ...(init.certificate && init.certificate !== certPath ? [init.certificate] : [])]
          .filter((p) => p.startsWith(`${id}/`));
        if (removed.length) await sb.storage.from("achievement-files").remove(removed);
      }
      router.push(`/achievements/${id}`);
      router.refresh();
    });
  }
  function remove() {
    if (!f.id || !confirm("ลบผลงานนี้? ลบแล้วกู้คืนไม่ได้")) return;
    start(async () => {
      const r = await deleteAchievement(f.id!);
      if (!r.ok) return setErr(r.error);
      router.push("/achievements");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {verified && <p className="rounded-xl bg-amber-50 p-3 font-medium text-amber-900">ผลงานนี้ยืนยันแล้ว — แก้ไขได้เฉพาะผู้ตรวจสอบผลงาน</p>}
      {init.status === "rejected" && <p className="rounded-xl bg-red-50 p-3 font-medium text-red-900">ผลงานถูกส่งคืนให้แก้ไข — แก้แล้วกดบันทึก ระบบจะส่งตรวจใหม่</p>}

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">ข้อมูลผลงาน</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ประเภทผลงาน" htmlFor="a-cat" required>
            <select id="a-cat" className={input} value={f.category} onChange={(e) => set({ category: e.target.value, for_school: SCHOOL_CATEGORIES.has(e.target.value) || f.for_school })}>
              {Object.entries(CATEGORIES).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
            </select>
          </Field>
          <Field label="ระดับ" htmlFor="a-level">
            <select id="a-level" className={input} value={f.level ?? ""} onChange={(e) => set({ level: e.target.value || null })}>
              <option value="">— ไม่ระบุ —</option>
              {Object.entries(LEVELS).map(([k, l]) => <option key={k} value={k}>{l.label}</option>)}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="ชื่อผลงาน / รางวัล" htmlFor="a-title" required hint="เขียนตามที่ปรากฏในเกียรติบัตร">
              <input id="a-title" className={input} maxLength={300} placeholder="เช่น การแข่งขันคัดลายมือสื่อภาษาไทย ป.4–6" value={f.title} onChange={(e) => set({ title: e.target.value })} />
            </Field>
          </div>
          {cat.result ? (
            <>
              <Field label="ผลที่ได้" htmlFor="a-result">
                <select id="a-result" className={input} value={f.result ?? ""} onChange={(e) => set({ result: e.target.value || null })}>
                  <option value="">— ไม่ระบุ —</option>
                  {Object.entries(RESULTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </Field>
              {f.result === "other" ? (
                <Field label="ระบุผลที่ได้" htmlFor="a-note" required><input id="a-note" className={input} maxLength={200} placeholder="เช่น รางวัลดีเด่น" value={f.result_note ?? ""} onChange={(e) => set({ result_note: e.target.value })} /></Field>
              ) : <div className="hidden sm:block" />}
            </>
          ) : (
            <div className="sm:col-span-2">
              <Field label="ผล / บทบาท (ถ้ามี)" htmlFor="a-note2"><input id="a-note2" className={input} maxLength={200} placeholder={f.category === "quality" ? "เช่น ผ่านการประเมิน ระดับดีเยี่ยม" : f.category === "speaker" ? "เช่น วิทยากรอบรมการสอนอ่าน" : "เช่น ทุนเรียนดี"} value={f.result_note ?? ""} onChange={(e) => set({ result_note: e.target.value })} /></Field>
            </div>
          )}
          <Field label="ชื่อรายการ / กิจกรรม" htmlFor="a-event"><input id="a-event" className={input} maxLength={300} placeholder="เช่น งานศิลปหัตถกรรมนักเรียน ครั้งที่ 72" value={f.event_name ?? ""} onChange={(e) => set({ event_name: e.target.value })} /></Field>
          <Field label="หน่วยงานผู้จัด / ผู้มอบ" htmlFor="a-org"><input id="a-org" className={input} maxLength={300} placeholder="เช่น สพป.แพร่ เขต 1" value={f.organizer ?? ""} onChange={(e) => set({ organizer: e.target.value })} /></Field>
          <Field label="วันที่ได้รับ (ตามเกียรติบัตร)" htmlFor="a-date" required><ThaiDateInput id="a-date" value={f.award_date} onChange={(v) => set({ award_date: v })} /></Field>
          <Field label="ลิงก์ (ถ้ามี)" htmlFor="a-link" hint="เช่น ข่าวประชาสัมพันธ์ ประกาศผล"><input id="a-link" type="url" className={input} maxLength={500} placeholder="https://" value={f.link_url ?? ""} onChange={(e) => set({ link_url: e.target.value })} /></Field>
          <div className="sm:col-span-2">
            <Field label="รายละเอียดเพิ่มเติม" htmlFor="a-desc"><textarea id="a-desc" rows={3} maxLength={4000} className={`${input} py-2`} value={f.description ?? ""} onChange={(e) => set({ description: e.target.value })} /></Field>
          </div>
        </div>
      </Card>

      <People people={f.people} staff={staff} onChange={(people) => set({ people })} />

      <Card className="flex flex-col gap-3">
        <label className="flex min-h-11 items-start gap-3">
          <input type="checkbox" className="mt-1 size-5" checked={f.for_school || schoolCat} disabled={schoolCat} onChange={(e) => set({ for_school: e.target.checked })} />
          <span><span className="flex items-center gap-1.5 font-bold"><Buildings size={20} /> นับเป็นผลงานของโรงเรียนด้วย</span>
            <span className="text-sm text-muted">เช่น นักเรียนได้รางวัลในนามโรงเรียน · รางวัลสถานศึกษาและผลการประเมินคุณภาพนับให้อัตโนมัติ</span></span>
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="font-bold">ใช้เป็นหลักฐานมาตรฐานการศึกษา (SAR)</legend>
          <div className="flex flex-wrap gap-2">
            {SAR_ORDER.map((k) => [k, SAR_STANDARDS[k]] as const).map(([k, l]) => {
              const on = f.sar_standards.includes(k);
              return (
                <button key={k} type="button" aria-pressed={on} onClick={() => set({ sar_standards: on ? f.sar_standards.filter((x) => x !== k) : [...f.sar_standards, k] })}
                  className={`min-h-11 rounded-xl border px-3 py-1.5 text-left text-sm ${on ? "border-amber-700 bg-amber-50 font-semibold text-amber-900" : "border-line bg-white"}`}>{l}</button>
              );
            })}
          </div>
        </fieldset>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">หลักฐาน</h2>
        <div className="flex flex-col gap-2">
          <p className="font-semibold">เกียรติบัตร / หนังสือรับรอง <span className="font-normal text-muted">(PDF หรือภาพ ไม่เกิน 10 MB)</span></p>
          {(cert || newCert) ? (
            <div className="flex items-center gap-2 rounded-xl border border-line px-3 py-2">
              <FilePdf size={22} className="text-red-700" />
              {newCert ? <span className="flex-1 truncate">{newCert.name}</span>
                : <a href={fileUrls[cert!] ?? cert!} target="_blank" rel="noreferrer" className="flex-1 truncate font-semibold text-navy-700 underline">เปิดไฟล์เดิม</a>}
              <button type="button" aria-label="เอาไฟล์เกียรติบัตรออก" className="flex size-10 items-center justify-center rounded-lg text-red-700 hover:bg-red-50" onClick={() => { setNewCert(null); setCert(null); }}><X size={18} /></button>
            </div>
          ) : (
            <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line px-4 py-2 font-semibold">
              <UploadSimple size={20} /> เลือกไฟล์เกียรติบัตร
              <input type="file" className="sr-only" accept=".pdf,image/*" onChange={(e) => pickCert(e.target.files?.[0])} />
            </label>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <p className="font-semibold">ภาพกิจกรรม / ภาพรับรางวัล <span className="font-normal text-muted">(ไม่เกิน 6 ภาพ)</span></p>
          <div className="flex flex-wrap gap-2">
            {photos.map((p) => (
              <div key={p} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrls[p] ?? p} alt="ภาพผลงาน" className="size-24 rounded-xl object-cover" />
                <button type="button" aria-label="เอาภาพออก" className="absolute -right-2 -top-2 flex size-8 items-center justify-center rounded-full bg-white text-red-700 shadow" onClick={() => setPhotos((x) => x.filter((y) => y !== p))}><X size={16} /></button>
              </div>
            ))}
            {newPhotos.map((p, i) => (
              <div key={`${p.name}-${i}`} className="relative flex size-24 items-center justify-center rounded-xl bg-slate-100 p-1 text-center text-xs">{p.name}
                <button type="button" aria-label={`เอา ${p.name} ออก`} className="absolute -right-2 -top-2 flex size-8 items-center justify-center rounded-full bg-white text-red-700 shadow" onClick={() => setNewPhotos((x) => x.filter((_, j) => j !== i))}><X size={16} /></button>
              </div>
            ))}
            {photos.length + newPhotos.length < 6 && (
              <label className="flex size-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-sm font-semibold">
                <Plus size={22} /> เพิ่มภาพ
                <input type="file" className="sr-only" accept="image/*" multiple onChange={(e) => addPhotos(e.target.files)} />
              </label>
            )}
          </div>
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">การเผยแพร่</h2>
        <label className="flex min-h-11 items-start gap-3">
          <input type="checkbox" className="mt-1 size-5" checked={f.publish} onChange={(e) => set({ publish: e.target.checked, photo_consent: e.target.checked && f.photo_consent })} />
          <span><span className="font-bold">แสดงในทำเนียบเกียรติยศของโรงเรียน (หน้าสาธารณะ)</span>
            <span className="block text-sm text-muted">แสดงเมื่อผู้ตรวจสอบยืนยันแล้ว · นักเรียนแสดงเฉพาะชื่อจริงและชั้นเรียน ไม่แสดงนามสกุล</span></span>
        </label>
        {f.publish && (
          <label className="ml-8 flex min-h-11 items-start gap-3">
            <input type="checkbox" className="mt-1 size-5" checked={f.photo_consent} onChange={(e) => set({ photo_consent: e.target.checked })} />
            <span><span className="font-bold">แสดงภาพด้วย</span>
              <span className="block text-sm text-muted">ติ๊กเมื่อได้รับความยินยอมจากผู้ปกครองของนักเรียนทุกคนในภาพแล้วเท่านั้น</span></span>
          </label>
        )}
      </Card>

      {err && <p role="alert" className="rounded-xl bg-red-50 p-3 font-medium text-red-800">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="lg" onClick={save} disabled={pending || (verified && !reviewer)}>{pending ? "กำลังบันทึก…" : init.id ? "บันทึกการแก้ไข" : "บันทึกและส่งตรวจ"}</Button>
        <Button variant="ghost" size="lg" onClick={() => router.back()} disabled={pending}>ยกเลิก</Button>
        {f.id && canDelete && <Button variant="ghost" className="ml-auto text-red-700" onClick={remove} disabled={pending}><Trash size={18} /> ลบ</Button>}
      </div>
    </div>
  );
}

function People({ people, staff, onChange }: { people: AchPerson[]; staff: StaffOpt[]; onChange: (p: AchPerson[]) => void }) {
  const [mode, setMode] = useState<"student" | "staff" | "external">("student");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ id: string; name: string; class_label: string }[]>([]);
  const [searching, setSearching] = useState(false);
  const upd = (i: number, p: Partial<AchPerson>) => onChange(people.map((m, j) => (j === i ? { ...m, ...p } : m)));
  const has = new Set(people.map((p) => p.student_id ?? p.staff_id).filter(Boolean));
  const qq = q.replace(/\s/g, "");

  useEffect(() => {
    if (mode !== "student" || q.trim().length < 2) { setFound([]); return; }
    let live = true;
    setSearching(true);
    const t = setTimeout(async () => {
      const r = await searchStudents(q);
      if (live) { setFound(r); setSearching(false); }
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [q, mode]);

  const add = (p: AchPerson) => { onChange([...people, p]); setQ(""); };
  const tabs = [
    { id: "student" as const, label: "นักเรียน", icon: <Student size={18} /> },
    { id: "staff" as const, label: "ครู / บุคลากร", icon: <User size={18} /> },
    { id: "external" as const, label: "บุคคลภายนอก", icon: <Plus size={18} /> },
  ];

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">ผู้ได้รับผลงานและผู้เกี่ยวข้อง <span className="text-base font-normal text-muted">({people.length} คน)</span></h2>
      <p className="text-sm text-muted">ผลงานจะไปแสดงในแฟ้มผลงานของทุกคนในรายการนี้ — ไม่ต้องบันทึกซ้ำ เช่น นักเรียน 3 คนกับครูผู้ฝึกสอน 2 คน</p>
      {people.length > 0 && (
        <ol className="flex flex-col divide-y divide-line rounded-xl border border-line">
          {people.map((p, i) => (
            <li key={`${p.student_id ?? p.staff_id ?? p.name}-${i}`} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="w-6 text-right text-muted">{i + 1}.</span>
              <span className="min-w-40 flex-1 font-medium">{p.name}
                <span className="ml-1 text-sm font-normal text-muted">{p.kind === "student" ? `(นักเรียน${p.class_label ? ` ${p.class_label}` : ""})` : p.kind === "staff" ? "(บุคลากร)" : "(บุคคลภายนอก)"}</span>
              </span>
              <select aria-label={`บทบาทของ ${p.name}`} className="min-h-10 rounded-lg border border-line bg-white px-2 text-sm" value={p.role} onChange={(e) => upd(i, { role: e.target.value })}>
                {Object.entries(PERSON_ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <button type="button" aria-label={`เอา ${p.name} ออก`} className="flex size-10 items-center justify-center rounded-lg text-red-700 hover:bg-red-50" onClick={() => onChange(people.filter((_, j) => j !== i))}><X size={18} /></button>
            </li>
          ))}
        </ol>
      )}
      <div role="tablist" aria-label="เพิ่มผู้เกี่ยวข้อง" className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={mode === t.id} onClick={() => { setMode(t.id); setQ(""); }}
            className={`flex min-h-11 items-center gap-1.5 rounded-xl border px-3 font-semibold ${mode === t.id ? "border-amber-700 bg-amber-50 text-amber-900" : "border-line bg-white"}`}>{t.icon}{t.label}</button>
        ))}
      </div>
      {mode === "external" ? (
        <div className="flex flex-wrap gap-2">
          <input aria-label="ชื่อบุคคลภายนอก" className={`${input} flex-1`} maxLength={200} placeholder="พิมพ์ชื่อแล้วกดเพิ่ม" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button variant="secondary" disabled={!q.trim()} onClick={() => add({ kind: "external", student_id: null, staff_id: null, name: q.trim(), class_label: null, role: "other" })}><Plus size={18} /> เพิ่ม</Button>
        </div>
      ) : (
        <>
          <input aria-label={mode === "student" ? "ค้นหานักเรียน" : "ค้นหาครู"} className={input} value={q} onChange={(e) => setQ(e.target.value)}
            placeholder={mode === "student" ? "พิมพ์ชื่อ นามสกุล หรือเลขประจำตัวนักเรียน (อย่างน้อย 2 ตัวอักษร)" : "พิมพ์ชื่อครู"} />
          {mode === "student" && q.trim().length >= 2 && (
            <div className="flex max-h-56 flex-col overflow-y-auto rounded-xl border border-line">
              {searching && <p className="px-3 py-2 text-sm text-muted">กำลังค้นหา…</p>}
              {!searching && !found.length && <p className="px-3 py-2 text-sm text-muted">ไม่พบนักเรียนที่กำลังศึกษาชื่อนี้</p>}
              {found.filter((s) => !has.has(s.id)).map((s) => (
                <button key={s.id} type="button" className="flex min-h-11 items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50"
                  onClick={() => add({ kind: "student", student_id: s.id, staff_id: null, name: s.name, class_label: s.class_label, role: "awardee" })}>
                  <span>{s.name}</span><span className="text-sm text-muted">{s.class_label}</span>
                </button>
              ))}
            </div>
          )}
          {mode === "staff" && qq && (
            <div className="flex max-h-56 flex-col overflow-y-auto rounded-xl border border-line">
              {staff.filter((s) => !has.has(s.id) && s.name.replace(/\s/g, "").includes(qq)).slice(0, 20).map((s) => (
                <button key={s.id} type="button" className="min-h-11 px-3 py-2 text-left hover:bg-slate-50"
                  onClick={() => add({ kind: "staff", student_id: null, staff_id: s.id, name: s.name, class_label: null, role: people.some((p) => p.kind === "student") ? "coach" : "awardee" })}>{s.name}</button>
              ))}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
