import { z } from 'zod';
import type { Queryable } from './db.js';
import { ApiError } from './errors.js';
export const roleSchema = z.enum(['owner','caregiver','communicator','auditor']);
export type Role = z.infer<typeof roleSchema>;
export type Operation = 'read' | 'write' | 'manage' | 'audit';
export function permits(role: Role, operation: Operation): boolean {
  return role === 'owner' || operation === 'read' && (role === 'caregiver' || role === 'communicator') ||
    operation === 'write' && role === 'caregiver' || operation === 'audit' && role === 'auditor';
}
export async function authorize(db: Queryable, accountId: string, profileId: string, operation: Operation, lock = false): Promise<{ role: Role; owner_id: string }> {
  // All writes lock the profile before checking its current membership. Grant changes use the same lock.
  // This helper is also the required authorization boundary for any future queue worker.
  // Separate statements matter: a joined SELECT waiting for a lock can retain the old membership snapshot.
  if (lock) {
    const profile = await db.query('SELECT id FROM profiles WHERE id=$1 FOR UPDATE', [profileId]);
    if (!profile.rowCount) throw new ApiError(404, 'profile_not_found');
  }
  const result = await db.query(`SELECT m.role,p.owner_id FROM profiles p JOIN memberships m ON m.profile_id=p.id
    JOIN app_accounts a ON a.id=m.account_id AND a.disabled_at IS NULL
    WHERE p.id=$1 AND m.account_id=$2`, [profileId, accountId]);
  const row = result.rows[0];
  if (!row) throw new ApiError(404, 'profile_not_found');
  if (!permits(row.role, operation)) throw new ApiError(403, 'permission_denied');
  return row;
}
