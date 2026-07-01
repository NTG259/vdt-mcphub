import { getUserDao } from '../dao/index.js';

/**
 * Resolve the owner to persist when a caller didn't supply one.
 * Falls back to an admin user's id (DB mode stores owner as a UUID FK) or
 * username (JSON mode). Never returns the literal string 'admin' — writing
 * that as owner violates the owner UUID foreign key constraint in DB mode.
 */
export async function resolveDefaultOwner(owner?: string | null): Promise<string | undefined> {
  if (owner) return owner;
  const admins = await getUserDao().findAdmins();
  const admin = admins[0];
  return admin ? (admin.id ?? admin.username) : undefined;
}
