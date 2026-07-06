#!/bin/bash
# sandbox-ssh-tunnels.sh
# Giữ các tunnel SSH cục bộ (local port-forward) từ máy chạy backend/agent tới
# từng sandbox container, đi qua ngả (jump host) LXD_SSH_HOST:LXD_SSH_PORT —
# port duy nhất router phía trước server LXD đang mở ra ngoài.
#
# Router chỉ forward đúng LXD_SSH_PORT, không forward thêm port nào khác, nên
# tool SSH phẳng (chỉ nhận host/port, không hỗ trợ ProxyJump) không thể SSH
# thẳng vào container. Script này mở sẵn local port TUNNEL_BIND_HOST:220X tunnel
# qua ngả port đang mở, để tool chỉ cần trỏ host=TUNNEL_BIND_HOST, port=220X là
# vào thẳng container — không cần router mở thêm port.
#
# Bind vào IP LAN thật (không phải 127.0.0.1) để agent (LLM) không hiểu nhầm
# đây là "chính máy nó" — vẫn cùng một máy vật lý, chỉ là địa chỉ khác của
# cùng máy đó. Vì bind ra ngoài loopback nên port này lộ ra cả mạng LAN, chỉ
# nên dùng trên máy dev/test tin cậy.
#
# Cách dùng: bash scripts/sandbox-ssh-tunnels.sh
# Dừng lại: Ctrl+C
#
# Biến có thể override qua env: LXD_SSH_HOST, LXD_SSH_PORT, LXD_SSH_USER,
# LXD_SSH_KEY_PATH, LXD_PROJECT, TUNNEL_BIND_HOST (mặc định lấy theo .env của
# dự án; TUNNEL_BIND_HOST phải khớp với SANDBOX_SSH_TUNNEL_HOST).

set -uo pipefail

JUMP_HOST="${LXD_SSH_HOST:-117.0.134.230}"
JUMP_PORT="${LXD_SSH_PORT:-2222}"
JUMP_USER="${LXD_SSH_USER:-giang}"
JUMP_KEY="${LXD_SSH_KEY_PATH:-$HOME/.ssh/mcphub_sandbox}"
PROJECT="${LXD_PROJECT:-mcphub-sandbox}"
BIND_HOST="${TUNNEL_BIND_HOST:-192.168.1.4}"

# container-name -> local-port (khớp với 3 sandbox lease hiện có trong pool)
declare -A TUNNELS=(
  [mcphub-sandbox-01]=2201
  [mcphub-sandbox-02]=2202
  [mcphub-sandbox-03]=2203
)

ssh_jump() {
  ssh -o StrictHostKeyChecking=no -o BatchMode=yes -o ConnectTimeout=8 \
    -i "$JUMP_KEY" -p "$JUMP_PORT" "$JUMP_USER@$JUMP_HOST" "$@"
}

get_container_ip() {
  local name="$1"
  ssh_jump "lxc --project $PROJECT list $name -c 4 --format csv" \
    | grep -oE '10\.[0-9]+\.[0-9]+\.[0-9]+' | head -1
}

# Container có thể bị xóa/tạo lại (IP nội bộ đổi) — mỗi lần tunnel rớt, tra
# lại IP mới nhất qua jump host trước khi mở lại, thay vì khoá cứng một IP.
start_tunnel() {
  local name="$1" local_port="$2"
  while true; do
    local ip
    ip=$(get_container_ip "$name")
    if [ -z "$ip" ]; then
      echo "[$name] không lấy được IP, thử lại sau 5s..."
      sleep 5
      continue
    fi
    echo "[$name] mở tunnel $BIND_HOST:$local_port -> $ip:22 (qua $JUMP_USER@$JUMP_HOST:$JUMP_PORT)"
    ssh -o StrictHostKeyChecking=no -o BatchMode=yes -o ConnectTimeout=8 \
      -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 \
      -i "$JUMP_KEY" -p "$JUMP_PORT" \
      -L "${BIND_HOST}:${local_port}:${ip}:22" \
      -N "$JUMP_USER@$JUMP_HOST"
    echo "[$name] tunnel rớt, thử lại sau 3s..."
    sleep 3
  done
}

for name in "${!TUNNELS[@]}"; do
  start_tunnel "$name" "${TUNNELS[$name]}" &
done

echo "Đã khởi động ${#TUNNELS[@]} tunnel: $BIND_HOST:2201/2202/2203 -> sandbox-01/02/03:22"
echo "Nhấn Ctrl+C để dừng."
wait
