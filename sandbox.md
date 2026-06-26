# Ke hoach cai dat Sandbox Linux bang LXD

## 1. Muc tieu

Sandbox duoc dung cho module testing khi model can chay lenh, doc/ghi file tam, goi tool hoac kiem thu ket qua trong mot moi truong tach biet voi host.

Muc tieu chinh:

- Khong cho model/agent chay lenh truc tiep tren host.
- Moi phien test duoc cap mot moi truong Linux rieng.
- Tai nguyen duoc gioi han CPU, RAM, disk, thoi gian chay va network.
- Chay xong phai reset ve trang thai sach.
- Co the gan sandbox voi `TestSession`, `Skill`, `Group` va danh sach resource duoc phep dung.
- Backend kiem soat toan bo vong doi sandbox, frontend chi hien thi trang thai va log can thiet.

## 2. De xuat giai phap

Dung LXD lam sandbox provider cho Linux.

Ly do chon LXD:

- Tao/xoa/clone container nhanh, phu hop cho test session ngan.
- Ho tro snapshot de reset ve trang thai sach.
- Co profile de gioi han CPU, memory, disk, network.
- Container mac dinh la unprivileged, an toan hon privileged container.
- Co the nang cap sang LXD VM neu can chay workload khong tin cay hoac can tach kernel.

Khuyen nghi:

- Giai doan MVP dung unprivileged LXD container.
- Khong dung `security.privileged=true`.
- Khong mount `/var/run/docker.sock`, LXD socket, home directory hoac host filesystem vao sandbox.
- Neu workload co the doc hai, chay exploit kernel, hoac khong tin cay, nen dung LXD VM thay vi container vi container van dung chung kernel voi host.

## 3. Kien truc tong quan

```text
Frontend Testing Page
        |
        v
Testing API
        |
        v
TestSession Service
        |
        +--> Sandbox Manager
        |       |
        |       +--> LxdSandboxProvider
        |       |       |
        |       |       +--> LXD project/profile/container/snapshot
        |       |
        |       +--> Sandbox Lease Pool
        |
        +--> Tool Runner / Group Runner
        |
        +--> Model Caller
```

Y tuong chinh:

- `SandboxManager` la interface noi bo, khong phu thuoc truc tiep vao LXD.
- `LxdSandboxProvider` la implementation dau tien.
- `SandboxLeasePool` quan ly container san co de giam thoi gian khoi tao.
- Moi `TestSession` nhan mot lease sandbox, chay xong release va reset.

## 4. Thanh phan chinh

### 4.1. SandboxProvider

Interface de backend lam viec voi sandbox.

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

### 4.2. LxdSandboxProvider

Chiu trach nhiem goi LXD CLI/API:

- Tao LXD project rieng cho sandbox, vi du `mcphub-sandbox`.
- Tao profile rieng, vi du `mcphub-sandbox-profile`.
- Clone container tu base snapshot.
- Gan resource limit.
- Exec command ben trong container.
- Reset container ve snapshot sach.
- Destroy container neu bi loi.

### 4.3. Sandbox Lease Pool

Trang thai cua mot sandbox:

- `available`: san sang cap cho test session.
- `leased`: dang duoc mot test session su dung.
- `resetting`: dang reset ve snapshot sach.
- `broken`: loi, khong cap tiep.

Lease can co TTL de tranh viec session treo giu container mai.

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

## 5. Cau hinh LXD de xuat

### 5.1. Project

Tao project rieng:

```bash
lxc project create mcphub-sandbox
lxc project switch mcphub-sandbox
```

Project rieng giup tach container/profile/network/storage cua sandbox khoi cac workload khac.

### 5.2. Storage

Khuyen nghi dung ZFS hoac Btrfs cho production de snapshot/clone nhanh.

Khong nen dung loop-backed storage pool cho production. Loop-backed phu hop thu nghiem local, nhung khong phu hop workload dai han.

### 5.3. Profile

Profile nen co cac gioi han toi thieu:

```bash
lxc profile create mcphub-sandbox-profile
lxc profile set mcphub-sandbox-profile limits.cpu 2
lxc profile set mcphub-sandbox-profile limits.memory 2GiB
lxc profile set mcphub-sandbox-profile limits.processes 512
```

