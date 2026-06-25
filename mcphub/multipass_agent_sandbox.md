# Thiết kế Sandbox Agent bằng LXD Container Pool và SSH Endpoint Cố Định

## 1. Mục tiêu

Tài liệu này mô tả ý tưởng xây dựng một môi trường sandbox cục bộ trên Linux để AI Agent có thể thực thi lệnh, chạy code, clone source, test project và thao tác với các tài nguyên như Docker, PostgreSQL, Redis trong một môi trường cô lập.

Mục tiêu chính:

- Agent có thể SSH vào môi trường Ubuntu thật để thực thi command.
- Môi trường thực thi có Docker Engine, Docker Compose và các tài nguyên phụ như PostgreSQL container.
- Sau mỗi lần test, môi trường có thể hard reset về trạng thái sạch.
- Quá trình reset không làm agent phải đổi địa chỉ SSH.
- Có thể chuẩn bị sẵn nhiều container sạch để agent chuyển sang container mới nhanh hơn.
- Container cũ được restore snapshot ở phía sau để tái sử dụng.

## 2. Tại sao dùng LXD thay vì Multipass VM

| Tiêu chí | Multipass (VM) | LXD (System Container) |
|---|---|---|
| Loại | Full VM (QEMU/KVM) | System container (dùng chung kernel) |
| RAM mỗi instance | 512MB - 4GB | 30 - 50MB |
| Khởi động | 10 - 30 giây | 1 - 2 giây |
| Snapshot/restore | 20 - 40 giây | **2 - 5 giây** |
| Pool 5 instance | ~10GB RAM | ~250MB RAM |
| Chạy Docker bên trong | Có | Có (nested container) |
| SSH vào được | Có | Có |
| Isolation | Hardware-level (kernel riêng) | Namespace + cgroup (kernel chung) |

LXD cho phép tạo pool lớn hơn, reset nhanh hơn, tốn ít tài nguyên hơn — phù hợp cho sandbox agent test code.

> **Lưu ý:** Canonical đã chuyển LXD sang license thương mại từ 2023. Fork mã nguồn mở là **Incus** (do cộng đồng Linux Containers duy trì). API gần như giống hệt LXD. Nếu bắt đầu mới, recommend dùng Incus. Tài liệu này dùng lệnh `lxc` — nếu dùng Incus thì thay bằng `incus`.

## 3. Bài toán cần giải quyết

Khi agent được phép thực thi lệnh trên môi trường thật, môi trường đó dễ bị thay đổi sau mỗi lần test. Ví dụ:

- Agent clone project vào workspace.
- Agent tạo file tạm.
- Agent cài package.
- Agent chạy Docker container.
- Agent tạo PostgreSQL database hoặc volume.
- Agent sửa cấu hình hệ thống.
- Agent làm hỏng network hoặc làm đầy disk.

Nếu chỉ dùng một container duy nhất, sau mỗi lần test cần restore snapshot. Với LXD, restore chỉ mất 2-5 giây, nhưng agent vẫn phải chờ. Để tối ưu, ta dùng mô hình **Container Pool + SSH Endpoint Cố Định**.

## 4. Ý tưởng tổng quan

Agent không SSH trực tiếp vào IP thật của từng container. Thay vào đó, agent luôn SSH vào một endpoint cố định trên máy host:

```text
host = 127.0.0.1
port = 2222
username = agent
```

Máy host sẽ có một controller chịu trách nhiệm điều hướng endpoint này sang container đang sẵn sàng.

Ví dụ:

```text
127.0.0.1:2222 → agent-sandbox-1:22
```

Khi agent test xong, controller chuyển endpoint sang container sạch khác:

```text
127.0.0.1:2222 → agent-sandbox-2:22
```

Container cũ được đánh dấu là dirty và restore snapshot ở phía sau.

## 5. Kiến trúc tổng thể

```text
User
  ↓
Agent / LangGraph
  ↓
sandbox.run_command(command)
  ↓
SSH endpoint cố định
127.0.0.1:2222
  ↓
Host Controller
  ↓
Active LXD Container
  ↓
Ubuntu + Docker + Workspace
  ↓
Docker Compose Services
  ├── PostgreSQL
  ├── Redis
  ├── Backend
  └── các service test khác
```

Ở phía host:

