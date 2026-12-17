import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AVATAR_COLORS, avatarColor, cropRect, dragOffset, initialOf, isPhotoId, photoFileName, photoMetaOk,
} from "../src/lib/staff-photo.ts";

test("cropRect: zoom 1 กลางภาพ = ด้านสั้นทั้งหมด", () => {
  assert.deepEqual(cropRect(1200, 800, 1, 0, 0), { sx: 200, sy: 0, size: 800 });
  assert.deepEqual(cropRect(800, 1200, 1, 0, 0), { sx: 0, sy: 200, size: 800 });
});

test("cropRect: ชิดขอบและซูม", () => {
  assert.deepEqual(cropRect(1200, 800, 1, -1, 0), { sx: 0, sy: 0, size: 800 });
  assert.deepEqual(cropRect(1200, 800, 1, 1, 0), { sx: 400, sy: 0, size: 800 });
  assert.deepEqual(cropRect(1000, 1000, 2, 0, 0), { sx: 250, sy: 250, size: 500 });
  assert.deepEqual(cropRect(1000, 1000, 2, 1, -1), { sx: 500, sy: 0, size: 500 });
});

test("cropRect: ค่าผิดปกติถูกจำกัด", () => {
  assert.deepEqual(cropRect(1000, 1000, 0.2, 5, -5), { sx: 0, sy: 0, size: 1000 });
  assert.deepEqual(cropRect(1000, 1000, Number.NaN, Number.NaN, 0), { sx: 0, sy: 0, size: 1000 });
  assert.equal(cropRect(1000, 1000, 99, 0, 0).size, 250);
});

test("dragOffset: ลากขวา เห็นด้านซ้ายมากขึ้น และไม่เกินขอบ", () => {
  // ภาพกว้าง 1200 สูง 800, กรอบ 300px, zoom 1: เลื่อนได้ข้างละ 200 หน่วยภาพ
  assert.equal(dragOffset(0, 75, 300, 1200, 800, 1), -1); // 75px = 200 หน่วย = ชิดซ้าย
  assert.equal(dragOffset(0, -300, 300, 1200, 800, 1), 1);
  assert.equal(dragOffset(0, 50, 300, 800, 800, 1), 0); // ภาพสี่เหลี่ยมจัตุรัส zoom 1 เลื่อนไม่ได้
});

test("initialOf: ข้ามสระนำ", () => {
  assert.equal(initialOf("สมชาย"), "ส");
  assert.equal(initialOf("เอกชัย"), "อ");
  assert.equal(initialOf("ไพรวัลย์"), "พ");
  assert.equal(initialOf("anna"), "A");
  assert.equal(initialOf(""), "?");
  assert.equal(initialOf(null), "?");
});

test("avatarColor: คงที่และอยู่ในชุดสี", () => {
  const id = "0b0e8f6a-1111-4222-8333-444455556666";
  assert.equal(avatarColor(id), avatarColor(id));
  assert.ok((AVATAR_COLORS as readonly string[]).includes(avatarColor(id)));
  assert.ok((AVATAR_COLORS as readonly string[]).includes(avatarColor(undefined)));
});

test("isPhotoId / photoFileName", () => {
  assert.ok(isPhotoId("1AbC_def-GHIjkl"));
  assert.ok(isPhotoId("0b0e8f6a-1111-4222-8333-444455556666"));
  assert.ok(!isPhotoId("../secret"));
  assert.ok(!isPhotoId("short"));
  assert.equal(photoFileName("นาย/ทดสอบ  ระบบ"), "รูปโปรไฟล์ - นาย ทดสอบ ระบบ.jpg");
});

test("photoMetaOk: ตรวจเจ้าของ ชนิด และขนาด", () => {
  const staff = "0b0e8f6a-1111-4222-8333-444455556666";
  assert.equal(photoMetaOk({ size: 50_000, appProperties: { kind: "staff_photo", staff } }, staff), null);
  assert.ok(photoMetaOk({ size: 50_000, appProperties: { kind: "pa", staff } }, staff));
  assert.ok(photoMetaOk({ size: 50_000, appProperties: { kind: "staff_photo", staff: "other" } }, staff));
  assert.ok(photoMetaOk({ size: 0, appProperties: { kind: "staff_photo", staff } }, staff));
  assert.ok(photoMetaOk({ size: 900_000, appProperties: { kind: "staff_photo", staff } }, staff));
});
