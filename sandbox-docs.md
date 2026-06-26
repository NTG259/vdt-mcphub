# Tài liệu kỹ thuật — Sandbox Module

## 1. Tổng quan

Sandbox là môi trường Linux cách ly, được dùng bởi module Testing. Khi model cần thực thi lệnh, đọc/ghi file, hoặc gọi tool trong một phiên kiểm thử, toàn bộ tác động được giới hạn bên trong container sandbox — không bao giờ chạy trực tiếp trên máy host.

**Các đảm bảo cốt lõi:**
- Model/agent không thể chạy lệnh trực tiếp trên host.
- Mỗi phiên kiểm thử có môi trường Linux riêng biệt.
- Tài nguyên (CPU, RAM, disk, thời gian, mạng) được giới hạn cứng.
- Sandbox được reset về trạng thái sạch sau mỗi phiên.
- Backend kiểm soát toàn bộ vòng đời sandbox; frontend chỉ hiển thị trạng thái và log cần thiết.

---

## 2. Lựa chọn công nghệ: LXD

LXD được dùng làm sandbox provider cho môi trường Linux.

**Lý do chọn LXD:**
- Tạo/clone/xóa container nhanh — phù hợp cho các phiên kiểm thử ngắn.
- Hỗ trợ snapshot để reset về trạng thái sạch.
- Profile cho phép giới hạn CPU, bộ nhớ, disk, và mạng.
- Container mặc định là unprivileged — an toàn hơn privileged container.
- Có thể nâng cấp lên LXD VM nếu cần cách ly kernel.

**Quy tắc bắt buộc:**
- Luôn dùng unprivileged container (`security.privileged=false`).
- Không mount `/var/run/docker.sock`, LXD socket, hay filesystem của host vào sandbox.
- Dùng LXD VM thay vì container nếu workload không đáng tin cậy hoặc có thể khai thác kernel.

---

## 3. Kiến trúc tổng quan

```
Frontend Testing Page
        |
        v
Testing API (POST /api/testing/sessions, GET /api/testing/sessions/:id, ...)
        |
        v
TestSessionService
        |
        +--> SandboxManager
        |       |
        |       +--> LxdSandboxProvider  -->  LXD (project / profile / container / snapshot)
        |       |
        |       +--> SandboxLeasePool
        |
        +--> ToolRunner
        |
        +--> ModelCaller
```

**Quyết định thiết kế chính:**
- `SandboxManager` là interface nội bộ — không phụ thuộc trực tiếp vào LXD.
- `LxdSandboxProvider` là implementation đầu tiên.
- `SandboxLeasePool` giữ sẵn các container đã khởi động để giảm thời gian chờ.
- Mỗi `TestSession` nhận một sandbox lease, sử dụng xong thì release và reset.

---

## 4. Chi tiết từng thành phần

### 4.1 Interface SandboxProvider

```ts
interface SandboxProvider {
  acquire(input: AcquireSandboxInput): Promise<SandboxLease>;
  exec(leaseId: string, command: ExecCommandInput): Promise<ExecCommandResult>;
  writeFile(leaseId: string, path: string, content: string): Promise<void>;
  readFile(leaseId: string, path: string): Promise<string>;
  release(leaseId: string): Promise<void>;
  reset(leaseId: string): Promise<void>;
}
```

### 4.2 LxdSandboxProvider

Chịu trách nhiệm gọi LXD CLI/API:
- Tạo LXD project riêng dành cho sandbox (ví dụ: `mcphub-sandbox`).
- Tạo profile riêng (ví dụ: `mcphub-sandbox-profile`).
- Clone container từ base snapshot.
- Áp dụng giới hạn tài nguyên.
- Thực thi lệnh bên trong container.
- Reset container về snapshot sạch.
- Đánh dấu container là `broken` và xóa nếu gặp lỗi không thể phục hồi.

### 4.3 SandboxLeasePool

Quản lý pool container và trạng thái vòng đời của chúng.

