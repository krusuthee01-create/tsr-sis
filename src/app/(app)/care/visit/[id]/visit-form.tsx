"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, MapPin, Trash, WarningCircle } from "@phosphor-icons/react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { VISIT_OPTIONS, type VisitData } from "@/lib/care";
import { compressImage as compress } from "@/lib/image-compress";
import { Card, SectionTitle } from "@/components/ui";
import { useToast } from "@/components/toast";
import { ThaiDateInput } from "@/components/thai-date-input";
import { ACCURACY_WARN_M, directionsUrl, distanceM, formatAccuracy, formatDistance, geoErrorText } from "@/lib/geo";

export type Visit = {
  id: string | null; visit_date: string; data: VisitData; household_size: number | null; monthly_income: number | null;
  latitude: number | null; longitude: number | null; accuracy_m: number | null; photos: { path: string; url: string }[];
};

const MAX_PHOTOS = 3;
function Choice({ label, options, value, onChange }: { label: string; options: readonly string[]; value?: string; onChange: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(value === o ? "" : o)}
            className={`min-h-11 rounded-xl border-[1.5px] px-3 text-sm font-semibold ${value === o ? "border-pink-600 bg-pink-600 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{o}</button>
        ))}
      </div>
    </fieldset>
  );
}

function Multi({ label, options, value = [], onChange, danger }: { label: string; options: readonly string[]; value?: string[]; onChange: (v: string[]) => void; danger?: boolean }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">{label} <span className="font-normal text-muted">(เลือกได้หลายข้อ)</span></legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <button key={o} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
              className={`min-h-11 rounded-xl border-[1.5px] px-3 text-sm font-semibold ${on ? (danger ? "border-red-600 bg-red-600 text-white" : "border-pink-600 bg-pink-600 text-white") : "border-slate-300 bg-white text-slate-700"}`}>{on ? "✓ " : ""}{o}</button>
          );
        })}
      </div>
    </fieldset>
  );
}

function Text({ label, value, onChange, area, ...rest }: { label: string; value?: string | number | null; onChange: (v: string) => void; area?: boolean } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-semibold">{label}
      {area
        ? <textarea className="field-input min-h-24 font-normal" value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
        : <input className="field-input font-normal" value={value ?? ""} onChange={(e) => onChange(e.target.value)} {...rest} />}
    </label>
  );
}

export function VisitForm({ studentId, classroomId, year, visitorId, initial, backHref, home: initialHome }: {
  studentId: string; classroomId: number; year: number; visitorId: string | null; initial: Visit; backHref: string;
  home: { lat: number; lng: number } | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [v, setV] = useState(initial);
  const [d, setD] = useState<VisitData>(initial.data);
  const [newPhotos, setNewPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [home, setHome] = useState(initialHome);
  const [useAsHome, setUseAsHome] = useState(true);
  const [movingHome, setMovingHome] = useState(false);
  const set = <K extends keyof VisitData>(k: K, val: VisitData[K]) => setD((x) => ({ ...x, [k]: val }));
  const keptPhotos = v.photos.filter((p) => !removed.includes(p.path));
  const photoCount = keptPhotos.length + newPhotos.length;
  const perPerson = v.monthly_income && v.household_size ? Math.round(v.monthly_income / v.household_size) : null;

  function locate() {
    if (!navigator.geolocation) return toast("อุปกรณ์นี้ไม่รองรับการระบุตำแหน่ง", "error");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        const acc = Math.round(p.coords.accuracy * 10) / 10;
        setV((x) => ({ ...x, latitude: +p.coords.latitude.toFixed(6), longitude: +p.coords.longitude.toFixed(6), accuracy_m: acc }));
        toast(`ได้ตำแหน่งแล้ว ${formatAccuracy(acc)} (จะบันทึกเมื่อกดบันทึกการเยี่ยมบ้าน)`);
      },
      (e) => { setLocating(false); toast(geoErrorText(e.code), "error"); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  async function addPhotos(files: FileList | null) {
    if (!files) return;
    const room = MAX_PHOTOS - photoCount;
    const list = [...files].slice(0, room);
    if (files.length > room) toast(`แนบรูปได้ไม่เกิน ${MAX_PHOTOS} รูป`, "error");
    try {
      const out = await Promise.all(list.map(async (f) => { const blob = await compress(f); return { blob, url: URL.createObjectURL(blob) }; }));
      setNewPhotos((x) => [...x, ...out]);
    } catch {
      toast("เปิดรูปนี้ไม่ได้ กรุณาเลือกรูป JPG หรือ PNG", "error");
    }
  }

  async function save() {
    if (!v.visit_date) return toast("กรุณาระบุวันที่เยี่ยมบ้าน", "error");
    setBusy(true);
    const sb = supabaseBrowser();
    try {
      const uploaded: string[] = [];
      for (const p of newPhotos) {
        const path = `${studentId}/${crypto.randomUUID()}.jpg`;
        const { error } = await sb.storage.from("home-visits").upload(path, p.blob, { contentType: "image/jpeg" });
        if (error) throw new Error(`อัปโหลดรูปไม่สำเร็จ: ${error.message}`);
        uploaded.push(path);
      }
      const row = {
        student_id: studentId, year, classroom_id: classroomId, visit_date: v.visit_date, visitor_id: visitorId, data: d,
        household_size: v.household_size, monthly_income: v.monthly_income, safety_risk: (d.risks?.length ?? 0) > 0,
        latitude: v.latitude, longitude: v.longitude, accuracy_m: v.accuracy_m, photos: [...keptPhotos.map((p) => p.path), ...uploaded],
      };
      const { error } = v.id ? await sb.from("home_visits").update(row).eq("id", v.id) : await sb.from("home_visits").insert(row);
      if (error) throw new Error(error.message);
      if (removed.length) await sb.storage.from("home-visits").remove(removed);
      toast("บันทึกการเยี่ยมบ้านแล้ว");
      // ยังไม่มีหมุดบ้าน: ใช้ตำแหน่งขณะเยี่ยมเป็นตำแหน่งบ้าน (ครูเลือกเอง)
      if (!home && useAsHome && v.latitude != null && v.longitude != null) {
        const { error: he } = await sb.rpc("home_set", { p_student: studentId, p_lat: v.latitude, p_lng: v.longitude, p_accuracy: v.accuracy_m, p_source: "visit" });
        if (he) toast(`ปักหมุดบ้านไม่สำเร็จ: ${he.message}`, "error"); else toast("ปักหมุดบ้านจากตำแหน่งที่เยี่ยมแล้ว");
      }
      router.push(backHref);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/,/g, "")));
  return (
    <div className="flex flex-col gap-3 pb-28">
      <Card className="flex flex-col gap-4">
        <SectionTitle>1. การเยี่ยมบ้าน</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">วันที่เยี่ยมบ้าน<ThaiDateInput value={v.visit_date} onChange={(x) => setV({ ...v, visit_date: x })} quick /></label>
          <div className="flex flex-col gap-1.5 text-sm font-semibold">ตำแหน่งบ้าน (GPS)
            <button type="button" onClick={locate} disabled={locating} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border-[1.5px] border-pink-600 bg-white font-bold text-pink-700">
              <MapPin size={22} weight="duotone" />{locating ? "กำลังหาตำแหน่ง…" : v.latitude ? "ระบุตำแหน่งใหม่" : "ระบุตำแหน่งปัจจุบัน"}
            </button>
            {v.latitude != null && v.longitude != null && (
              <div className="flex flex-col gap-1.5 font-normal">
                <a className="text-sm text-sky-700 underline" target="_blank" rel="noreferrer" href={directionsUrl({ lat: v.latitude, lng: v.longitude })}>
                  {v.latitude}, {v.longitude}{v.accuracy_m != null ? ` · ความแม่นยำ ${formatAccuracy(v.accuracy_m)}` : ""} · เปิดแผนที่
                </a>
                {v.accuracy_m != null && v.accuracy_m > ACCURACY_WARN_M && (
                  <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">ตำแหน่งอาจคลาดเคลื่อน ลองออกไปที่โล่งแล้วกด &quot;ระบุตำแหน่งใหม่&quot;</p>
                )}
                {!home ? (
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" className="size-5 accent-pink-600" checked={useAsHome} onChange={(e) => setUseAsHome(e.target.checked)} />
                    ใช้ตำแหน่งนี้เป็นตำแหน่งบ้านของนักเรียนด้วย (ปักหมุดบนแผนที่บ้าน)
                  </label>
                ) : (
                  <p className="text-sm text-muted">
                    ห่างจากหมุดบ้าน {formatDistance(distanceM(home, { lat: v.latitude, lng: v.longitude }))} (ระยะเส้นตรง){" "}
                    <button type="button" disabled={movingHome} className="min-h-11 font-semibold text-pink-700 underline" onClick={async () => {
                      if (!confirm("ย้ายหมุดบ้านมาที่ตำแหน่งนี้?")) return;
                      setMovingHome(true);
                      const { error } = await supabaseBrowser().rpc("home_set", { p_student: studentId, p_lat: v.latitude, p_lng: v.longitude, p_accuracy: v.accuracy_m, p_source: "visit" });
                      setMovingHome(false);
                      if (error) toast(`ย้ายหมุดไม่สำเร็จ: ${error.message}`, "error");
                      else { setHome({ lat: v.latitude!, lng: v.longitude! }); toast("ย้ายหมุดบ้านแล้ว"); }
                    }}>ย้ายหมุดบ้านมาที่นี่</button>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </Card>

      <Card className="flex flex-col gap-4">
        <SectionTitle>2. ครอบครัวและผู้ปกครอง</SectionTitle>
        <Choice label="นักเรียนอาศัยอยู่กับ" options={VISIT_OPTIONS.living_with} value={d.living_with} onChange={(x) => set("living_with", x)} />
        <Choice label="สถานภาพบิดามารดา" options={["อยู่ด้วยกัน", "แยกกันอยู่", "หย่าร้าง", "บิดาหรือมารดาเสียชีวิต", "อื่น ๆ"]} value={d.parents_status} onChange={(x) => set("parents_status", x)} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Text label="ผู้ปกครอง (จาก DMC แก้ได้)" value={d.guardian_name} onChange={(x) => set("guardian_name", x)} />
          <Text label="โทรศัพท์ผู้ปกครอง" inputMode="tel" value={d.guardian_phone} onChange={(x) => set("guardian_phone", x)} />
          <Text label="อาชีพผู้ปกครอง" value={d.guardian_job} onChange={(x) => set("guardian_job", x)} />
          <Text label="จำนวนสมาชิกในบ้าน (คน)" inputMode="numeric" value={v.household_size} onChange={(x) => setV({ ...v, household_size: num(x) })} />
          <Text label="รายได้รวมของครอบครัว (บาท/เดือน)" inputMode="numeric" value={v.monthly_income} onChange={(x) => setV({ ...v, monthly_income: num(x) })} />
          <div className="flex items-end text-sm text-muted">{perPerson !== null && Number.isFinite(perPerson) ? `เฉลี่ย ${perPerson.toLocaleString("th-TH")} บาท/คน/เดือน` : "ระบบคำนวณรายได้ต่อคนให้"}</div>
        </div>
      </Card>

      <Card className="flex flex-col gap-4">
        <SectionTitle>3. ที่อยู่อาศัยและการเดินทาง</SectionTitle>
        <Text label="ที่อยู่ปัจจุบัน (จาก DMC แก้ได้)" area value={d.address} onChange={(x) => set("address", x)} />
        <Choice label="ลักษณะที่อยู่อาศัย" options={VISIT_OPTIONS.house_owner} value={d.house_owner} onChange={(x) => set("house_owner", x)} />
        <Choice label="สภาพบ้าน" options={VISIT_OPTIONS.house_condition} value={d.house_condition} onChange={(x) => set("house_condition", x)} />
        <Multi label="สิ่งอำนวยความสะดวก" options={VISIT_OPTIONS.utilities} value={d.utilities} onChange={(x) => set("utilities", x)} />
        <Choice label="การเดินทางมาโรงเรียน" options={VISIT_OPTIONS.travel} value={d.travel} onChange={(x) => set("travel", x)} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Text label="ระยะทาง (กม.)" inputMode="decimal" value={d.distance_km} onChange={(x) => set("distance_km", num(x))} />
          <Text label="เวลาเดินทาง (นาที)" inputMode="numeric" value={d.travel_minutes} onChange={(x) => set("travel_minutes", num(x))} />
        </div>
      </Card>

      <Card className="flex flex-col gap-4">
        <SectionTitle>4. ความเสี่ยงและความต้องการ</SectionTitle>
        <Multi label="ความเสี่ยงที่พบ" options={VISIT_OPTIONS.risks} value={d.risks} onChange={(x) => set("risks", x)} danger />
        {(d.risks?.length ?? 0) > 0 && (
          <p className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-900"><WarningCircle size={22} weight="fill" className="shrink-0" />ระบบจะเสนอด้านความปลอดภัยเป็น &ldquo;เสี่ยง&rdquo; ในการคัดกรอง ข้อมูลนี้เห็นเฉพาะครูที่ปรึกษา ผู้บริหาร และงานแนะแนว</p>
        )}
        <Multi label="ความต้องการความช่วยเหลือ" options={VISIT_OPTIONS.needs} value={d.needs} onChange={(x) => set("needs", x)} />
        <Text label="พฤติกรรมของนักเรียนที่บ้าน" area value={d.home_behavior} onChange={(x) => set("home_behavior", x)} />
        <Text label="ความคิดเห็น/ข้อเสนอแนะของผู้ปกครอง" area value={d.parent_comment} onChange={(x) => set("parent_comment", x)} />
        <Text label="สรุปผลการเยี่ยมบ้าน (ครู)" area value={d.teacher_summary} onChange={(x) => set("teacher_summary", x)} />
      </Card>

      <Card className="flex flex-col gap-3">
        <SectionTitle>5. รูปถ่าย (ไม่เกิน {MAX_PHOTOS} รูป)</SectionTitle>
        <p className="text-sm text-muted">ระบบย่อรูปให้อัตโนมัติ (ประมาณ 200 KB ต่อรูป) ควรถ่ายให้เห็นสภาพบ้าน ไม่จำเป็นต้องเห็นหน้าบุคคล</p>
        <div className="grid grid-cols-3 gap-2">
          {keptPhotos.map((p) => (
            <div key={p.path} className="relative aspect-square overflow-hidden rounded-xl bg-slate-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="รูปเยี่ยมบ้าน" className="size-full object-cover" />
              <button type="button" aria-label="ลบรูป" onClick={() => setRemoved((x) => [...x, p.path])} className="absolute right-1 top-1 flex size-9 items-center justify-center rounded-full bg-white/90 text-red-600"><Trash size={18} weight="bold" /></button>
            </div>
          ))}
          {newPhotos.map((p, i) => (
            <div key={p.url} className="relative aspect-square overflow-hidden rounded-xl bg-slate-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="รูปใหม่" className="size-full object-cover" />
              <span className="absolute bottom-1 left-1 rounded bg-white/90 px-1.5 text-[0.6875rem] font-semibold">{Math.round(p.blob.size / 1024)} KB</span>
              <button type="button" aria-label="ลบรูป" onClick={() => setNewPhotos((x) => x.filter((_, j) => j !== i))} className="absolute right-1 top-1 flex size-9 items-center justify-center rounded-full bg-white/90 text-red-600"><Trash size={18} weight="bold" /></button>
            </div>
          ))}
          {photoCount < MAX_PHOTOS && (
            <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-pink-300 bg-pink-50 text-sm font-semibold text-pink-700">
              <Camera size={32} weight="duotone" />ถ่าย/เลือกรูป
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
            </label>
          )}
        </div>
      </Card>

      <div className="no-print fixed inset-x-0 bottom-[var(--nav-h)] z-20 border-t border-line bg-white/95 px-3 pb-3 pt-2 backdrop-blur lg:bottom-0 lg:left-auto lg:w-[calc(100%-16rem)]">
        <div className="mx-auto max-w-3xl">
          <button type="button" onClick={save} disabled={busy} className="min-h-[3.25rem] w-full rounded-xl bg-navy-700 text-base font-bold text-white disabled:bg-slate-300">
            {busy ? "กำลังบันทึก…" : "บันทึกการเยี่ยมบ้าน"}
          </button>
        </div>
      </div>
    </div>
  );
}
