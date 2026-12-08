"use client";
// ปักหมุด/ย้าย/ลบหมุดบ้านนักเรียน ผ่าน RPC home_set / home_remove (ตรวจสิทธิ์ในฐานข้อมูล)
import { supabaseBrowser } from "@/lib/supabase/client";
import { useToast } from "@/components/toast";
import type { LatLng } from "@/lib/geo";
import { LocationPicker, type PickMode } from "./location-picker";

export type HomeTarget = {
  studentId: string;
  name: string;
  room?: string;
  current: { lat: number; lng: number; accuracy?: number | null; note?: string | null } | null;
  mode?: PickMode;
  autoGps?: boolean;
};

export function HomePinDialog({ target, school, onClose, onSaved }: {
  target: HomeTarget | null; school?: LatLng | null; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  return (
    <LocationPicker
      key={target ? `${target.studentId}-${target.mode}-${target.autoGps}` : "none"}
      open={!!target}
      onClose={onClose}
      title={target?.current ? "ย้ายหมุดบ้าน" : "ปักหมุดบ้าน"}
      subtitle={target ? `${target.name}${target.room ? ` · ${target.room}` : ""}` : undefined}
      current={target?.current ?? null}
      school={school}
      initialMode={target?.mode ?? "gps"}
      autoGps={target?.autoGps}
      gpsLabel="บันทึกพิกัดบ้าน ณ จุดที่ยืน"
      allowNote
      initialNote={target?.current?.note}
      onSave={async (r) => {
        if (!target) return "ไม่พบนักเรียน";
        const { error } = await supabaseBrowser().rpc("home_set", {
          p_student: target.studentId, p_lat: r.lat, p_lng: r.lng, p_accuracy: r.accuracy, p_source: r.source, p_note: r.note || null,
        });
        if (error) return `บันทึกไม่สำเร็จ: ${error.message}`;
        toast(target.current ? "ย้ายหมุดบ้านแล้ว" : "ปักหมุดบ้านแล้ว");
        onSaved();
        return null;
      }}
      onRemove={async () => {
        if (!target) return "ไม่พบนักเรียน";
        const { error } = await supabaseBrowser().rpc("home_remove", { p_student: target.studentId });
        if (error) return `ลบไม่สำเร็จ: ${error.message}`;
        toast("ลบหมุดบ้านแล้ว");
        onSaved();
        return null;
      }}
    />
  );
}