**Các trạng thái của lease:**

| Trạng thái | Ý nghĩa |
|---|---|
| `available` | Sẵn sàng được cấp cho một phiên kiểm thử |
| `leased` | Đang được một phiên kiểm thử sử dụng |
| `resetting` | Đang được khôi phục về snapshot sạch |
| `broken` | Trạng thái lỗi — không được cấp tiếp |

Mỗi lease có TTL để tránh trường hợp một phiên bị treo giữ container mãi mãi.

```ts
interface SandboxLease {
  id: string;
  provider: 'lxd';
  containerName: string;
  status: 'available' | 'leased' | 'resetting' | 'broken';
  testSessionId?: string;
  leasedAt?: string;
  expiresAt?: string;
}
```

### 4.4 ModelCaller

Gửi prompt (từ Skill) và danh sách tool (từ Group) tới LLM. Nhận về phản hồi dạng text hoặc `tool_call`.

Model không bao giờ thực thi bất cứ điều gì trực tiếp — nó chỉ khai báo ý định muốn gọi tool nào.

### 4.5 ToolRunner

Nhận `tool_call` từ ModelCaller, xác nhận tool thuộc Group đã chọn, sau đó thực thi lệnh bên trong sandbox thông qua `SandboxManager.exec()`. Trả kết quả stdout/stderr về cho ModelCaller để model tiếp tục xử lý.

**Vòng lặp thực thi:**

```
ModelCaller ──tool_call──▶ ToolRunner ──exec──▶ Sandbox (LXD container)
     ▲                                                  |
     └──────────── kết quả (stdout / stderr) ◀──────────┘
     |
     └── (model lặp lại cho đến khi trả lời cuối cùng)
```

---

## 5. Luồng chạy TestSession

```
1. Người dùng chọn model, skill, group.
2. Backend tạo TestSession.
3. SandboxManager cấp một sandbox lease.
4. Backend inject prompt/resource/file kiểm thử vào sandbox nếu cần.
5. ModelCaller gửi context của skill và danh sách tool của group tới model.
6. Nếu model gọi tool_call, ToolRunner thực thi bên trong sandbox.
7. Backend thu thập log, stdout, stderr, artifact và kết quả.
8. TestSession kết thúc hoặc hết thời gian chờ.
9. Sandbox được release và reset về snapshot sạch trong khối finally.
```

**Quan trọng:** Sandbox phải được release trong mọi trường hợp — lỗi model, lỗi tool, timeout, hay người dùng hủy phiên. Luôn dùng `try/finally`.

---

## 6. Cấu trúc file (Backend)

Toàn bộ code sandbox nằm trong `mcphub/src/` — không tách thành package riêng ở giai đoạn này.

```
mcphub/src/
├── controllers/
│   └── testingController.ts
├── services/
│   ├── sandbox/
│   │   ├── SandboxProvider.ts          # interface
│   │   ├── LxdSandboxProvider.ts       # implementation cho LXD
│   │   └── SandboxLeasePool.ts         # quản lý pool container
│   └── testing/
│       ├── TestSessionService.ts       # điều phối toàn bộ luồng
│       ├── ToolRunner.ts               # thực thi tool_call trong sandbox
│       └── ModelCaller.ts             # gọi LLM
├── dao/
│   ├── SandboxLeaseDao.ts
│   └── TestSessionDao.ts
└── db/entities/
    ├── SandboxLease.ts
    └── TestSession.ts
```

---

## 7. Thiết kế cơ sở dữ liệu

### SandboxConfig

Lưu cấu hình provider (một bản ghi cho mỗi môi trường triển khai).

```ts
interface SandboxConfig {
  id: string;
  provider: 'lxd';
  enabled: boolean;
  project: string;
  profile: string;
  baseImage: string;
  baseSnapshot: string;
  maxCpu: number;
  maxMemoryMb: number;
  maxDiskGb: number;
  defaultTimeoutSec: number;
  networkPolicy: 'disabled' | 'internal-only' | 'limited-egress' | 'open';
  createdAt: string;
  updatedAt: string;
}
```