Disk nen dung device rieng co size limit:

```bash
lxc profile device add mcphub-sandbox-profile root disk path=/ pool=default size=10GiB
```

Network tuy theo muc tieu:

- Neu test khong can internet: dung isolated bridge hoac chan egress bang firewall.
- Neu can goi API noi bo: chi allowlist endpoint can thiet.
- Neu can internet: gioi han timeout, domain allowlist neu co the, va ghi log network policy.

### 5.4. Base image

Tao mot base container chua cac dependency can thiet:

```bash
lxc launch images:ubuntu/24.04 mcphub-base -p mcphub-sandbox-profile
lxc exec mcphub-base -- apt-get update
lxc exec mcphub-base -- apt-get install -y bash curl git python3 nodejs npm
lxc snapshot mcphub-base clean
```

Khi can sandbox moi:

```bash
lxc copy mcphub-base/clean mcphub-sbx-001
lxc start mcphub-sbx-001
```

Sau khi chay xong:

```bash
lxc stop mcphub-sbx-001 --force
lxc restore mcphub-sbx-001 clean
```

Tuy nhien tren production nen de backend quan ly cac lenh nay qua `LxdSandboxProvider`, khong goi thu cong trong luong chinh.

## 6. Luong chay TestSession

```text
1. User chon model, skill, group.
2. Backend tao TestSession.
3. SandboxManager acquire sandbox lease.
4. Backend inject prompt/resource/test files vao sandbox neu can.
5. Model duoc goi voi context cua skill va tool catalog cua group.
6. Neu model goi tool can thuc thi lenh/file, ToolRunner chay trong sandbox.
7. Backend thu log, stdout, stderr, artifact va ket qua.
8. TestSession ket thuc hoac timeout.
9. Sandbox release va reset ve snapshot sach trong finally block.
```

Dieu quan trong: sandbox phai duoc release trong moi truong hop, ke ca khi model call loi, tool loi, timeout hoac user huy session.

## 7. Quan he voi Skill, Resource va Group

### Skill

Skill cung cap instruction va danh sach resource lien quan.

Sandbox khong nen gan cung vao Skill. Cung mot Skill co the test bang nhieu Group hoac policy sandbox khac nhau.

### Resource

Resource chi nen duoc dua vao sandbox khi thuc su can cho test.

Voi sensitive resource:

- Khong hien raw content tren frontend neu da bi redact.
- Chi inject vao sandbox khi session duoc phep.
- Nen mount/copy theo file tam co TTL.
- Sau session phai reset sandbox de xoa dau vet.

### Group

Group dai dien cho tap MCP server/tool ma model duoc phep dung trong phien test.

Trong testing flow, user chon:

- Model
- Skill
- Group

Backend tu do lay tool catalog cua Group va chi cho model goi cac tool trong Group da chon.

## 8. Thiet ke database de xuat

### 8.1. SandboxConfig

Luu cau hinh provider.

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

### 8.2. SandboxLease

Luu trang thai cap phat sandbox.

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

### 8.3. TestSession bo sung

Bo sung lien ket sandbox vao test session.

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

## 9. API noi bo de xuat

Khong nen expose API sandbox truc tiep cho frontend o giai doan dau. Frontend thao tac qua Testing API.

API noi bo:

- `SandboxManager.acquire(testSessionId, policy)`
- `SandboxManager.exec(leaseId, command, options)`
- `SandboxManager.writeFile(leaseId, path, content)`
- `SandboxManager.readFile(leaseId, path)`
- `SandboxManager.release(leaseId)`
- `SandboxManager.cleanupExpiredLeases()`

Testing API:

- `POST /api/testing/sessions`
- `GET /api/testing/sessions/:id`
- `POST /api/testing/sessions/:id/cancel`
- `GET /api/testing/sessions/:id/events`

## 10. Bao mat

Bat buoc:

- Chay unprivileged container.
- Cam privileged container trong config mac dinh.
- Khong mount Docker socket, LXD socket hoac host filesystem.
- Gioi han CPU, memory, process va disk.
- Gioi han timeout tung lenh va timeout toan session.
- Reset sandbox sau moi session.
- Redact secret trong log.
- Khong tra ve raw sensitive resource cho frontend neu user khong co quyen.
- Validate path khi doc/ghi file, chi cho phep trong workspace cua sandbox.

