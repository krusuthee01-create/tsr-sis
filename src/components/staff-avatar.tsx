"use client";
// รูปโปรไฟล์ครู: รูปจาก Drive (ผ่าน /staff-photo/<id>) หรืออักษรแรกของชื่อบนสีประจำตัวเมื่อยังไม่มีรูป/โหลดรูปไม่ได้
import { useState } from "react";
import { withBase } from "@/lib/base-path";
import { avatarColor, initialOf } from "@/lib/staff-photo";

export type AvatarPerson = {
  id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  prefix?: string | null;
  photo_file_id?: string | null;
};

const SIZES = { xs: 24, sm: 32, md: 40, lg: 64, xl: 96 } as const;
export type AvatarSize = keyof typeof SIZES;

export function photoSrc(fileId: string) {
  return withBase(`/staff-photo/${encodeURIComponent(fileId)}`);
}

export function StaffAvatar({ person, size = "sm", className = "", ring = false }: { person: AvatarPerson | null | undefined; size?: AvatarSize; className?: string; ring?: boolean }) {
  const px = SIZES[size];
  const [failed, setFailed] = useState<string | null>(null);
  const name = `${person?.prefix ?? ""}${person?.first_name ?? ""} ${person?.last_name ?? ""}`.trim();
  const file = person?.photo_file_id && failed !== person.photo_file_id ? person.photo_file_id : null;
  const base = `inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full ${ring ? "ring-[3px] ring-white" : ""} ${className}`;
  if (file) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- รูปผ่าน route ที่ตรวจสิทธิ์และแคชเอง ไม่ใช้ next/image optimizer
      <img src={photoSrc(file)} alt={name ? `รูปของ ${name}` : "รูปโปรไฟล์"} width={px} height={px} loading="lazy" decoding="async"
        onError={() => setFailed(file)} className={`${base} bg-slate-200 object-cover`} style={{ width: px, height: px }} />
    );
  }
  return (
    <span role="img" aria-label={name ? `${name} (ยังไม่มีรูป)` : "ยังไม่มีรูป"} className={`${base} font-display font-semibold text-white`}
      style={{ width: px, height: px, background: avatarColor(person?.id ?? name), fontSize: Math.round(px * 0.42) }}>
      {initialOf(person?.first_name)}
    </span>
  );
}

/** กลุ่มรูปซ้อนกัน แสดงไม่เกิน max คน ที่เหลือเป็น +N */
export function AvatarStack({ people, max = 4, size = "sm" }: { people: AvatarPerson[]; max?: number; size?: AvatarSize }) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  const px = SIZES[size];
  return (
    <span className="inline-flex items-center">
      {shown.map((p, i) => (
        <span key={p.id ?? i} className={i ? "-ml-2" : ""} title={`${p.prefix ?? ""}${p.first_name ?? ""} ${p.last_name ?? ""}`.trim()}>
          <StaffAvatar person={p} size={size} className="ring-2 ring-white" />
        </span>
      ))}
      {rest > 0 && (
        <span className="-ml-2 inline-flex items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-ink ring-2 ring-white" style={{ width: px, height: px }}
          aria-label={`และอีก ${rest} คน`}>+{rest}</span>
      )}
    </span>
  );
}