### SandboxLease

Theo dõi trạng thái cấp phát của từng container trong pool.

```ts
interface SandboxLeaseEntity {
  id: string;
  provider: 'lxd';
  containerName: string;
  status: 'available' | 'leased' | 'resetting' | 'broken';
  testSessionId?: string;
  leasedAt?: string;
  expiresAt?: string;
  lastResetAt?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}
```

### TestSession (các trường liên quan sandbox)

```ts
interface TestSession {
  id: string;
  modelId: string;
  skillName: string;
  groupId: string;
  sandboxLeaseId?: string;
  sandboxProvider?: 'lxd';
  status: 'queued' | 'running' | 'passed' | 'failed' | 'error' | 'cancelled';
  startedAt?: string;
  finishedAt?: string;
}
```

---

## 8. Cấu hình LXD trên host

> **Lưu ý triển khai:** Backend MCPHub chạy trên Windows, LXD chạy trên Linux server riêng. Toàn bộ phần này thực hiện bằng cách SSH vào Linux server. Backend giao tiếp với LXD qua SSH (xem mục 11 — Biến môi trường).

---

### 8.0 Các lỗi thường gặp và nguyên nhân

Ghi lại để tránh lặp lại khi thiết lập mới.

| Lỗi | Nguyên nhân | Cách sửa |
|---|---|---|
| `permission denied unix.socket` | User chưa trong group `lxd`, hoặc chưa áp dụng group sau khi thêm | Chạy `newgrp lxd` sau `usermod`, không cần logout |
| `image not found "ubuntu/24.04"` | Remote `images:` dùng alias khác với remote `ubuntu:` | Dùng `ubuntu:24.04` thay vì `images:ubuntu/24.04` |
| `No root device could be found` | Profile custom không có device `root disk` | Thêm `root disk path=/ pool=default` vào profile |
| Container không có mạng, `apt-get` thất bại | Profile custom không có device `eth0` | Thêm `eth0 nic network=lxdbr0` vào profile |
| Lỗi khi chạy lại script do object đã tồn tại | Script không kiểm tra trước khi tạo | Dùng script idempotent có kiểm tra `grep -q` trước mỗi bước |

**Tại sao profile custom thiếu disk và network?**

Khi dùng `-p mcphub-sandbox-profile` (chỉ một profile), LXD **không** tự kế thừa profile `default`. Profile `default` của project `default` mới có sẵn `root disk` và `eth0`. Profile custom tạo mới hoàn toàn trống — phải thêm đủ 2 device này thủ công.

---

### 8.1 Kết nối SSH vào Linux server

```bash
ssh ubuntu@<IP_LINUX_SERVER>
```

---

### 8.2 Cài đặt LXD và cấp quyền user

```bash
sudo snap install lxd
```

> Cài LXD qua snap — cách khuyến nghị chính thức. Snap tự cập nhật và quản lý phiên bản.

```bash
sudo usermod -aG lxd "$USER"
```

> Thêm user hiện tại vào group `lxd`. Sau lệnh này, shell hiện tại **chưa** nhận group mới.

```bash
newgrp lxd
```

> Áp dụng group `lxd` cho shell hiện tại ngay lập tức, không cần logout. Từ đây trở đi dùng `lxc` không cần `sudo`.

> **Lưu ý:** `newgrp lxd` mở một sub-shell mới. Nếu đang chạy script, cần chạy lại script trong shell này.

---

### 8.3 Khởi tạo LXD

```bash
lxd init --auto
```

> Khởi tạo LXD với cấu hình mặc định: tạo storage pool `default` dùng driver `dir`, tạo bridge network `lxdbr0` với NAT. Phù hợp cho môi trường dev/staging.

Kiểm tra storage pool đã tạo:

```bash
lxc storage list
```

> Kết quả mong đợi: có pool tên `default` ở trạng thái `CREATED`. Pool này được dùng trong bước tạo profile (`pool=default`).

