"use client";
// ตั้งค่าระบบ › ตำแหน่งโรงเรียน (ผู้ดูแลระบบ) — ใช้เป็นจุดเริ่มต้นของแผนที่บ้านนักเรียน
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Buildings, MapPin } from "@phosphor-icons/react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useToast } from "@/components/toast";
import { Button, SectionTitle } from "@/components/ui";
import { LocationPicker } from "@/components/home-map/location-picker";
import { formatAccuracy } from "@/lib/geo";
import { formatThaiDate } from "@/lib/thai-date";

const SRC: Record<string, string> = { gps: "GPS ณ จุดที่ยืน", map: "เลือกบนแผนที่", manual: "พิมพ์พิกัด" };

export function SchoolLocation({ lat, lng, accuracy, source, updatedAt }: {
  lat: number | null; lng: number | null; accuracy: number | null; source: string | null; updatedAt: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const current = lat != null && lng != null ? { lat: Number(lat), lng: Number(lng), accuracy } : null;
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle>ตำแหน่งโรงเรียน</SectionTitle>
      <p className="text-sm text-muted">ใช้เป็นจุดเริ่มต้นของแผนที่บ้านนักเรียน (เมนูดูแลช่วยเหลือ › แผนที่บ้าน) และปุ่ม &quot;กลับโรงเรียน&quot;</p>
      {current ? (
        <p className="flex items-start gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-sm">
          <Buildings size={22} weight="duotone" className="shrink-0 text-navy-700" />
          <span>{current.lat.toFixed(6)}, {current.lng.toFixed(6)}{accuracy != null ? ` (${formatAccuracy(Number(accuracy))})` : ""}
            <span className="block text-muted">{source ? SRC[source] ?? source : ""}{updatedAt ? ` · ${formatThaiDate(updatedAt.slice(0, 10))}` : ""}</span></span>
        </p>
      ) : <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">ยังไม่ได้ตั้งตำแหน่งโรงเรียน</p>}
      <div><Button variant="secondary" onClick={() => setOpen(true)}><MapPin size={20} weight="bold" /> {current ? "เปลี่ยนตำแหน่งโรงเรียน" : "ตั้งตำแหน่งโรงเรียน"}</Button></div>
      <LocationPicker open={open} onClose={() => setOpen(false)} title="ตำแหน่งโรงเรียน" subtitle="ยืนที่หน้าอาคารเรียนแล้วกดบันทึก หรือเลือกบนแผนที่"
        current={current} initialMode="gps" gpsLabel="บันทึกพิกัดโรงเรียน ณ จุดที่ยืน"
        onSave={async (r) => {
          const { error } = await supabaseBrowser().rpc("school_location_set", { p_lat: r.lat, p_lng: r.lng, p_accuracy: r.accuracy, p_source: r.source });
          if (error) return `บันทึกไม่สำเร็จ: ${error.message}`;
          toast("บันทึกตำแหน่งโรงเรียนแล้ว");
          router.refresh();
          return null;
        }} />
    </div>
  );
}
