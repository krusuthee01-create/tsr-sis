"use client";
// หน้าต่างตั้งรูปโปรไฟล์: เลือกรูป/ถ่ายรูป → ลากเลื่อนและซูมให้ใบหน้าอยู่ในวงกลม → ย่อเป็น JPEG 512×512 → อัปโหลดเข้า Drive → บันทึก
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, MagnifyingGlassMinus, MagnifyingGlassPlus, Trash, X } from "@phosphor-icons/react";
import { withBase } from "@/lib/base-path";
import { useToast } from "@/components/toast";
import { saveStaffPhoto } from "@/app/(app)/staff-photo/actions";
import { cropRect, dragOffset, PHOTO_SIZE, PHOTO_TARGET_BYTES } from "@/lib/staff-photo";
import { StaffAvatar, type AvatarPerson } from "./staff-avatar";

type View = { zoom: number; ox: number; oy: number };
const FRAME = 288; // ขนาดกรอบแสดงผล (px)

async function toJpeg(img: ImageBitmap, v: View): Promise<Blob> {
  const { sx, sy, size } = cropRect(img.width, img.height, v.zoom, v.ox, v.oy);
  let side = PHOTO_SIZE;
  for (let attempt = 0; attempt < 3; attempt++) {
    const c = document.createElement("canvas");
    c.width = side; c.height = side;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, size, size, 0, 0, side, side);
    for (const q of [0.86, 0.78, 0.68, 0.58]) {
      const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q));
      if (b && b.size <= PHOTO_TARGET_BYTES) return b;
    }
    side = Math.round(side * 0.8);
  }
  throw new Error("ย่อรูปไม่สำเร็จ ลองเลือกรูปอื่น");
}

async function upload(staffId: string, blob: Blob): Promise<string> {
  const s = await fetch(withBase("/staff-photo/session"), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ staff: staffId, size: blob.size }),
  }).catch(() => null);
  const sj = (await s?.json().catch(() => null)) as { uploadUrl?: string; error?: string } | null;
  if (!s?.ok || !sj?.uploadUrl) throw new Error(sj?.error ?? "เปิดการอัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่");
  const put = await fetch(sj.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: blob }).catch(() => null);
  const pj = (await put?.json().catch(() => null)) as { id?: string } | null;
  if (!put?.ok || !pj?.id) throw new Error("อัปโหลดรูปไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่");
  return pj.id;
}