**Tùy chọn cho production — dùng ZFS (snapshot/clone nhanh hơn):**

```bash
sudo lxd init --preseed <<EOF
config: {}
networks:
- config:
    ipv4.address: 10.100.0.1/24
    ipv4.nat: "true"
    ipv6.address: none
  name: lxdbr0
  type: bridge
storage_pools:
- config:
    size: 50GB
  driver: zfs
  name: default
profiles:
- config: {}
  devices:
    eth0:
      name: eth0
      network: lxdbr0
      type: nic
    root:
      path: /
      pool: default
      type: disk
  name: default
EOF
```

> `--preseed` nhận cấu hình YAML qua stdin, tạo toàn bộ storage + network + profile mặc định trong một lệnh. ZFS cho phép snapshot và clone tức thì (copy-on-write), nhanh hơn nhiều so với `dir` driver.

---

### 8.4 Tạo project riêng cho sandbox

```bash
lxc project create mcphub-sandbox \
  -c features.images=true \
  -c features.profiles=true \
  -c features.networks=false
```

> Tạo project `mcphub-sandbox` với:
> - `features.images=true` — project có namespace image riêng.
> - `features.profiles=true` — project có profile riêng, không kế thừa từ project `default`.
> - `features.networks=false` — dùng chung network `lxdbr0` từ project `default` thay vì tạo network riêng.

> Project giúp cách ly hoàn toàn container/profile của sandbox khỏi workload khác trên cùng máy.

> **Quan trọng:** Từ đây, tất cả lệnh `lxc` đều thêm `--project mcphub-sandbox`. Backend cũng luôn truyền flag này — không phụ thuộc vào context CLI.

---

### 8.5 Tạo profile giới hạn tài nguyên

```bash
lxc --project mcphub-sandbox profile create mcphub-sandbox-profile
```

> Tạo profile rỗng. Profile mới tạo trong một project có `features.profiles=true` **không** kế thừa bất kỳ device nào từ profile `default` của project gốc — phải thêm thủ công cả disk lẫn network.

```bash
lxc --project mcphub-sandbox profile set mcphub-sandbox-profile limits.cpu 2
```

> Giới hạn tối đa **2 CPU core**. Ngăn một test session chiếm toàn bộ CPU của host.

```bash
lxc --project mcphub-sandbox profile set mcphub-sandbox-profile limits.memory 2GiB
```

> Giới hạn **2 GiB RAM**. Container bị OOM-kill nếu vượt mức — bảo vệ host khỏi memory leak từ test session.

```bash
lxc --project mcphub-sandbox profile set mcphub-sandbox-profile limits.processes 512
```

> Giới hạn **512 process** trong container. Ngăn fork bomb hoặc process leak làm cạn PID table của host.

```bash
lxc --project mcphub-sandbox profile device add mcphub-sandbox-profile \
  root disk path=/ pool=default size=10GiB
```

> Thêm device `root disk` — **bắt buộc**, thiếu device này LXD báo lỗi `No root device could be found` và không tạo được container. `pool=default` trỏ đến storage pool đã tạo ở bước 8.3. `size=10GiB` giới hạn dung lượng ghi tối đa.

```bash
lxc --project mcphub-sandbox profile device add mcphub-sandbox-profile \
  eth0 nic network=lxdbr0 name=eth0
```

> Thêm device `eth0` — **bắt buộc để có mạng**. Thiếu device này container tạo được nhưng không có internet, các lệnh `apt-get` sẽ thất bại. `network=lxdbr0` gắn vào bridge đã tạo ở bước 8.3.

Kiểm tra profile đủ cấu hình:

```bash
lxc --project mcphub-sandbox profile show mcphub-sandbox-profile
```

> Kết quả đúng phải có đủ `limits.cpu`, `limits.memory`, `limits.processes`, device `root` và device `eth0`.

---

### 8.6 Tạo base container và snapshot sạch

