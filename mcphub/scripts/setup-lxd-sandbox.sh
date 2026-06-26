#!/bin/bash
# setup-lxd-sandbox.sh
# Tự động cấu hình LXD sandbox cho MCPHub trên Linux server.
# Script idempotent — chạy lại không lỗi nếu đã tồn tại.
#
# Cách dùng:
#   scp setup-lxd-sandbox.sh ubuntu@<IP>:~/
#   ssh ubuntu@<IP>
#   bash setup-lxd-sandbox.sh     # lần đầu: script dừng, yêu cầu newgrp
#   newgrp lxd
#   bash setup-lxd-sandbox.sh     # lần hai: chạy thông toàn bộ
#
# Biến có thể override qua env:
#   PROJECT=mcphub-sandbox
#   PROFILE=mcphub-sandbox-profile
#   BASE_CONTAINER=mcphub-base
#   BASE_SNAPSHOT=clean
#   POOL_SIZE=3
#   STORAGE_POOL=default
#   NETWORK_BRIDGE=lxdbr0
#   CONTAINER_PREFIX=mcphub-sbx

set -euo pipefail

# ── Cấu hình mặc định ──────────────────────────────────────────────────────
PROJECT="${PROJECT:-mcphub-sandbox}"
PROFILE="${PROFILE:-mcphub-sandbox-profile}"
BASE_CONTAINER="${BASE_CONTAINER:-mcphub-base}"
BASE_SNAPSHOT="${BASE_SNAPSHOT:-clean}"
POOL_SIZE="${POOL_SIZE:-3}"
STORAGE_POOL="${STORAGE_POOL:-default}"
NETWORK_BRIDGE="${NETWORK_BRIDGE:-lxdbr0}"
CONTAINER_PREFIX="${CONTAINER_PREFIX:-mcphub-sbx}"

P="--project $PROJECT"

log()  { echo "[$(date '+%H:%M:%S')] $*"; }
ok()   { echo "[$(date '+%H:%M:%S')] ✓ $*"; }
skip() { echo "[$(date '+%H:%M:%S')] - $* (đã tồn tại, bỏ qua)"; }

# ── [1/6] Cài đặt LXD ──────────────────────────────────────────────────────
log "=== [1/6] Cài đặt LXD ==="

if ! snap list lxd &>/dev/null; then
  sudo snap install lxd
  ok "Đã cài LXD."
else
  skip "LXD"
fi

# Thêm user vào group lxd
if ! groups "$USER" | grep -q '\blxd\b'; then
  sudo usermod -aG lxd "$USER"
  echo ""
  echo "=========================================="
  echo "  Đã thêm '$USER' vào group lxd."
  echo "  Chạy lệnh sau rồi chạy lại script:"
  echo ""
  echo "    newgrp lxd"
  echo ""
  echo "  (Không cần logout, chỉ cần newgrp)"
  echo "=========================================="
  exit 0
fi

ok "User '$USER' đã có quyền lxd."

# ── [2/6] Khởi tạo LXD ─────────────────────────────────────────────────────
log "=== [2/6] Khởi tạo LXD ==="

if ! lxc storage list 2>/dev/null | grep -q "$STORAGE_POOL"; then
  lxd init --auto
  ok "LXD đã được khởi tạo (storage pool: $STORAGE_POOL, bridge: $NETWORK_BRIDGE)."
else
  skip "LXD init"
fi

# ── [3/6] Tạo project ───────────────────────────────────────────────────────
log "=== [3/6] Tạo project $PROJECT ==="

if lxc project list | grep -q "$PROJECT"; then
  skip "Project $PROJECT"
else
  lxc project create "$PROJECT" \
    -c features.images=true \
    -c features.profiles=true \
    -c features.networks=false
  ok "Đã tạo project $PROJECT."
fi

# ── [4/6] Tạo profile giới hạn tài nguyên ───────────────────────────────────
log "=== [4/6] Tạo profile $PROFILE ==="

if lxc $P profile list | grep -q "$PROFILE"; then
  log "Profile $PROFILE đã tồn tại, cập nhật cấu hình..."
else
  lxc $P profile create "$PROFILE"
  ok "Đã tạo profile $PROFILE."
fi

lxc $P profile set "$PROFILE" limits.cpu 2
lxc $P profile set "$PROFILE" limits.memory 2GiB
lxc $P profile set "$PROFILE" limits.processes 512
ok "Đã set limits: cpu=2, memory=2GiB, processes=512."

