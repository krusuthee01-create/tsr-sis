// ทำงานทีละรายการ (เช่นอัปโหลดหลายไฟล์): รายการหนึ่งล้มไม่หยุดรายการอื่น คืนรายการที่ล้มพร้อมสาเหตุ (ฟังก์ชันล้วน ทดสอบด้วย node ได้)

export async function runSequential<T>(
  items: T[],
  work: (item: T, index: number) => Promise<void>,
  onProgress?: (done: number, total: number) => void,
): Promise<{ failed: { item: T; error: string }[] }> {
  const failed: { item: T; error: string }[] = [];
  for (let i = 0; i < items.length; i++) {
    try {
      await work(items[i], i);
    } catch (e) {
      failed.push({ item: items[i], error: e instanceof Error && e.message ? e.message : "ไม่ทราบสาเหตุ" });
    }
    onProgress?.(i + 1, items.length);
  }
  return { failed };
}