```bash
lxc --project mcphub-sandbox launch ubuntu:24.04 mcphub-base \
  --profile mcphub-sandbox-profile
```

> Tạo và khởi động container từ image Ubuntu 24.04 LTS.
>
> **Lưu ý remote image:**
> - `ubuntu:24.04` — remote chính thức của Ubuntu (cloud-images.ubuntu.com). **Dùng cái này.**
> - `images:ubuntu/24.04` — remote cộng dụng linuxcontainers.org, dùng alias khác, hay gây lỗi `image not found`. Không dùng.
>
> `--profile mcphub-sandbox-profile` — chỉ dùng profile custom (không kèm profile `default` vì project riêng đã tách biệt).

```bash
sleep 8
```

> Chờ container boot xong và network interface sẵn sàng trước khi chạy `apt-get`.

```bash
lxc --project mcphub-sandbox exec mcphub-base -- \
  bash -c "until ping -c1 archive.ubuntu.com &>/dev/null; do sleep 2; done"
```

> Đợi đến khi container có thể ping được internet. Không có bước này, `apt-get` có thể thất bại nếu network chưa sẵn sàng.

```bash
lxc --project mcphub-sandbox exec mcphub-base -- apt-get update -y
```

> Cập nhật danh sách package bên trong container.

```bash
lxc --project mcphub-sandbox exec mcphub-base -- \
  apt-get install -y bash curl git python3 python3-pip nodejs npm
```

> Cài dependency tối thiểu để model có thể chạy script trong sandbox.

```bash
lxc --project mcphub-sandbox exec mcphub-base -- apt-get clean
```

> Xóa cache apt để snapshot nhỏ hơn — không ảnh hưởng chức năng.

```bash
lxc --project mcphub-sandbox snapshot mcphub-base clean
```

> Tạo snapshot tên `clean`. Đây là **điểm khôi phục chuẩn** — backend gọi `lxc restore <container> clean` sau mỗi test session để đưa container về trạng thái này.

---

### 8.7 Pre-create pool container

Tạo sẵn 3 container trong pool (tương ứng `SANDBOX_POOL_SIZE=3`):

```bash
lxc --project mcphub-sandbox copy mcphub-base/clean mcphub-sbx-001
lxc --project mcphub-sandbox start mcphub-sbx-001

lxc --project mcphub-sandbox copy mcphub-base/clean mcphub-sbx-002
lxc --project mcphub-sandbox start mcphub-sbx-002

lxc --project mcphub-sandbox copy mcphub-base/clean mcphub-sbx-003
lxc --project mcphub-sandbox start mcphub-sbx-003
```

> `copy mcphub-base/clean <tên>` — clone container mới từ snapshot `clean`. Bản copy hoàn toàn độc lập, thay đổi trong `mcphub-sbx-00x` không ảnh hưởng `mcphub-base`.
> `start` — khởi động container vào trạng thái `RUNNING`, sẵn sàng nhận lệnh exec từ backend.
>
> Pool 3 container = tối đa 3 phiên test chạy song song cùng lúc.

Sau bước này, thêm 3 bản ghi vào bảng `sandbox_leases` trong database với `status = 'available'`:

```sql
INSERT INTO sandbox_leases (id, provider, container_name, status, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'lxd', 'mcphub-sbx-001', 'available', now(), now()),
  (gen_random_uuid(), 'lxd', 'mcphub-sbx-002', 'available', now(), now()),
  (gen_random_uuid(), 'lxd', 'mcphub-sbx-003', 'available', now(), now());
```

> Backend không tự discover container từ LXD — nó chỉ quản lý những container được đăng ký trong bảng `sandbox_leases`. Thiếu bước này, pool sẽ không có lease nào ở trạng thái `available` và mọi test session sẽ báo lỗi "No sandbox container available".

---

### 8.8 Script tự động hoàn chỉnh (idempotent)

Lưu thành `setup-lxd-sandbox.sh`, upload và chạy trên Linux server. Script tự kiểm tra từng bước — chạy lại không bị lỗi nếu đã tồn tại.