# Root disk — bắt buộc, thiếu thì lỗi "No root device could be found"
if lxc $P profile device list "$PROFILE" | grep -q "^root"; then
  lxc $P profile device set "$PROFILE" root size=10GiB
  ok "Đã cập nhật root disk size=10GiB."
else
  lxc $P profile device add "$PROFILE" root disk path=/ pool="$STORAGE_POOL" size=10GiB
  ok "Đã thêm root disk (pool=$STORAGE_POOL, size=10GiB)."
fi

# Network device — bắt buộc để apt-get hoạt động trong container
if lxc $P profile device list "$PROFILE" | grep -q "^eth0"; then
  skip "Network device eth0"
else
  lxc $P profile device add "$PROFILE" eth0 nic network="$NETWORK_BRIDGE" name=eth0
  ok "Đã thêm network device eth0 (bridge=$NETWORK_BRIDGE)."
fi

log "Cấu hình profile hiện tại:"
lxc $P profile show "$PROFILE"

# ── [5/6] Tạo base container và snapshot sạch ───────────────────────────────
log "=== [5/6] Tạo base container $BASE_CONTAINER ==="

if lxc $P list --format csv | grep -q "^$BASE_CONTAINER,"; then
  skip "Container $BASE_CONTAINER"
else
  log "Tạo container từ ubuntu:24.04 (có thể mất vài phút)..."
  # Dùng remote 'ubuntu:' (Ubuntu official cloud images)
  # Không dùng 'images:ubuntu/24.04' — remote đó dùng alias khác, hay lỗi "image not found"
  lxc $P launch ubuntu:24.04 "$BASE_CONTAINER" --profile "$PROFILE"

  log "Chờ container boot xong..."
  sleep 8

  log "Chờ network sẵn sàng bên trong container..."
  lxc $P exec "$BASE_CONTAINER" -- \
    bash -c "until ping -c1 archive.ubuntu.com &>/dev/null 2>&1; do sleep 2; done"
  ok "Network sẵn sàng."

  log "Cài đặt package..."
  lxc $P exec "$BASE_CONTAINER" -- apt-get update -y
  lxc $P exec "$BASE_CONTAINER" -- \
    apt-get install -y bash curl git python3 python3-pip nodejs npm
  lxc $P exec "$BASE_CONTAINER" -- apt-get clean
  ok "Đã cài package."
fi

# Tạo snapshot nếu chưa có (dù container đã tồn tại)
if lxc $P info "$BASE_CONTAINER" | grep -q "$BASE_SNAPSHOT"; then
  skip "Snapshot $BASE_SNAPSHOT"
else
  lxc $P snapshot "$BASE_CONTAINER" "$BASE_SNAPSHOT"
  ok "Đã tạo snapshot '$BASE_SNAPSHOT'."
fi

# ── [6/6] Pre-create pool containers ────────────────────────────────────────
log "=== [6/6] Pre-create $POOL_SIZE sandbox containers ==="

for i in $(seq -w 1 "$POOL_SIZE"); do
  NAME="${CONTAINER_PREFIX}-$(printf '%03d' "$i")"
  if lxc $P list --format csv | grep -q "^$NAME,"; then
    skip "Container $NAME"
  else
    lxc $P copy "$BASE_CONTAINER/$BASE_SNAPSHOT" "$NAME"
    lxc $P start "$NAME"
    ok "Đã tạo và khởi động $NAME."
  fi
done

# ── Kết quả ─────────────────────────────────────────────────────────────────
echo ""
echo "=========================================="
log "=== Hoàn tất! ==="
echo ""
lxc $P list
echo ""
log "Kiểm tra exec vào container đầu tiên:"
FIRST="${CONTAINER_PREFIX}-001"
lxc $P exec "$FIRST" -- bash -c "echo 'sandbox ok' && uname -a"
echo ""
echo "Bước tiếp theo:"
echo "  Thêm các bản ghi sau vào bảng sandbox_leases trong database:"
echo ""
echo "  INSERT INTO sandbox_leases (id, provider, container_name, status, created_at, updated_at)"
echo "  VALUES"
for i in $(seq -w 1 "$POOL_SIZE"); do
  NAME="${CONTAINER_PREFIX}-$(printf '%03d' "$i")"
  COMMA=$( [ "$i" -lt "$POOL_SIZE" ] && echo "," || echo ";" )
  echo "    (gen_random_uuid(), 'lxd', '$NAME', 'available', now(), now())$COMMA"
done
echo "=========================================="