Nen co:

- Network egress policy.
- Audit log cho moi lenh exec.
- Max output size cho stdout/stderr.
- Kill process tree khi timeout.
- Cleanup job dinh ky de xu ly lease het han.
- Danh dau sandbox `broken` neu reset/exec gap loi bat thuong.

## 11. Cac phase trien khai

### Phase 1: Cai dat LXD va tao moi truong co ban

- Cai LXD tren Linux host.
- Chay `lxd init` hoac `lxd init --preseed`.
- Tao project `mcphub-sandbox`.
- Tao storage pool bang ZFS/Btrfs neu co the.
- Tao profile `mcphub-sandbox-profile`.
- Tao base container va snapshot `clean`.

Ket qua: co the clone/start/exec/reset container thu cong.

### Phase 2: Tao SandboxProvider trong backend

- Tao interface `SandboxProvider`.
- Tao `LxdSandboxProvider`.
- Implement `acquire`, `exec`, `writeFile`, `readFile`, `release`, `reset`.
- Dung command runner co timeout, max output va error handling.

Ket qua: backend co the dieu khien LXD qua mot lop abstraction.

### Phase 3: Lease Pool

- Tao bang/entity `SandboxLease`.
- Pre-create mot so sandbox container.
- Implement acquire/release/reset.
- Them TTL va cleanup job.

Ket qua: moi test session co sandbox rieng, chay xong reset.

### Phase 4: Tich hop TestSession

- Khi tao test session, acquire sandbox.
- Luu `sandboxLeaseId` vao session.
- Tool runner chi exec trong sandbox cua session.
- Luon release sandbox trong `finally`.

Ket qua: module testing khong chay lenh tren host nua.

### Phase 5: Resource injection

- Copy resource can dung vao sandbox workspace.
- Sensitive resource chi inject khi policy cho phep.
- Khong ghi secret vao log.
- Sau session sandbox reset de xoa file tam.

Ket qua: Skill co the dung resource trong test nhung van kiem soat duoc pham vi ro ri.

### Phase 6: Network policy va hardening

- Them cau hinh network theo mode: disabled, internal-only, limited-egress, open.
- Them firewall/allowlist neu can.
- Them audit log lenh exec.
- Them gioi han output va artifact.

Ket qua: sandbox co policy phu hop voi tung loai test.

### Phase 7: Chuyen sang LXD VM khi can

Neu can chay code khong tin cay hoac can cach ly kernel:

- Tao provider mode `lxd-vm`.
- Dung VM image thay container image.
- Chap nhan thoi gian khoi tao cham hon de doi lay cach ly tot hon.

Ket qua: co duong nang cap bao mat khi workload rui ro cao.

## 12. Cau hinh mau

```env
SANDBOX_PROVIDER=lxd
SANDBOX_ENABLED=true
LXD_PROJECT=mcphub-sandbox
LXD_PROFILE=mcphub-sandbox-profile
LXD_BASE_INSTANCE=mcphub-base
LXD_BASE_SNAPSHOT=clean
SANDBOX_POOL_SIZE=3
SANDBOX_DEFAULT_TIMEOUT_SEC=120
SANDBOX_MAX_OUTPUT_BYTES=1048576
SANDBOX_NETWORK_POLICY=internal-only
```

## 13. Ranh gioi MVP

Nen lam trong MVP:

- LXD container unprivileged.
- Project/profile rieng.
- Base snapshot.
- Lease pool nho.
- Exec command co timeout.
- Reset sau moi session.
- Tich hop voi TestSession va Group tool runner.

Chua can lam ngay:

- UI quan tri sandbox rieng.
- Dynamic package install theo tung test.
- Multi-host sandbox scheduler.
- Full network policy UI.
- LXD VM mode neu test hien tai la trusted/internal.

## 14. Tai lieu tham khao

- LXD documentation: https://canonical.com/lxd/docs/latest/
- LXD initialization: https://canonical.com/lxd/docs/latest/howto/initialize/
- LXD security: https://canonical.com/lxd/docs/latest/explanation/security/