```bash
#!/bin/bash
set -euo pipefail

echo "=== [1/6] Cài đặt LXD ==="

if ! snap list lxd &>/dev/null; then
  sudo snap install lxd
else
  echo "LXD đã được cài, bỏ qua."
fi

# Thêm user vào group lxd nếu chưa có
if ! groups "$USER" | grep -q '\blxd\b'; then
  sudo usermod -aG lxd "$USER"
  echo ""
  echo ">>> Đã thêm $USER vào group lxd."
  echo ">>> Chạy lệnh sau rồi chạy lại script:"
  echo ">>>   newgrp lxd"
  exit 0
fi

echo "=== [2/6] Khởi tạo LXD ==="

if ! lxc storage list 2>/dev/null | grep -q "default"; then
  lxd init --auto
  echo "LXD đã được khởi tạo."
else
  echo "LXD đã được khởi tạo trước đó, bỏ qua."
fi

echo "=== [3/6] Tạo project mcphub-sandbox ==="

if lxc project list | grep -q "mcphub-sandbox"; then
  echo "Project đã tồn tại, bỏ qua."
else
  lxc project create mcphub-sandbox \
    -c features.images=true \
    -c features.profiles=true \
    -c features.networks=false
  echo "Đã tạo project mcphub-sandbox."
fi

echo "=== [4/6] Tạo profile giới hạn tài nguyên ==="

PROFILE="mcphub-sandbox-profile"
P="--project mcphub-sandbox"

if lxc $P profile list | grep -q "$PROFILE"; then
  echo "Profile đã tồn tại, cập nhật cấu hình."
else
  lxc $P profile create "$PROFILE"
fi

lxc $P profile set "$PROFILE" limits.cpu 2
lxc $P profile set "$PROFILE" limits.memory 2GiB
lxc $P profile set "$PROFILE" limits.processes 512

# Root disk — bắt buộc, thiếu sẽ lỗi "No root device could be found"
if lxc $P profile device list "$PROFILE" | grep -q "^root"; then
  lxc $P profile device set "$PROFILE" root size=10GiB
else
  lxc $P profile device add "$PROFILE" root disk path=/ pool=default size=10GiB
fi

# Network device — bắt buộc để apt-get hoạt động trong container
if lxc $P profile device list "$PROFILE" | grep -q "^eth0"; then
  echo "Device eth0 đã tồn tại."
else
  lxc $P profile device add "$PROFILE" eth0 nic network=lxdbr0 name=eth0
fi

echo "Profile hiện tại:"
lxc $P profile show "$PROFILE"

echo "=== [5/6] Tạo base container và snapshot sạch ==="

if lxc $P list --format csv | grep -q "^mcphub-base,"; then
  echo "Container mcphub-base đã tồn tại, bỏ qua."
else
  # Dùng remote 'ubuntu:' (Ubuntu official), không dùng 'images:ubuntu/...'
  lxc $P launch ubuntu:24.04 mcphub-base --profile "$PROFILE"

  echo "Chờ container boot và network sẵn sàng..."
  sleep 8
  lxc $P exec mcphub-base -- \
    bash -c "until ping -c1 archive.ubuntu.com &>/dev/null; do sleep 2; done"

  lxc $P exec mcphub-base -- apt-get update -y
  lxc $P exec mcphub-base -- apt-get install -y bash curl git python3 python3-pip nodejs npm
  lxc $P exec mcphub-base -- apt-get clean

  lxc $P snapshot mcphub-base clean
  echo "Đã tạo snapshot 'clean'."
fi

# Đảm bảo snapshot tồn tại dù container đã có sẵn
if ! lxc $P info mcphub-base | grep -q "clean"; then
  echo "Snapshot 'clean' chưa có, tạo mới..."
  lxc $P snapshot mcphub-base clean
fi

echo "=== [6/6] Pre-create pool containers ==="

for i in 001 002 003; do
  NAME="mcphub-sbx-$i"
  if lxc $P list --format csv | grep -q "^$NAME,"; then
    echo "$NAME đã tồn tại, bỏ qua."
  else
    lxc $P copy mcphub-base/clean "$NAME"
    lxc $P start "$NAME"
    echo "Đã tạo và khởi động $NAME."
  fi
done

echo ""
echo "=== Hoàn tất! ==="
lxc $P list
echo ""
echo "Kiểm tra exec vào container:"
lxc $P exec mcphub-sbx-001 -- bash -c "echo 'sandbox ok' && uname -a"
```