```text
Linux Host
  ├── LXD / Incus
  │     ├── agent-sandbox-1
  │     ├── agent-sandbox-2
  │     ├── agent-sandbox-3
  │     ├── agent-sandbox-4
  │     └── agent-sandbox-5
  │
  ├── SSH Forwarder (socat / iptables)
  │     └── 127.0.0.1:2222 → active container:22
  │
  └── Sandbox Controller
        ├── switch active container
        ├── mark dirty container
        ├── restore snapshot
        ├── health check
        └── maintain clean container pool
```

## 6. Thành phần chính

### 6.1 Agent

Agent là thành phần nhận yêu cầu người dùng, lập kế hoạch, gọi tool và đọc kết quả trả về.

Agent không cần biết chi tiết container nào đang chạy. Agent chỉ cần biết một địa chỉ SSH cố định:

```text
127.0.0.1:2222
```

Agent có thể thực thi các hành động như:

```bash
git clone <repo_url>
cd /home/agent/workspace/project
npm install
npm test
docker compose up -d
psql postgresql://agent:agentpass@localhost:5432/agentdb -c "select now();"
```

### 6.2 Sandbox Tool

Sandbox Tool là tool mà agent gọi để thực thi command trong container.

Ví dụ tool tối thiểu:

```text
sandbox.run_command(command)
```

Input:

```json
{
  "command": "docker ps"
}
```

Output:

```json
{
  "stdout": "...",
  "stderr": "...",
  "exit_code": 0
}
```

### 6.3 LXD Container

Mỗi LXD container là một Ubuntu system container độc lập, được cấu hình sẵn:

- Ubuntu 22.04
- OpenSSH Server
- Docker Engine (nested container)
- Docker Compose Plugin
- Git
- Python 3
- Node.js
- PostgreSQL client
- User `agent` riêng cho sandbox (không có sudo)
- Workspace riêng cho agent

Workspace:

```text
/home/agent/workspace
```

### 6.4 Docker trong Container (Nested)

Bên trong LXD container, agent có thể tạo thêm Docker container để phục vụ quá trình test.

```text
LXD Container
  └── Docker Engine (nested)
        ├── postgres container
        ├── redis container
        └── backend container
```

Để Docker chạy bên trong LXD, container cần bật nested mode:

```bash
lxc config set agent-sandbox-1 security.nesting=true
```

### 6.5 SSH Forwarder

SSH Forwarder giúp giữ địa chỉ SSH của agent cố định.

Agent luôn SSH vào:

```text
127.0.0.1:2222
```

Controller quyết định endpoint này đang trỏ vào container nào.

Có 2 cách forward trên Linux:

**Cách 1: socat (đơn giản, recommend cho dev)**

```bash
socat TCP-LISTEN:2222,fork,reuseaddr TCP:<CONTAINER_IP>:22
```

**Cách 2: iptables DNAT (native, recommend cho production)**

```bash
iptables -t nat -A PREROUTING -p tcp --dport 2222 -j DNAT --to-destination <CONTAINER_IP>:22
iptables -t nat -A POSTROUTING -j MASQUERADE
```

### 6.6 Sandbox Controller

Sandbox Controller chạy trên máy host và quản lý vòng đời container.

Nhiệm vụ:

- Chọn container sạch cho lần test mới.
- Chuyển SSH endpoint cố định sang container sạch.
- Đánh dấu container vừa test xong là dirty.
- Restore container dirty về snapshot clean.
- Đưa container đã restore trở lại pool sạch.
- Health check container đang active.

## 7. Cơ chế Container Pool

Thay vì chỉ có một container, hệ thống chuẩn bị sẵn nhiều container.

Ví dụ:

```text
agent-sandbox-1
agent-sandbox-2
agent-sandbox-3
agent-sandbox-4
agent-sandbox-5
```

Mỗi container có snapshot sạch tên là `clean`.

Trạng thái của container có thể gồm:

```text
clean       Container sạch, sẵn sàng cấp cho agent
active      Container đang được agent sử dụng
dirty       Container đã bị agent thay đổi sau test
restoring   Container đang restore snapshot
```

Ví dụ trạng thái pool:

```json
{
  "active": "agent-sandbox-1",
  "clean": ["agent-sandbox-2", "agent-sandbox-3", "agent-sandbox-4"],
  "dirty": ["agent-sandbox-5"],
  "restoring": []
}
```

Nhờ LXD nhẹ, có thể giữ pool 5 container mà chỉ tốn ~250MB RAM.

## 8. Luồng hoạt động chính

### 8.1 Bắt đầu một lượt test

