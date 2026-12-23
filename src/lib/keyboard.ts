// ตรวจว่าแป้นพิมพ์บนจอน่าจะเปิดอยู่ — ใช้ซ่อนแถบเมนูล่างขณะพิมพ์ (มือถือยกแถบที่ติดขอบล่างขึ้นมาบังช่องกรอก)

const NO_KEYBOARD = new Set(["checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "image", "hidden"]);

type El = { tagName: string; type?: string; isContentEditable?: boolean; readOnly?: boolean } | null | undefined;

/** ช่องที่โฟกัสแล้วเปิดแป้นพิมพ์บนจอ (ไม่รวม select เพราะมือถือเปิดเป็นรายการให้เลือก ไม่ใช่แป้นพิมพ์) */
export function isTypingTarget(el: El): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.readOnly) return false;
  if (el.tagName === "TEXTAREA") return true;
  return el.tagName === "INPUT" && !NO_KEYBOARD.has((el.type ?? "").toLowerCase());
}

/** พื้นที่มองเห็น (visualViewport) กลับมาเกือบเต็มความสูงหน้าต่าง = แป้นพิมพ์ปิดแล้ว แม้ช่องยังโฟกัสอยู่ (เช่นกดปุ่มย้อนกลับบน Android) */
export function keyboardClosed(windowHeight: number, visualHeight: number): boolean {
  return windowHeight - visualHeight < 80;
}