**Cách chạy:**

```bash
# Upload script lên server
scp setup-lxd-sandbox.sh ubuntu@<IP>:~/

# SSH vào server
ssh ubuntu@<IP>

# Lần đầu — script dừng lại, hướng dẫn chạy newgrp
bash setup-lxd-sandbox.sh

# Áp dụng group lxd cho shell hiện tại
newgrp lxd

# Chạy lại — lần này chạy thông toàn bộ
bash setup-lxd-sandbox.sh
```

---

### 8.9 Kiểm tra thủ công sau khi cài

```bash
lxc --project mcphub-sandbox list
```

> Kết quả mong đợi: `mcphub-base` (STOPPED hoặc RUNNING) và 3 container `mcphub-sbx-00x` đều ở trạng thái `RUNNING`.

```bash
lxc --project mcphub-sandbox exec mcphub-sbx-001 -- bash -c "echo 'sandbox ok'"
```

> Nếu in ra `sandbox ok` — container đang hoạt động bình thường.

```bash
lxc --project mcphub-sandbox info mcphub-sbx-001
```

> Xem chi tiết: trạng thái, IP, CPU/RAM đang dùng.

---

### 8.10 Lệnh reset thủ công (dùng khi debug)

```bash
lxc --project mcphub-sandbox stop mcphub-sbx-001 --force
lxc --project mcphub-sandbox restore mcphub-sbx-001 clean
lxc --project mcphub-sandbox start mcphub-sbx-001
```

> Ba lệnh này chính là những gì backend tự động gọi qua `LxdSandboxProvider.reset()` sau mỗi test session. Chỉ cần chạy thủ công khi debug.
>
> - `stop --force` — dừng ngay, không chờ graceful shutdown.
> - `restore <tên> clean` — xóa toàn bộ thay đổi, đưa về đúng trạng thái snapshot `clean`.
> - `start` — khởi động lại, sẵn sàng cho phiên kế tiếp.

---

## 9. Thiết kế API

Frontend chỉ tương tác qua Testing API. Nội bộ sandbox không được expose trực tiếp.

### Testing API (công khai)

| Phương thức | Đường dẫn | Mô tả |
|---|---|---|
| POST | `/api/testing/sessions` | Tạo phiên kiểm thử mới |
| GET | `/api/testing/sessions/:id` | Lấy trạng thái và kết quả phiên |
| POST | `/api/testing/sessions/:id/cancel` | Hủy phiên đang chạy |
| GET | `/api/testing/sessions/:id/events` | Stream log/sự kiện (SSE) |

### SandboxManager (nội bộ)

| Phương thức | Mô tả |
|---|---|
| `acquire(testSessionId, policy)` | Lấy container từ pool |
| `exec(leaseId, command, options)` | Chạy lệnh bên trong container |
| `writeFile(leaseId, path, content)` | Ghi file vào container |
| `readFile(leaseId, path)` | Đọc file từ container |
| `release(leaseId)` | Trả container về pool |
| `cleanupExpiredLeases()` | Công việc định kỳ thu hồi lease hết hạn |

---

## 10. Yêu cầu bảo mật

### Bắt buộc

