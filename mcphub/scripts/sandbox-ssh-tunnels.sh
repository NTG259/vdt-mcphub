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
# dự án; TUNNEL_BIND_HOST phải khớp với SANDBOX_SSH_TUNNEL_HOST),
# IP_RECHECK_INTERVAL_SEC (mặc định 20).
#
# Vì sao cần tự kiểm tra lại IP định kỳ: sau mỗi lượt test, LxdSandboxProvider
# reset container bằng stop -> restore snapshot -> start. Container khởi động
# lại có thể nhận IP nội bộ khác (DHCP của bridge LXD). Một `ssh -L` chỉ tra IP
# đích MỘT LẦN lúc mở tunnel rồi giữ cố định cho tới khi chính kết nối đó rớt —
# nếu container đổi IP mà tunnel không rớt, tunnel vẫn âm thầm trỏ vào đúng địa
# chỉ IP cũ đó, có thể giờ đã bị container/máy khác chiếm — agent tưởng đang
# SSH vào sandbox của mình nhưng thực chất thực thi lệnh ở một nơi khác. Watcher
# bên dưới định kỳ tra lại IP thật của từng container và buộc tunnel khởi động
# lại ngay khi phát hiện lệch, thay vì chờ tunnel tự rớt (có thể không bao giờ
# rớt do lý do khác với việc container đổi IP).

set -uo pipefail

JUMP_HOST="${LXD_SSH_HOST:-117.0.134.230}"
JUMP_PORT="${LXD_SSH_PORT:-2222}"
JUMP_USER="${LXD_SSH_USER:-giang}"
JUMP_KEY="${LXD_SSH_KEY_PATH:-$HOME/.ssh/mcphub_sandbox}"
PROJECT="${LXD_PROJECT:-mcphub-sandbox}"
BIND_HOST="${TUNNEL_BIND_HOST:-192.168.1.8}"
IP_RECHECK_INTERVAL_SEC="${IP_RECHECK_INTERVAL_SEC:-20}"

# Nơi lưu trạng thái "IP hiện tunnel đang trỏ tới + PID tiến trình ssh" cho
# từng container — cần một file riêng vì tiến trình watcher chạy trong subshell
# nền (`( ... ) &`), không đọc được biến bash được gán sau ở tiến trình cha.
STATE_DIR="$(mktemp -d)"
# Dọn cả các watcher + tiến trình ssh -L nền khi script bị dừng (Ctrl+C) —
# trước đây chỉ có 1 tầng tunnel nên orphan process ít quan trọng, giờ thêm
# tầng watcher nên dọn hẳn cho sạch.
trap 'kill $(jobs -p) 2>/dev/null; rm -rf "$STATE_DIR"' EXIT

# container-name -> local-port, đọc trực tiếp từ bảng sandbox_leases trong DB
# (qua `pnpm sandbox:list-ssh-tunnels`) thay vì hardcode ở đây — tên container
# thật do scripts/setup-lxd-sandbox.sh tạo ra trước đây từng lệch với danh
# sách cố định ở bản cũ của script này (mcphub-sbx-001 vs mcphub-sandbox-01),
# khiến tunnel không bao giờ khớp đúng container mà một lease đang thực sự trỏ
# tới. Đọc thẳng từ DB đảm bảo tunnel và backend luôn thấy cùng một danh sách.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

declare -A TUNNELS=()
while IFS=: read -r name port; do
  if [ -n "$name" ] && [ -n "$port" ]; then
    TUNNELS["$name"]="$port"
  fi
done < <(cd "$PROJECT_ROOT" && pnpm run -s sandbox:list-ssh-tunnels 2>/dev/null | grep -E '^[^:[:space:]]+:[0-9]+$')

if [ ${#TUNNELS[@]} -eq 0 ]; then
  echo "Không lấy được danh sách container từ DB (pnpm sandbox:list-ssh-tunnels)." >&2
  echo "Kiểm tra kết nối DB / biến môi trường trong .env rồi chạy lại." >&2
  exit 1
fi

echo "Danh sách container/port lấy từ DB:"
for name in "${!TUNNELS[@]}"; do
  echo "  $name -> ${TUNNELS[$name]}"
done

ssh_jump() {
  ssh -o StrictHostKeyChecking=no -o BatchMode=yes -o ConnectTimeout=8 \
    -i "$JUMP_KEY" -p "$JUMP_PORT" "$JUMP_USER@$JUMP_HOST" "$@"
}

get_container_ip() {
  local name="$1"
  ssh_jump "lxc --project $PROJECT list $name -c 4 --format csv" \
    | grep -oE '10\.[0-9]+\.[0-9]+\.[0-9]+' | head -1
}

# Watcher nền: định kỳ tra lại IP thật của container qua jump host; nếu khác
# IP mà tunnel hiện tại đang forward tới (đọc từ state file), kill tiến trình
# ssh đang giữ tunnel — vòng lặp chính bên dưới sẽ tự phát hiện tunnel rớt,
# tra lại IP mới, và mở lại đúng địa chỉ hiện tại của container.
watch_ip_drift() {
  local name="$1" state_file="$2"
  while true; do
    sleep "$IP_RECHECK_INTERVAL_SEC"

    [ -f "$state_file" ] || continue
    read -r tunneled_ip ssh_pid < "$state_file" 2>/dev/null || continue
    [ -n "$ssh_pid" ] || continue
    kill -0 "$ssh_pid" 2>/dev/null || continue  # tunnel đã rớt, vòng lặp chính tự lo

    local current_ip
    current_ip=$(get_container_ip "$name")
    if [ -n "$current_ip" ] && [ "$current_ip" != "$tunneled_ip" ]; then
      echo "[$name] container đổi IP ($tunneled_ip -> $current_ip, có thể do vừa reset) — khởi động lại tunnel"
      kill "$ssh_pid" 2>/dev/null
    fi
  done
}

# Container có thể bị xóa/tạo lại hoặc reset (IP nội bộ đổi) — mỗi lần tunnel
# rớt (kể cả do bị watch_ip_drift chủ động kill), tra lại IP mới nhất qua jump
# host trước khi mở lại, thay vì khoá cứng một IP suốt vòng đời script.
start_tunnel() {
  local name="$1" local_port="$2"
  local state_file="$STATE_DIR/$name"

  watch_ip_drift "$name" "$state_file" &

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
      -N "$JUMP_USER@$JUMP_HOST" &
    local ssh_pid=$!
    echo "$ip $ssh_pid" > "$state_file"
    wait "$ssh_pid"
    echo "[$name] tunnel rớt (tự nhiên, hoặc bị buộc restart vì đổi IP), thử lại sau 3s..."
    sleep 3
  done
}

for name in "${!TUNNELS[@]}"; do
  start_tunnel "$name" "${TUNNELS[$name]}" &
done

echo "Đã khởi động ${#TUNNELS[@]} tunnel qua $BIND_HOST (xem danh sách container/port ở trên)."
echo "Nhấn Ctrl+C để dừng."
wait
