import { SandboxLeaseDao } from '../../dao/SandboxLeaseDao.js';
import { listInstances, LXD_BASE_INSTANCE, LXD_BASE_SNAPSHOT } from './lxdCli.js';

export interface ReconcileResult {
  added: string[];
  alreadyTracked: string[];
  skippedNotReady: string[];
}

// Đối chiếu container thật trên LXD với bảng sandbox_leases, đăng ký lại
// những container đã tồn tại nhưng chưa có bản ghi lease (ví dụ do được
// provision trước khi DB kết nối, hoặc bản ghi lease bị mất/reset).
export async function reconcileSandboxLeases(dao: SandboxLeaseDao): Promise<ReconcileResult> {
  const [instances, existingLeases] = await Promise.all([listInstances(), dao.findAll()]);
  const trackedNames = new Set(existingLeases.map((l) => l.containerName));

  const result: ReconcileResult = { added: [], alreadyTracked: [], skippedNotReady: [] };

  for (const instance of instances) {
    if (instance.name === LXD_BASE_INSTANCE()) continue; // template, not a leasable sandbox

    if (trackedNames.has(instance.name)) {
      result.alreadyTracked.push(instance.name);
      continue;
    }

    const hasCleanSnapshot = (instance.snapshots ?? []).some((s) => s.name === LXD_BASE_SNAPSHOT());
    if (instance.status !== 'Running' || !hasCleanSnapshot) {
      result.skippedNotReady.push(instance.name);
      continue;
    }

    await dao.create({ provider: 'lxd', containerName: instance.name, status: 'available' });
    result.added.push(instance.name);
  }

  return result;
}