```text
1. Controller lấy một container từ danh sách clean.
2. Controller chuyển SSH endpoint 127.0.0.1:2222 sang container đó.
3. Container được đánh dấu là active.
4. Agent SSH vào 127.0.0.1:2222.
5. Agent bắt đầu thực thi command.
```

### 8.2 Agent thực thi trong container

```text
1. Agent clone project.
2. Agent đọc file.
3. Agent cài dependency.
4. Agent tạo docker-compose.yml nếu cần.
5. Agent chạy PostgreSQL container (nested Docker).
6. Agent chạy test.
7. Agent đọc stdout, stderr, exit_code.
8. Agent trả kết quả về user.
```

### 8.3 Kết thúc một lượt test

```text
1. Controller đánh dấu container active là dirty.
2. Controller lấy container sạch tiếp theo từ pool.
3. Controller chuyển 127.0.0.1:2222 sang container sạch mới.
4. Agent có thể bắt đầu lượt test mới mà không đổi SSH config.
5. Container dirty được restore snapshot clean (~2-5 giây).
6. Container đã restore được đưa lại vào pool clean.
```

## 9. Hard Reset bằng Snapshot

Hard reset nghĩa là đưa toàn bộ container về trạng thái sạch ban đầu.

Với LXD, snapshot/restore dùng ZFS hoặc Btrfs ở filesystem level nên cực nhanh.

Tạo snapshot sạch:

```bash
lxc snapshot agent-sandbox-1 clean
```

Không cần stop container trước khi snapshot.

Restore container về snapshot clean:

```bash
lxc restore agent-sandbox-1 clean
```

Thời gian restore: **~2-5 giây** (so với 20-40 giây của Multipass VM).

## 10. Cách giữ SSH không đổi

### 10.1 Endpoint cố định

Agent luôn dùng một config SSH duy nhất:

```text
host = 127.0.0.1
port = 2222
username = agent
private_key = ./id_agent_sandbox
```

Agent không cần biết:

- Container nào đang active.
- IP thật của container là gì.
- Container vừa bị restore hay chưa.
- Container pool có bao nhiêu máy.

### 10.2 Forward bằng socat

Controller dùng socat để forward port:

```bash
socat TCP-LISTEN:2222,fork,reuseaddr TCP:<CONTAINER_IP>:22 &
```

Khi đổi container:

```text
1. Kill socat process cũ.
2. Lấy IP container mới.
3. Chạy socat mới.
4. Agent vẫn kết nối 127.0.0.1:2222.
```

Lấy IP container:

```bash
lxc list agent-sandbox-1 --format csv -c 4 | cut -d' ' -f1
```

## 11. Script triển khai

### 11.1 Cài đặt LXD trên host

```bash
sudo snap install lxd
sudo lxd init --auto
```

Nếu dùng Incus:

```bash
sudo apt install incus
sudo incus admin init --auto
```

Cấu hình storage pool dùng ZFS hoặc Btrfs để snapshot nhanh:

```bash
lxc storage create default zfs
```

### 11.2 Tạo container pool

```bash
for i in 1 2 3 4 5; do
  lxc launch ubuntu:22.04 agent-sandbox-$i
done
```

### 11.3 Cài môi trường trong container

```bash
for i in 1 2 3 4 5; do
  lxc exec agent-sandbox-$i -- bash -c '
    apt update && apt install -y \
      openssh-server \
      docker.io docker-compose-plugin \
      git curl \
      python3 python3-pip \
      nodejs npm \
      postgresql-client

    # Tạo user agent
    useradd -m -s /bin/bash agent
    echo "agent:agentpass" | chpasswd

    # Cho agent chạy Docker
    usermod -aG docker agent

    # Tạo workspace
    mkdir -p /home/agent/workspace
    chown agent:agent /home/agent/workspace

    # Bật SSH
    systemctl enable ssh
    systemctl start ssh
  '
done
```

### 11.4 Cài SSH key cho agent

```bash
# Tạo key pair trên host
ssh-keygen -t ed25519 -f ./id_agent_sandbox -N ""

# Copy public key vào tất cả container
for i in 1 2 3 4 5; do
  lxc exec agent-sandbox-$i -- bash -c "
    mkdir -p /home/agent/.ssh
    chmod 700 /home/agent/.ssh
  "
  lxc file push ./id_agent_sandbox.pub agent-sandbox-$i/home/agent/.ssh/authorized_keys
  lxc exec agent-sandbox-$i -- chown -R agent:agent /home/agent/.ssh
  lxc exec agent-sandbox-$i -- chmod 600 /home/agent/.ssh/authorized_keys
done
```

