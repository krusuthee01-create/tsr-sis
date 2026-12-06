#!/usr/bin/env bash
# อัปเดต TSR-SIS บนเซิร์ฟเวอร์ของโรงเรียนด้วยคำสั่งเดียว
# รัน (บนเซิร์ฟเวอร์ ในฐานะ root):  bash /opt/tsr-sis/scripts/update-server.sh
# ขั้นตอน: ดึงโค้ดล่าสุด → บอกไฟล์ SQL ใหม่ที่ต้องรันใน Supabase → build บริการ sis ใหม่ → ตรวจว่าระบบขึ้น
# ระหว่าง build ระบบเดิมยังใช้งานได้ สลับเป็นตัวใหม่ตอนท้าย (ถ้า build ไม่ผ่าน ระบบเดิมยังทำงานต่อ)
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/tsr-sis}"
INFRA_DIR="${INFRA_DIR:-/opt/school-platform/infra}"
ENV_FILE="${ENV_FILE:-/opt/school-platform/.env}"
PROJECT="${PROJECT:-school-platform}"
SERVICE="${SERVICE:-sis}"

say() { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
ok() { printf '\033[1;32m✓ %s\033[0m\n' "$*"; }
fail() { printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

[ -d "$APP_DIR/.git" ] || fail "ไม่พบโค้ดที่ $APP_DIR"
[ -f "$INFRA_DIR/docker-compose.yml" ] || fail "ไม่พบ $INFRA_DIR/docker-compose.yml"
[ -f "$ENV_FILE" ] || fail "ไม่พบไฟล์ค่าตั้ง $ENV_FILE"

say "1/3 ดึงโค้ดล่าสุด"
cd "$APP_DIR"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  git status --short --untracked-files=no
  fail "มีไฟล์ถูกแก้ไขบนเซิร์ฟเวอร์ (ด้านบน) — ยกเลิกเพื่อไม่ให้ทับ แจ้งผู้ดูแลระบบก่อน"
fi
# จำรุ่นที่ build สำเร็จล่าสุดไว้ใน .git (ไม่อยู่ใน repo) — build ล้มเหลวรอบก่อน รอบนี้จะ build ให้ใหม่
MARK="$APP_DIR/.git/tsr-last-built"
OLD=$(git rev-parse HEAD)
BUILT=$(cat "$MARK" 2>/dev/null || true)
git cat-file -e "${BUILT:-none}^{commit}" 2>/dev/null || BUILT=""
git pull --ff-only
NEW=$(git rev-parse HEAD)
FROM="${BUILT:-$OLD}"
if [ "$BUILT" = "$NEW" ]; then
  ok "ระบบเป็นรุ่นล่าสุดอยู่แล้ว ($(git log -1 --format='%h %s'))"
  if [ "${1:-}" != "--force" ]; then
    echo "ไม่ต้อง build ใหม่ (ถ้าต้องการ build ซ้ำ: bash $0 --force)"
    exit 0
  fi
elif [ "$FROM" != "$NEW" ]; then
  ok "มีของใหม่:"
  git log --format='   • %s' "$FROM..$NEW"
else
  ok "โค้ดล่าสุดแล้ว แต่ยังไม่เคย build สำเร็จ — build ให้ตอนนี้ ($(git log -1 --format='%h %s'))"
fi

MIGRATIONS=$(git diff --name-only --diff-filter=AM "$FROM" "$NEW" -- supabase/migrations/ || true)

say "2/3 build บริการ $SERVICE ใหม่ (ประมาณ 3–10 นาที)"
cd "$INFRA_DIR"
# ล้มเหลวครั้งแรก (มักเป็นเน็ตสะดุดตอนโหลดฟอนต์/แพ็กเกจ) ลองใหม่อีกครั้งอัตโนมัติ
if ! docker compose -p "$PROJECT" --env-file "$ENV_FILE" up -d --build "$SERVICE"; then
  echo "⚠ build ไม่ผ่าน — ลองใหม่อีกครั้งใน 15 วินาที (ระบบเดิมยังใช้งานได้)"
  sleep 15
  docker compose -p "$PROJECT" --env-file "$ENV_FILE" up -d --build "$SERVICE" \
    || fail "build ไม่ผ่าน 2 ครั้ง — ระบบเดิมยังทำงานอยู่ ส่งภาพบรรทัด error แรกด้านบนให้ผู้ดูแล"
fi

say "3/3 ตรวจว่าระบบขึ้น"
for i in $(seq 1 30); do
  state=$(docker compose -p "$PROJECT" --env-file "$ENV_FILE" ps --format '{{.State}}' "$SERVICE" 2>/dev/null || true)
  [ "$state" = "running" ] && break
  sleep 2
done
[ "$state" = "running" ] || { docker compose -p "$PROJECT" --env-file "$ENV_FILE" logs --tail 40 "$SERVICE"; fail "บริการ $SERVICE ไม่ทำงาน (log ด้านบน)"; }
echo "$NEW" > "$MARK"
sleep 3
if docker compose -p "$PROJECT" --env-file "$ENV_FILE" logs --since 20s "$SERVICE" 2>&1 | grep -qiE 'error|exception'; then
  echo "⚠ พบคำว่า error ใน log ล่าสุด:"
  docker compose -p "$PROJECT" --env-file "$ENV_FILE" logs --since 20s "$SERVICE" 2>&1 | grep -iE 'error|exception' | tail -10
else
  ok "บริการ $SERVICE ทำงานแล้ว"
fi

# ทุกครั้งที่ build จะเหลือ image รุ่นเก่า (~300–500 MB) ค้างในเครื่อง — ลบเฉพาะที่ไม่มีใครใช้แล้ว
# และแคช build ที่เก่ากว่า 7 วัน (เก็บแคชล่าสุดไว้ให้ build ครั้งหน้าเร็ว) ไม่แตะ container/volume/ข้อมูลใด ๆ
docker image prune -f >/dev/null 2>&1 || true
docker builder prune -f --filter until=168h >/dev/null 2>&1 || true
# อัปเดตถี่ ๆ แคชอายุไม่ถึง 7 วันก็สะสมได้หลาย GB — จำกัดแคชรวมไว้ราว 4 GB (ลบส่วนที่ไม่ได้ใช้นานที่สุดก่อน)
docker builder prune -f --keep-storage 4GB >/dev/null 2>&1 || docker builder prune -f --reserved-space 4GB >/dev/null 2>&1 || true
DISK=$(df -h / | awk 'NR==2 {print $4 " ว่าง จาก " $2 " (ใช้ " $5 ")"}')
MEM=$(free -h | awk '/^Mem:/ {print $7 " ว่าง จาก " $2}')
ok "พื้นที่ดิสก์: $DISK · หน่วยความจำ: $MEM"

if [ -n "$MIGRATIONS" ]; then
  printf '\n\033[1;33m⚠ มีไฟล์ฐานข้อมูลใหม่/แก้ไข ต้องรันใน Supabase › SQL Editor ตามลำดับ:\033[0m\n'
  echo "$MIGRATIONS" | sed 's/^/   • /'
  echo "   (เปิดไฟล์บน GitHub กด Raw คัดลอกไปวางแล้วกด Run ทีละไฟล์)"
fi
printf '\n\033[1;32m✅ เสร็จแล้ว — เปิดเว็บแล้วกด Ctrl+F5\033[0m\n'
