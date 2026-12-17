"use client";
// การ์ดชวนเพิ่มรูปโปรไฟล์บนหน้าแรก (เฉพาะคนที่ยังไม่มีรูป) — กด "ไว้ทีหลัง" แล้วซ่อนในเครื่องนี้
import { useEffect, useState } from "react";
import { StaffAvatar, type AvatarPerson } from "@/components/staff-avatar";
import { StaffPhotoEditor } from "@/components/staff-photo-editor";

const KEY = "tsr-photo-prompt-hidden";

export function PhotoPrompt({ person }: { person: AvatarPerson & { id: string } }) {
  const [hidden, setHidden] = useState(true);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try { setHidden(localStorage.getItem(KEY) === "1"); } catch { setHidden(false); }
  }, []);
  if (hidden) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed border-sky-300 bg-white p-4">
      <StaffAvatar person={person} size="lg" />
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-semibold">เพิ่มรูปโปรไฟล์</p>
        <p className="text-sm text-muted">ให้เพื่อนครูและผู้บริหารจำท่านได้ง่ายขึ้น เห็นได้เฉพาะบุคลากรที่เข้าสู่ระบบ</p>
      </div>
      <div className="ml-auto flex gap-2">
        <button type="button" onClick={() => { try { localStorage.setItem(KEY, "1"); } catch {} setHidden(true); }}
          className="min-h-11 rounded-xl px-3 text-sm text-muted hover:bg-slate-50">ไว้ทีหลัง</button>
        <button type="button" onClick={() => setOpen(true)} className="min-h-11 rounded-xl bg-navy-700 px-4 font-semibold text-white hover:bg-navy-800">เพิ่มรูป</button>
      </div>
      <StaffPhotoEditor person={person} open={open} onClose={() => setOpen(false)} self />
    </div>
  );
}