### 11.5 Bật nested Docker

```bash
for i in 1 2 3 4 5; do
  lxc config set agent-sandbox-$i security.nesting=true
  lxc restart agent-sandbox-$i
done
```

### 11.6 Tạo snapshot sạch

```bash
for i in 1 2 3 4 5; do
  lxc snapshot agent-sandbox-$i clean
done
```

### 11.7 Switch SSH endpoint

File: `switch-sandbox.sh`

```bash
#!/bin/bash
set -e

CONTAINER_NAME=$1
LISTEN_PORT=2222

if [ -z "$CONTAINER_NAME" ]; then
  echo "Usage: $0 <container-name>"
  exit 1
fi

echo "[1] Kill old socat on port $LISTEN_PORT"
pkill -f "socat TCP-LISTEN:$LISTEN_PORT" 2>/dev/null || true

echo "[2] Get container IP"
CONTAINER_IP=$(lxc list "$CONTAINER_NAME" --format csv -c 4 | cut -d' ' -f1)

if [ -z "$CONTAINER_IP" ]; then
  echo "ERROR: Cannot get IP for $CONTAINER_NAME"
  exit 1
fi

echo "Container: $CONTAINER_NAME"
echo "IP: $CONTAINER_IP"

echo "[3] Start socat forward $LISTEN_PORT -> $CONTAINER_NAME:22"
socat TCP-LISTEN:$LISTEN_PORT,fork,reuseaddr TCP:$CONTAINER_IP:22 &

sleep 1

echo "[4] Active sandbox endpoint:"
echo "ssh agent@127.0.0.1 -p $LISTEN_PORT -i ./id_agent_sandbox"
```

### 11.8 Restore container

File: `restore-sandbox.sh`

```bash
#!/bin/bash
set -e

CONTAINER_NAME=$1

if [ -z "$CONTAINER_NAME" ]; then
  echo "Usage: $0 <container-name>"
  exit 1
fi

echo "[1] Restore $CONTAINER_NAME to clean snapshot"
lxc restore "$CONTAINER_NAME" clean

echo "[2] Wait for container to be ready"
until lxc exec "$CONTAINER_NAME" -- systemctl is-system-running --wait 2>/dev/null; do
  sleep 1
done

echo "[3] Done"
lxc list "$CONTAINER_NAME"
```

### 11.9 Controller script đầy đủ

File: `sandbox-controller.sh`

```bash
#!/bin/bash
set -e

POOL_FILE="./sandbox-pool.json"
LISTEN_PORT=2222

# Khởi tạo pool state
init_pool() {
  cat > "$POOL_FILE" <<'EOF'
{
  "active": null,
  "clean": ["agent-sandbox-1","agent-sandbox-2","agent-sandbox-3","agent-sandbox-4","agent-sandbox-5"],
  "dirty": [],
  "restoring": []
}
EOF
  echo "Pool initialized"
}

# Lấy IP container
get_ip() {
  lxc list "$1" --format csv -c 4 | cut -d' ' -f1
}

# Cấp container sạch cho agent
acquire() {
  local next
  next=$(jq -r '.clean[0]' "$POOL_FILE")

  if [ "$next" = "null" ] || [ -z "$next" ]; then
    echo "ERROR: No clean container available"
    exit 1
  fi

  # Đánh dấu container cũ là dirty
  local current
  current=$(jq -r '.active' "$POOL_FILE")
  if [ "$current" != "null" ] && [ -n "$current" ]; then
    jq --arg c "$current" '.dirty += [$c] | .active = null' "$POOL_FILE" > tmp.$$ && mv tmp.$$ "$POOL_FILE"
  fi

  # Switch sang container mới
  jq --arg n "$next" '.clean -= [$n] | .active = $n' "$POOL_FILE" > tmp.$$ && mv tmp.$$ "$POOL_FILE"

  # Forward SSH
  pkill -f "socat TCP-LISTEN:$LISTEN_PORT" 2>/dev/null || true
  local ip
  ip=$(get_ip "$next")
  socat TCP-LISTEN:$LISTEN_PORT,fork,reuseaddr TCP:$ip:22 &

  echo "Active: $next ($ip)"
  echo "SSH: ssh agent@127.0.0.1 -p $LISTEN_PORT"
}

# Release container hiện tại và restore
release() {
  local current
  current=$(jq -r '.active' "$POOL_FILE")

  if [ "$current" = "null" ]; then
    echo "No active container"
    return
  fi

  echo "Releasing $current"

  # Cấp container sạch mới
  acquire

  # Restore container cũ ở background
  (
    jq --arg c "$current" '.dirty -= [$c] | .restoring += [$c]' "$POOL_FILE" > tmp.$$ && mv tmp.$$ "$POOL_FILE"

    lxc restore "$current" clean

    jq --arg c "$current" '.restoring -= [$c] | .clean += [$c]' "$POOL_FILE" > tmp.$$ && mv tmp.$$ "$POOL_FILE"

    echo "$current restored to clean"
  ) &
}

# Health check container active
health() {
  local current
  current=$(jq -r '.active' "$POOL_FILE")

  if [ "$current" = "null" ]; then
    echo "No active container"
    return
  fi

  local ip
  ip=$(get_ip "$current")
  if ssh -o ConnectTimeout=3 -o StrictHostKeyChecking=no -p 22 agent@"$ip" "echo ok" 2>/dev/null; then
    echo "$current: healthy"
  else
    echo "$current: UNHEALTHY"
  fi
}

# Hiển thị trạng thái pool
status() {
  jq '.' "$POOL_FILE"
}

case "${1:-}" in
  init)    init_pool ;;
  acquire) acquire ;;
  release) release ;;
  health)  health ;;
  status)  status ;;
  *)
    echo "Usage: $0 {init|acquire|release|health|status}"
    exit 1
    ;;
esac
```

