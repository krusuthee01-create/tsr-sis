#!/usr/bin/env bash
# อัปเดตทั้ง 2 ระบบบนเซิร์ฟเวอร์ของโรงเรียนด้วยคำสั่งเดียว: TSR-SIS (บริการ sis) และระบบลงเวลา (บริการ web)
# รัน (บนเซิร์ฟเวอร์ ในฐานะ root):  bash /opt/tsr-sis/scripts/update-server.sh
#   --force        build ใหม่ทั้งคู่ แม้ไม่มีของใหม่
#   --only sis     อัปเดตเฉพาะ TSR-SIS      · --only web  อัปเดตเฉพาะระบบลงเวลา
# ขั้นตอนต่อระบบ: ดึงโค้ดล่าสุด → build เฉพาะระบบที่มีของใหม่ (ทีละระบบ) → ตรวจว่าระบบขึ้น → บอกไฟล์ SQL ใหม่
# ระหว่าง build ระบบเดิมยังใช้งานได้ สลับเป็นตัวใหม่ตอนท้าย (ถ้า build ไม่ผ่าน ระบบเดิมยังทำงานต่อ)
set -euo pipefail

SIS_DIR="${APP_DIR:-/opt/tsr-sis}"
PLATFORM_DIR="${PLATFORM_DIR:-/opt/school-platform}"
INFRA_DIR="${INFRA_DIR:-$PLATFORM_DIR/infra}"
ENV_FILE="${ENV_FILE:-$PLATFORM_DIR/.env}"
PROJECT="${PROJECT:-school-platform}"

FORCE=""; ONLY=""
while [ $# -gt 0 ]; do
  case "$1" in
    --force) FORCE=1 ;;
    --only) ONLY="${2:-}"; shift ;;
    *) echo "ไม่รู้จักตัวเลือก: $1 (ใช้ได้: --force, --only sis|web)"; exit 1 ;;
  esac
  shift
done
case "$ONLY" in ""|sis|web) ;; *) echo "--only ต้องเป็น sis หรือ web"; exit 1 ;; esac

say() { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
ok() { printf '\033[1;32m✓ %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m⚠ %s\033[0m\n' "$*"; }
fail() { printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }
dc() { (cd "$INFRA_DIR" && docker compose -p "$PROJECT" --env-file "$ENV_FILE" "$@"); }

[ -f "$INFRA_DIR/docker-compose.yml" ] || fail "ไม่พบ $INFRA_DIR/docker-compose.yml"
[ -f "$ENV_FILE" ] || fail "ไม่พบไฟล์ค่าตั้ง $ENV_FILE"

NOTES=""   # ข้อความที่ต้องแจ้งตอนท้าย (ไฟล์ SQL ใหม่ ฯลฯ)
FAILED=""  # ระบบที่ build/เริ่มไม่สำเร็จ

# ดึงโค้ดของ repo หนึ่ง แล้วตั้งค่า FROM / NEW / NEED (1 = ต้อง build)
# จำรุ่นที่ build สำเร็จล่าสุดไว้ใน .git (ไม่อยู่ใน repo) — build ล้มเหลวรอบก่อน รอบนี้จะ build ให้ใหม่
pull_repo() {
  local name="$1" dir="$2" mark="$3"
  [ -d "$dir/.git" ] || fail "ไม่พบโค้ด$name ที่ $dir"
  cd "$dir"
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    git status --short --untracked-files=no
    fail "มีไฟล์ถูกแก้ไขบนเซิร์ฟเวอร์ใน $dir (ด้านบน) — ยกเลิกเพื่อไม่ให้ทับ แจ้งผู้ดูแลระบบก่อน"
  fi
  local old built
  old=$(git rev-parse HEAD)
  built=$(cat "$mark" 2>/dev/null || true)
  git cat-file -e "${built:-none}^{commit}" 2>/dev/null || built=""
  # ครั้งแรกที่ใช้สคริปต์นี้กับระบบที่เคย build ด้วยมือ: ถือว่ารุ่นปัจจุบัน build แล้ว
  [ -n "$built" ] || [ ! -f "$mark.init" ] || built="$old"
  git pull --ff-only --quiet
  NEW=$(git rev-parse HEAD)
  FROM="${built:-$old}"
  NEED=1
  if [ "$built" = "$NEW" ]; then
    ok "$name เป็นรุ่นล่าสุดอยู่แล้ว ($(git log -1 --format='%h %s'))"
    [ -n "$FORCE" ] || NEED=""
  elif [ "$FROM" != "$NEW" ]; then
    ok "$name มีของใหม่:"
    git log -20 --format='   • %s' "$FROM..$NEW"
  else
    ok "$name โค้ดล่าสุดแล้ว แต่ยังไม่เคย build ด้วยสคริปต์นี้ — build ให้ตอนนี้ ($(git log -1 --format='%h %s'))"
  fi
}

# build บริการ แล้วรอจนทำงาน (ล้มเหลวครั้งแรก มักเป็นเน็ตสะดุดตอนโหลดแพ็กเกจ → ลองใหม่อีกครั้งอัตโนมัติ)
build_service() {
  local name="$1" service="$2" state=""
  say "build $name (บริการ $service) ประมาณ 3–10 นาที — ระหว่างนี้ระบบเดิมยังใช้งานได้"
  if ! dc up -d --build "$service"; then
    warn "build ไม่ผ่าน — ลองใหม่อีกครั้งใน 15 วินาที"
    sleep 15
    if ! dc up -d --build "$service"; then
      FAILED="$FAILED\n   • $name: build ไม่ผ่าน 2 ครั้ง — ระบบเดิมยังทำงานอยู่ ส่งภาพบรรทัด error แรกให้ผู้ดูแล"
      return 1
    fi
  fi
  for _ in $(seq 1 30); do
    state=$(dc ps --format '{{.State}}' "$service" 2>/dev/null || true)
    [ "$state" = "running" ] && break
    sleep 2
  done
  if [ "$state" != "running" ]; then
    dc logs --tail 40 "$service" || true
    FAILED="$FAILED\n   • $name: บริการ $service ไม่ทำงาน (log ด้านบน)"
    return 1
  fi
  sleep 3
  if dc logs --since 20s "$service" 2>&1 | grep -qiE 'error|exception'; then
    warn "$name: พบคำว่า error ใน log ล่าสุด:"
    dc logs --since 20s "$service" 2>&1 | grep -iE 'error|exception' | tail -10
  else
    ok "$name (บริการ $service) ทำงานแล้ว"
  fi
}

# ---------- 1. TSR-SIS ----------
if [ "$ONLY" != "web" ]; then
  say "1/2 TSR-SIS — ดึงโค้ดล่าสุด"
  MARK="$SIS_DIR/.git/tsr-last-built"
  pull_repo "TSR-SIS" "$SIS_DIR" "$MARK"
  SQL=$(git -C "$SIS_DIR" diff --name-only --diff-filter=AM "$FROM" "$NEW" -- supabase/migrations/ || true)
  if [ -n "$NEED" ]; then
    if build_service "TSR-SIS" sis; then
      echo "$NEW" > "$MARK"
      [ -z "$SQL" ] || NOTES="$NOTES\n\033[1;33m⚠ TSR-SIS มีไฟล์ฐานข้อมูลใหม่/แก้ไข ต้องรันใน Supabase › SQL Editor ตามลำดับ:\033[0m\n$(echo "$SQL" | sed 's/^/   • /')\n   (เปิดไฟล์บน GitHub กด Raw คัดลอกไปวางแล้วกด Run ทีละไฟล์)"
    fi
  fi
fi

# ---------- 2. ระบบลงเวลา ----------
if [ "$ONLY" != "sis" ]; then
  say "2/2 ระบบลงเวลา — ดึงโค้ดล่าสุด"
  MARK="$PLATFORM_DIR/.git/sp-last-built"
  # ระบบลงเวลาเคย build ด้วยมือมาก่อน: ครั้งแรกถือว่ารุ่นที่อยู่บนเซิร์ฟเวอร์ตอนนี้ build แล้ว (ไม่ build ซ้ำโดยไม่จำเป็น)
  [ -f "$MARK" ] || touch "$MARK.init"
  pull_repo "ระบบลงเวลา" "$PLATFORM_DIR" "$MARK"
  rm -f "$MARK.init"
  SQL=$(git -C "$PLATFORM_DIR" diff --name-only --diff-filter=AM "$FROM" "$NEW" -- supabase/migrations/ || true)
  CHANGED=$(git -C "$PLATFORM_DIR" diff --name-only "$FROM" "$NEW" -- infra/ || true)
  if [ -n "$NEED" ]; then
    if build_service "ระบบลงเวลา" web; then
      echo "$NEW" > "$MARK"
      # งานตั้งเวลา (แจ้งเตือน/สำรองข้อมูล) build ใหม่เมื่อไฟล์ของมันเปลี่ยน
      if grep -qE '^infra/(cron\.Dockerfile|crontab|backup\.sh)$' <<< "$CHANGED"; then
        build_service "งานตั้งเวลาของระบบลงเวลา" cron || true
      fi
      if grep -qE '^infra/(Caddyfile|docker-compose\.yml)$' <<< "$CHANGED"; then
        NOTES="$NOTES\n\033[1;33m⚠ ระบบลงเวลาแก้ไฟล์ตั้งค่าเซิร์ฟเวอร์ (Caddyfile / docker-compose.yml) — แจ้งผู้ดูแลก่อนสั่ง up -d ทั้งชุด\033[0m"
      fi
      # ฐานข้อมูลของระบบลงเวลาใช้ supabase db push (ไม่สั่งอัตโนมัติ — การแก้ฐานข้อมูลต้องตั้งใจทุกครั้ง)
      [ -z "$SQL" ] || NOTES="$NOTES\n\033[1;33m⚠ ระบบลงเวลามีไฟล์ฐานข้อมูลใหม่/แก้ไข:\033[0m\n$(echo "$SQL" | sed 's/^/   • /')\n   รันคำสั่งนี้ แล้วตรวจว่ารายชื่อไฟล์ตรงกับด้านบนก่อนกด Y:\n   cd $PLATFORM_DIR && export DB_URL=\"\$(sed -n \"s/^SUPABASE_DB_URL=//p\" .env | tr -d \"'\")\" && docker run --rm -it -v $PLATFORM_DIR:/app -w /app -e DB_URL node:22-bookworm sh -c 'npx -y supabase@2.122.0 db push --db-url \"\$DB_URL\"'"
    fi
  fi
fi

# ---------- เก็บกวาด ----------
# ทุกครั้งที่ build จะเหลือ image รุ่นเก่า (~300–500 MB) ค้างในเครื่อง — ลบเฉพาะที่ไม่มีใครใช้แล้ว
# และแคช build ที่เก่ากว่า 7 วัน (เก็บแคชล่าสุดไว้ให้ build ครั้งหน้าเร็ว) ไม่แตะ container/volume/ข้อมูลใด ๆ
docker image prune -f >/dev/null 2>&1 || true
docker builder prune -f --filter until=168h >/dev/null 2>&1 || true
# อัปเดตถี่ ๆ แคชอายุไม่ถึง 7 วันก็สะสมได้หลาย GB — จำกัดแคชรวมไว้ราว 4 GB (ลบส่วนที่ไม่ได้ใช้นานที่สุดก่อน)
docker builder prune -f --keep-storage 4GB >/dev/null 2>&1 || docker builder prune -f --reserved-space 4GB >/dev/null 2>&1 || true
DISK=$(df -h / | awk 'NR==2 {print $4 " ว่าง จาก " $2 " (ใช้ " $5 ")"}')
MEM=$(free -h | awk '/^Mem:/ {print $7 " ว่าง จาก " $2}')
ok "พื้นที่ดิสก์: $DISK · หน่วยความจำ: $MEM"

[ -z "$NOTES" ] || printf '%b\n' "$NOTES"
if [ -n "$FAILED" ]; then
  printf '\n\033[1;31m✗ มีระบบที่อัปเดตไม่สำเร็จ:\033[0m%b\n' "$FAILED"
  exit 1
fi
printf '\n\033[1;32m✅ เสร็จแล้ว — เปิดเว็บแล้วกด Ctrl+F5\033[0m\n'
