import mongoose from 'mongoose';

export interface AdminFieldCleanupResult {
  mode: 'dry-run' | 'apply';
  matchedUsers: number;
  modifiedUsers: number;
}

/**
 * Safely removes obsolete platform-level admin/role fields from `users`
 * without altering user identities, credentials, or financial records.
 */
export async function runRemoveAdminFieldsMigration(
  mode: 'dry-run' | 'apply' = 'dry-run'
): Promise<AdminFieldCleanupResult> {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection is not active');
  }

  const filter = {
    $or: [
      { isAdmin: { $exists: true } },
      { role: { $exists: true } },
      { isSuperAdmin: { $exists: true } },
    ],
  };

  const users = db.collection('users');
  const matchedUsers = await users.countDocuments(filter);

  if (mode === 'dry-run' || matchedUsers === 0) {
    return { mode, matchedUsers, modifiedUsers: 0 };
  }

  const res = await users.updateMany(filter, {
    $unset: { isAdmin: '', role: '', isSuperAdmin: '' },
  });

  return {
    mode,
    matchedUsers,
    modifiedUsers: res.modifiedCount,
  };
}