- Chỉ chạy unprivileged container.
- Cấm `security.privileged=true` trong cấu hình mặc định.
- Không mount Docker socket, LXD socket, hay filesystem của host.
- Giới hạn cứng về CPU, bộ nhớ, số tiến trình và disk.
- Timeout cho từng lệnh và timeout cho toàn phiên.
- Reset sandbox sau mỗi phiên, không có ngoại lệ.
- Redact thông tin bí mật trong log.
- Kiểm tra đường dẫn file khi đọc/ghi — chỉ cho phép trong workspace của sandbox.
- Không trả nội dung thô của sensitive resource về frontend nếu người dùng không có quyền.

### Khuyến nghị

- Chính sách egress mạng (disabled / internal-only / limited-egress / open).
- Audit log cho mỗi lệnh exec.
- Giới hạn kích thước tối đa của stdout/stderr.
- Kill toàn bộ process tree khi timeout.
- Công việc dọn dẹp định kỳ để thu hồi lease hết hạn.
- Đánh dấu sandbox là `broken` và bỏ qua nếu reset/exec gặp lỗi không thể phục hồi.

---

## 11. Biến môi trường

```env
# ── Sandbox chung ──────────────────────────────────────────
SANDBOX_PROVIDER=lxd
SANDBOX_ENABLED=true
SANDBOX_POOL_SIZE=3
SANDBOX_DEFAULT_TIMEOUT_SEC=120
SANDBOX_MAX_OUTPUT_BYTES=1048576
SANDBOX_NETWORK_POLICY=internal-only

# ── LXD config ─────────────────────────────────────────────
LXD_PROJECT=mcphub-sandbox
LXD_PROFILE=mcphub-sandbox-profile
LXD_BASE_INSTANCE=mcphub-base
LXD_BASE_SNAPSHOT=clean

# ── SSH (bắt buộc khi backend Windows, LXD trên Linux riêng) ──
LXD_SSH_HOST=192.168.1.100        # IP hoặc hostname của Linux server
LXD_SSH_USER=ubuntu               # user SSH trên Linux server
LXD_SSH_KEY_PATH=C:/Users/you/.ssh/id_rsa   # đường dẫn private key (dùng forward slash)
LXD_SSH_PORT=22                   # port SSH (mặc định 22)
```

**Khi backend và LXD cùng chạy trên Linux:** bỏ 4 biến `LXD_SSH_*` — backend sẽ gọi `lxc` trực tiếp mà không qua SSH.

---

## 12. Các giai đoạn triển khai

| Giai đoạn | Phạm vi | Kết quả |
|---|---|---|
| 1 | Cài LXD, tạo project/profile/base snapshot | Có thể clone/start/exec/reset container thủ công |
| 2 | Implement `SandboxProvider` + `LxdSandboxProvider` | Backend điều khiển LXD qua lớp abstraction |
| 3 | `SandboxLeasePool` với TTL và cleanup job | Mỗi phiên kiểm thử có container riêng, reset sau khi dùng xong |
| 4 | Tích hợp với `TestSession` | Module Testing không còn chạy lệnh trên host |
| 5 | Resource injection có TTL | Skill có thể dùng resource trong test nhưng vẫn kiểm soát phạm vi rò rỉ |
| 6 | Chính sách mạng và audit log | Sandbox có chính sách phù hợp với từng loại kiểm thử |
| 7 | Chế độ LXD VM (khi cần) | Đường nâng cấp bảo mật cho workload rủi ro cao |

---

## 13. Phạm vi MVP

**Cần làm trong MVP:**
- Container LXD unprivileged.
- Project và profile riêng.
- Base snapshot để clone nhanh.
- Pool nhỏ (3–5 container).
- Thực thi lệnh với timeout.
- Reset sau mỗi phiên.
- Tích hợp với TestSession và Group ToolRunner.

**Chưa cần làm ngay:**
- Giao diện quản trị sandbox riêng.
- Cài đặt package động theo từng kiểm thử.
- Bộ lập lịch sandbox đa host.
- Giao diện cấu hình chính sách mạng đầy đủ.
- Chế độ LXD VM (trừ khi workload hiện tại không đáng tin cậy).