## 12. Tool Agent SSH vào Sandbox

Tool Python dùng Paramiko:

```python
import paramiko


def run_in_sandbox(command: str, timeout: int = 120) -> dict:
    host = "127.0.0.1"
    port = 2222
    username = "agent"
    key_path = "./id_agent_sandbox"

    key = paramiko.Ed25519Key.from_private_key_file(key_path)

    client = paramiko.SSHClient()
    # Dùng known_hosts thay vì AutoAddPolicy để tránh MITM
    client.load_system_host_keys()
    client.set_missing_host_key_policy(paramiko.RejectPolicy())

    try:
        client.connect(
            hostname=host,
            port=port,
            username=username,
            pkey=key,
            timeout=10,
        )

        stdin, stdout, stderr = client.exec_command(command, timeout=timeout)

        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")
        exit_code = stdout.channel.recv_exit_status()

        return {
            "stdout": out,
            "stderr": err,
            "exit_code": exit_code,
        }

    finally:
        client.close()
```

## 13. Ví dụ test PostgreSQL trong container

Agent có thể tạo PostgreSQL container (nested Docker) trong LXD container:

```bash
docker run -d \
  --name sandbox-postgres \
  -e POSTGRES_USER=agent \
  -e POSTGRES_PASSWORD=agentpass \
  -e POSTGRES_DB=agentdb \
  -p 5432:5432 \
  postgres:16
```

Sau đó query:

```bash
psql postgresql://agent:agentpass@localhost:5432/agentdb -c "select version();"
```

Khi hard reset container, toàn bộ Docker container, volume, file và thay đổi bên trong sẽ quay về snapshot sạch.

## 14. Security

### 14.1 User agent không có sudo

Container tạo user `agent` riêng, không cấp sudo. Agent chỉ có quyền:

- Đọc/ghi trong `/home/agent/`
- Chạy Docker (qua docker group)
- SSH

### 14.2 Resource limit

Giới hạn tài nguyên mỗi container:

```bash
lxc config set agent-sandbox-1 limits.cpu=2
lxc config set agent-sandbox-1 limits.memory=2GB
lxc config set agent-sandbox-1 limits.disk=10GB
```

### 14.3 Network restriction

Nếu cần giới hạn agent không truy cập mạng nội bộ:

```bash
# Chỉ cho phép truy cập internet, không cho phép truy cập LAN
lxc config device add agent-sandbox-1 eth0 nic \
  nictype=bridged \
  parent=lxdbr0 \
  security.mac_filtering=true
```

### 14.4 SSH host key

Dùng `RejectPolicy()` thay vì `AutoAddPolicy()` trong Paramiko. Sau khi tạo container lần đầu, lưu host key vào `known_hosts`.

## 15. Demo đề xuất

### Demo 1: Agent test với PostgreSQL

```text
1. Controller: ./sandbox-controller.sh acquire
2. Agent SSH vào 127.0.0.1:2222.
3. Agent chạy docker run PostgreSQL.
4. Agent tạo bảng demo.
5. Agent insert dữ liệu.
6. Agent query dữ liệu.
7. Agent trả kết quả về user.
```

