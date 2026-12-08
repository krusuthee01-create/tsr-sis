// พิกัดและระยะทาง (ข้อมูลสมมติ)
import { test } from "node:test";
import assert from "node:assert/strict";
import { distanceM, formatDistance, formatAccuracy, parseLatLng, inThailand, directionsUrl, geoErrorText } from "../src/lib/geo.ts";

test("ระยะเส้นตรง haversine", () => {
  assert.equal(distanceM({ lat: 15, lng: 104 }, { lat: 15, lng: 104 }), 0);
  // 0.001 องศาละติจูด ≈ 111 ม.
  const d = distanceM({ lat: 15, lng: 104 }, { lat: 15.001, lng: 104 });
  assert.ok(d > 110 && d < 112, String(d));
  // 1 องศาลองจิจูดที่ละติจูด 15 ≈ 107.5 กม.
  const e = distanceM({ lat: 15, lng: 104 }, { lat: 15, lng: 105 });
  assert.ok(e > 107000 && e < 108000, String(e));
});

test("แสดงระยะและความแม่นยำ", () => {
  assert.equal(formatDistance(123), "~120 ม.");
  assert.equal(formatDistance(4), "~4 ม.");
  assert.equal(formatDistance(2440), "~2.4 กม.");
  assert.equal(formatDistance(23400), "~23 กม.");
  assert.equal(formatAccuracy(8.04), "±8 ม.");
  assert.equal(formatAccuracy(8.5), "±8.5 ม.");
  assert.equal(formatAccuracy(63.7), "±64 ม.");
  assert.equal(formatAccuracy(null), "");
});

test("แยกพิกัดจากข้อความที่วาง", () => {
  assert.deepEqual(parseLatLng("15.1234567, 104.1"), { ok: true, point: { lat: 15.123457, lng: 104.1 } });
  assert.deepEqual(parseLatLng(" 15.12 104.3 "), { ok: true, point: { lat: 15.12, lng: 104.3 } });
  assert.deepEqual(parseLatLng("https://www.google.com/maps/@15.2,104.25,17z"), { ok: true, point: { lat: 15.2, lng: 104.25 } });
  assert.deepEqual(parseLatLng("https://maps.google.com/?q=15.3,104.4"), { ok: true, point: { lat: 15.3, lng: 104.4 } });
  assert.deepEqual(parseLatLng("https://www.google.com/maps/place/x/data=!3d15.5!4d104.6"), { ok: true, point: { lat: 15.5, lng: 104.6 } });
  const swapped = parseLatLng("104.1, 15.1");
  assert.equal(swapped.ok, false);
  assert.match((swapped as { error: string }).error, /สลับกัน/);
  assert.match((parseLatLng("51.5, -0.12") as { error: string }).error, /นอกประเทศไทย/);
  assert.match((parseLatLng("บ้านเลขที่ 5") as { error: string }).error, /อ่านพิกัดไม่ได้/);
  assert.match((parseLatLng("") as { error: string }).error, /กรุณาระบุ/);
});

test("ช่วงพิกัด ลิงก์นำทาง ข้อความ GPS", () => {
  assert.ok(inThailand({ lat: 13.75, lng: 100.5 }));
  assert.ok(!inThailand({ lat: 21, lng: 100 }));
  assert.ok(!inThailand({ lat: NaN, lng: 100 }));
  assert.equal(directionsUrl({ lat: 15.1234567, lng: 104.1 }), "https://www.google.com/maps/dir/?api=1&destination=15.123457,104.1");
  assert.match(geoErrorText(1), /ไม่ได้รับอนุญาต/);
  assert.match(geoErrorText(3), /นานเกินไป/);
});