export function StaffPhotoEditor({ person, open, onClose, self }: { person: AvatarPerson & { id: string }; open: boolean; onClose: () => void; self: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, ox: 0, oy: 0 });
  const [busy, setBusy] = useState<"" | "save" | "delete">("");
  const toast = useToast();
  const router = useRouter();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // วาดตัวอย่างในกรอบ (ความละเอียดตามหน้าจอ)
  useEffect(() => {
    const c = canvas.current;
    if (!c || !img) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = FRAME * dpr; c.height = FRAME * dpr;
    const { sx, sy, size } = cropRect(img.width, img.height, view.zoom, view.ox, view.oy);
    c.getContext("2d")!.drawImage(img, sx, sy, size, size, 0, 0, c.width, c.height);
  }, [img, view]);

  const pick = useCallback(async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { toast("กรุณาเลือกไฟล์รูปภาพ", "error"); return; }
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" }).catch(() => null);
    if (!bmp) { toast("เปิดรูปนี้ไม่ได้ (ลองรูปแบบ JPG หรือ PNG)", "error"); return; }
    setImg(bmp);
    setView({ zoom: 1, ox: 0, oy: 0 });
  }, [toast]);

  function close() {
    if (busy) return;
    setImg(null);
    onClose();
  }

  function onPointerDown(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom };
    }
  }
  function onPointerMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !img) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const z = (pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(1, pinch.current.dist);
      setView((v) => ({ ...v, zoom: Math.min(4, Math.max(1, z)) }));
      return;
    }
    const short = Math.min(img.width, img.height);
    setView((v) => ({
      ...v,
      ox: dragOffset(v.ox, e.clientX - prev.x, FRAME, img.width, short, v.zoom),
      oy: dragOffset(v.oy, e.clientY - prev.y, FRAME, img.height, short, v.zoom),
    }));
  }
  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }
  function onKey(e: React.KeyboardEvent) {
    const step = 0.08;
    const map: Record<string, Partial<View>> = {
      ArrowLeft: { ox: Math.max(-1, view.ox - step) }, ArrowRight: { ox: Math.min(1, view.ox + step) },
      ArrowUp: { oy: Math.max(-1, view.oy - step) }, ArrowDown: { oy: Math.min(1, view.oy + step) },
    };
    if (map[e.key]) { e.preventDefault(); setView((v) => ({ ...v, ...map[e.key] })); }
  }

  async function save() {
    if (!img) return;
    setBusy("save");
    try {
      const blob = await toJpeg(img, view);
      const id = await upload(person.id, blob);
      const r = await saveStaffPhoto(person.id, id);
      if (!r.ok) throw new Error(r.error);
      toast("บันทึกรูปโปรไฟล์แล้ว");
      setImg(null);
      onClose();
      router.refresh();
    } catch (e) {
      toast(e instanceof Error && /[\u0E00-\u0E7F]/.test(e.message) ? e.message : "บันทึกรูปไม่สำเร็จ ลองใหม่อีกครั้ง", "error");
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    if (!confirm(self ? "ลบรูปโปรไฟล์ของท่าน?" : "ลบรูปโปรไฟล์ของบุคลากรคนนี้?")) return;
    setBusy("delete");
    const r = await saveStaffPhoto(person.id, null);
    setBusy("");
    if (!r.ok) { toast(r.error, "error"); return; }
    toast("ลบรูปโปรไฟล์แล้ว");
    onClose();
    router.refresh();
  }

  const name = `${person.prefix ?? ""}${person.first_name ?? ""} ${person.last_name ?? ""}`.trim();
  return (
    <dialog ref={ref} onClose={close} onCancel={(e) => { if (busy) e.preventDefault(); }}
      className="m-auto w-[min(26rem,calc(100vw-1.5rem))] rounded-3xl bg-navy-800 p-0 text-white shadow-2xl backdrop:bg-slate-900/70"
      aria-labelledby="photo-title">
      <div className="flex items-center gap-3 px-5 pb-2 pt-4">
        <h2 id="photo-title" className="flex-1 text-lg font-semibold">{self ? "รูปโปรไฟล์ของฉัน" : `รูปโปรไฟล์ · ${name}`}</h2>
        <button type="button" onClick={close} aria-label="ปิด" className="rounded-xl p-2 hover:bg-white/10"><X size={22} /></button>
      </div>

      <input ref={fileInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden
        onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />

      {img ? (
        <div className="px-5 pb-5">
          <div className="relative mx-auto touch-none select-none overflow-hidden rounded-2xl bg-slate-700" style={{ width: FRAME, height: FRAME }}
            tabIndex={0} role="application" aria-label="ลากเพื่อเลื่อนรูป ใช้ปุ่มลูกศรได้" onKeyDown={onKey}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
            <canvas ref={canvas} style={{ width: FRAME, height: FRAME }} className="block cursor-grab active:cursor-grabbing" />
            <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(circle at center, transparent 49.5%, rgba(15,23,42,.62) 50.5%)" }} />
            <div className="pointer-events-none absolute inset-0 rounded-full border-2 border-white" />
          </div>
          <label className="mt-4 flex items-center gap-3">
            <MagnifyingGlassMinus size={22} aria-hidden />
            <span className="sr-only">ซูม</span>
            <input type="range" min={1} max={4} step={0.01} value={view.zoom} onChange={(e) => setView((v) => ({ ...v, zoom: Number(e.target.value) }))}
              className="h-11 flex-1 accent-sky-400" />
            <MagnifyingGlassPlus size={22} aria-hidden />
          </label>
          <p className="mt-1 text-sm leading-relaxed text-slate-300">ลากรูปเพื่อเลื่อน ใช้แถบหรือสองนิ้วเพื่อซูม · แนะนำรูปหน้าตรง เห็นใบหน้าชัด แต่งกายสุภาพ</p>
          <div className="mt-4 flex gap-2">
            <button type="button" disabled={!!busy} onClick={() => fileInput.current?.click()}
              className="min-h-11 flex-1 rounded-xl bg-white font-semibold text-ink disabled:opacity-60">เลือกรูปอื่น</button>
            <button type="button" disabled={!!busy} onClick={save}
              className="min-h-11 flex-1 rounded-xl bg-sky-600 font-semibold text-white hover:bg-sky-700 disabled:opacity-60">
              {busy === "save" ? "กำลังบันทึก..." : "บันทึกรูป"}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 px-5 pb-6 pt-2">
          <StaffAvatar person={person} size="xl" ring />
          <p className="text-center text-sm text-slate-300">รูปจะเก็บใน Google Drive ของโรงเรียน และเห็นได้เฉพาะบุคลากรที่เข้าสู่ระบบ</p>
          <button type="button" disabled={!!busy} onClick={() => fileInput.current?.click()}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 font-semibold hover:bg-sky-700 disabled:opacity-60">
            <Camera size={22} weight="duotone" /> {person.photo_file_id ? "เปลี่ยนรูป" : "เลือกหรือถ่ายรูป"}
          </button>
          {person.photo_file_id && (
            <button type="button" disabled={!!busy} onClick={remove}
              className="flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm text-red-200 hover:bg-white/10 disabled:opacity-60">
              <Trash size={18} /> {busy === "delete" ? "กำลังลบ..." : "ลบรูป"}
            </button>
          )}
        </div>
      )}
    </dialog>
  );
}

/** รูปที่แตะได้ + ปุ่มกล้องเล็ก เปิดหน้าต่างตั้งรูป (canEdit = ตนเองหรือผู้ดูแล) */
export function EditableAvatar({ person, size = "xl", self = false, ring = false, label, compact = false }: { person: AvatarPerson & { id: string }; size?: "lg" | "xl" | "md"; self?: boolean; ring?: boolean; label?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="relative shrink-0 rounded-full focus-visible:outline-offset-4"
        aria-label={label ?? (self ? "เปลี่ยนรูปโปรไฟล์ของฉัน" : "เปลี่ยนรูปโปรไฟล์")}>
        <StaffAvatar person={person} size={size} ring={ring} className={compact ? "max-sm:!size-[4.5rem] max-sm:!text-3xl" : ""} />
        <span className="absolute -bottom-0.5 -right-0.5 flex size-7 items-center justify-center rounded-full border-2 border-white bg-sky-600 text-white">
          <Camera size={15} weight="fill" />
        </span>
      </button>
      <StaffPhotoEditor person={person} open={open} onClose={() => setOpen(false)} self={self} />
    </>
  );
}