### Demo 2: Hard reset nhanh

```text
1. Agent tạo file rác trong container.
2. Agent tạo PostgreSQL container.
3. Controller: ./sandbox-controller.sh release
4. Agent vẫn SSH vào 127.0.0.1:2222 nhưng đã vào container mới.
5. Container cũ restore snapshot ở background (~2-5 giây).
6. Kiểm tra container cũ đã sạch trở lại.
```

### Demo 3: Container Pool

```text
1. agent-sandbox-1 đang active.
2. agent-sandbox-2,3,4 clean, chờ sẵn.
3. agent-sandbox-5 restoring.
4. Khi test xong, endpoint chuyển sang agent-sandbox-2.
5. agent-sandbox-1 restore snapshot (~2-5 giây).
6. agent-sandbox-1 quay lại clean pool.
```

## 16. So sánh với giải pháp khác

| Tiêu chí | LXD Pool (bài này) | Multipass VM | Docker sandbox | E2B (cloud) |
|---|---|---|---|---|
| Tốc độ reset | ~2-5s | ~20-40s | ~1s (nhưng isolation yếu) | ~3-5s |
| RAM cho 5 instance | ~250MB | ~10GB | ~500MB | N/A (cloud) |
| Chạy Docker bên trong | Có (nested) | Có | Không (DinD phức tạp) | Có |
| Isolation | Tốt (namespace) | Rất tốt (kernel riêng) | Yếu | Rất tốt |
| Chi phí | Free | Free | Free | Trả phí |
| SSH vào được | Có | Có | Cần setup | Có |
| Phù hợp cho | Dev/staging sandbox | Untrusted code | Lightweight tasks | Production |

## 17. Kiến trúc tích hợp với MCPHub

Sandbox nên được expose như một MCP server riêng:

```text
Agent
  ↓
MCPHub
  ↓
Sandbox MCP Server
  ↓
SSH Endpoint 127.0.0.1:2222
  ↓
Active LXD Container
```

Các tool ban đầu:

```text
sandbox.run_command(command)
sandbox.read_file(path)
sandbox.write_file(path, content)
sandbox.reset_hard()
```

Ở giai đoạn đầu, chỉ cần một tool là đủ:

```text
sandbox.run_command(command)
```

Các thao tác reset, switch container nên để controller gọi, không nên để agent tự ý điều khiển hạ tầng.

## 18. Hướng triển khai tối thiểu

```text
1. Cài LXD/Incus trên máy Linux host.

2. Tạo 3 container:
   - agent-sandbox-1
   - agent-sandbox-2
   - agent-sandbox-3

3. Cài Docker, Git, Python, Node.js vào tất cả container.

4. Bật security.nesting=true cho Docker nested.

5. Tạo user agent (không sudo) + SSH key.

6. Tạo snapshot clean cho tất cả container.

7. Viết script sandbox-controller.sh:
   - acquire: cấp container sạch + forward SSH
   - release: đổi container + restore cái cũ
   - status: xem trạng thái pool

8. Viết tool run_in_sandbox(command):
   - SSH vào 127.0.0.1:2222
   - chạy command
   - trả stdout, stderr, exit_code

9. Demo agent chạy PostgreSQL container trong sandbox.
```

## 19. Kết luận

Thiết kế dùng LXD Container Pool và SSH Endpoint cố định trên Linux giúp xây dựng một sandbox thật cho agent mà không cần dùng cloud.

Ý tưởng cốt lõi:

```text
Agent luôn SSH vào 127.0.0.1:2222.
Controller quyết định endpoint này trỏ vào container sạch nào.
Container sau khi bị agent test sẽ được hard reset bằng snapshot (~2-5 giây).
Pool nhiều container giúp agent không phải chờ restore.
```

Ưu điểm so với Multipass VM:
- Reset nhanh hơn ~10 lần (2-5s vs 20-40s).
- Tốn ít tài nguyên hơn ~40 lần (250MB vs 10GB cho 5 instance).
- Pool lớn hơn (5-10 container dễ dàng).
- Setup đơn giản hơn trên Linux.

Đây là hướng phù hợp nếu mục tiêu là xây dựng sandbox thực thi cục bộ trên Linux, có khả năng chạy Docker/PostgreSQL/backend thật, nhưng vẫn đảm bảo có thể quay lại trạng thái sạch sau mỗi lần test.
