"use client";
// ตั้ง <html data-kbd> ขณะพิมพ์บนอุปกรณ์จอสัมผัส — CSS ใช้ซ่อนแถบเมนูล่าง
import { useEffect } from "react";
import { isTypingTarget, keyboardClosed } from "@/lib/keyboard";

const SHOW_DELAY = 400; // ms

export function useKeyboardFlag() {
  useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    const root = document.documentElement;
    const vv = window.visualViewport;
    let shrank = false; // เห็นพื้นที่มองเห็นหดลง (แป้นพิมพ์เปิดจริง) อย่างน้อยครั้งหนึ่งระหว่างโฟกัสนี้
    let timer: ReturnType<typeof setTimeout> | undefined; // ตัวจับเวลาเดียว — ยกเลิกทุกครั้งที่โฟกัสเปลี่ยน ไม่ให้ตัวเก่ามาแสดงเมนูก่อนเวลา
    const set = (on: boolean) => { if (on) root.dataset.kbd = "1"; else delete root.dataset.kbd; };
    const onFocusIn = (e: FocusEvent) => { clearTimeout(timer); shrank = false; set(isTypingTarget(e.target as HTMLInputElement)); };
    const onFocusOut = () => {
      // หน่วงก่อนแสดงเมนูกลับ: (1) โฟกัสย้ายไปช่องถัดไปได้โดยเมนูไม่กระพริบ
      // (2) นิ้วที่แตะปุ่มท้ายหน้าอยู่ไม่ไปโดนเมนูที่โผล่ขึ้นมากลางการแตะ แล้วพาออกจากหน้า
      clearTimeout(timer);
      timer = setTimeout(() => { shrank = false; set(isTypingTarget(document.activeElement as HTMLInputElement)); }, SHOW_DELAY);
    };
    const onResize = () => {
      if (!vv || !root.dataset.kbd) return;
      if (!keyboardClosed(window.innerHeight, vv.height)) shrank = true;
      else if (shrank) set(false); // ปิดแป้นพิมพ์แล้วแต่ช่องยังโฟกัสอยู่ → แสดงเมนูกลับมา
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    vv?.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      vv?.removeEventListener("resize", onResize);
      clearTimeout(timer);
      set(false);
    };
  }, []);
}
