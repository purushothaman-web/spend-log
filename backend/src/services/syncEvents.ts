import { WorkspaceModel } from '../models/v1';
import { SyncChangeModel, type SyncEntityType } from '../models/v1/SyncModels';

export async function nextWorkspaceSeq(workspaceId: unknown): Promise<number> {
  const updated = await WorkspaceModel.findOneAndUpdate(
    { _id: workspaceId },
    { $inc: { syncSeq: 1 } },
    { new: true }
  ).select('syncSeq');

  const candidate = updated?.syncSeq ?? 1;
  const last = await SyncChangeModel.findOne({ workspaceId }).sort({ seq: -1 }).select('seq');
  if (last && last.seq >= candidate) {
    const bumped = await WorkspaceModel.findOneAndUpdate(
      { _id: workspaceId },
      { $set: { syncSeq: last.seq + 1 } },
      { new: true }
    ).select('syncSeq');
    return bumped?.syncSeq ?? last.seq + 1;
  }
  return candidate;
}

export async function recordSyncChange(params: {
  workspaceId: unknown;
  ownerId: unknown;
  entityType: SyncEntityType;
  entityId: string;
  operation: 'upsert' | 'tombstone';
  revision: number;
  payload?: Record<string, unknown> | null;
}): Promise<number> {
  const seq = await nextWorkspaceSeq(params.workspaceId);
  await SyncChangeModel.create({
    workspaceId: params.workspaceId,
    ownerId: params.ownerId,
    seq,
    entityType: params.entityType,
    entityId: params.entityId,
    operation: params.operation,
    revision: params.revision,
    payload: params.payload ?? null,
  });
  return seq;
}

export function serializeSyncTransaction(tx: Record<string, unknown>) {
  return {
    id: String(tx._id),
    accountId: String(tx.accountId),
    targetAccountId: tx.targetAccountId ? String(tx.targetAccountId) : null,
    kind: String(tx.kind),
    amountMinor: String(tx.amountMinor),
    currency: String(tx.currency),
    occurredOn: String(tx.occurredOn),
    merchant: String(tx.merchant),
    categoryId: String(tx.categoryId),
    method: String(tx.method || 'other'),
    notes: String(tx.notes || ''),
    tags: Array.isArray(tx.tags) ? tx.tags.map(String) : [],
    deletedAt: tx.deletedAt ? new Date(tx.deletedAt as string | Date).toISOString() : null,
    revision: Number(tx.revision ?? 1),
  };
}

export function serializeSyncAccount(acc: Record<string, unknown>) {
  return {
    id: String(acc._id),
    label: String(acc.label),
    type: String(acc.type),
    currency: String(acc.currency),
    openingBalanceMinor: String(acc.openingBalanceMinor),
    openingDate: String(acc.openingDate),
    archivedAt: acc.archivedAt ? new Date(acc.archivedAt as string | Date).toISOString() : null,
    revision: Number(acc.revision ?? 1),
  };
}

export function serializeSyncBudget(b: Record<string, unknown>) {
  return {
    id: String(b._id),
    cycleKey: String(b.cycleKey),
    cycleType: String(b.cycleType),
    categoryId: String(b.categoryId),
    limitMinor: String(b.limitMinor),
    rolloverEnabled: Boolean(b.rolloverEnabled),
    rolloverMinor: String(b.rolloverMinor || '0'),
    revision: Number(b.revision ?? 1),
  };
}

export function serializeSyncGoal(g: Record<string, unknown>) {
  return {
    id: String(g._id),
    name: String(g.name),
    priority: Number(g.priority ?? 1),
    targetMinor: String(g.targetMinor),
    currentMinor: String(g.currentMinor || '0'),
    deadlineOn: String(g.deadlineOn),
    isEmergencyFund: Boolean(g.isEmergencyFund),
    protectedReserve: Boolean(g.protectedReserve),
    revision: Number(g.revision ?? 1),
  };
}
