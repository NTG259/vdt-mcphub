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

/**
 * Generic owner/visibility access check shared by skill (BuiltinPrompt), resource
 * (BuiltinResource) and any other owned+visibility item. Admins can always access;
 * non-admins can access items they own or that are marked 'public'.
 */
export function canAccessOwnedItem(
  item: { owner?: string; visibility?: string },
  user: { id?: string; username: string; isAdmin?: boolean } | null | undefined,
): boolean {
  if (!user) return false;
  if (user.isAdmin) return true;
  if (item.owner && item.owner === (user.id ?? user.username)) return true;
  // Treat a missing visibility as 'public' (legacy rows predating this column,
  // or callers that bypass DAO-level normalization) rather than only exact
  // 'public' equality, so pre-existing content isn't silently hidden.
  return item.visibility !== 'private';
}

/**
 * Mutation (update/delete) check: unlike canAccessOwnedItem, 'public' visibility
 * grants read access to everyone but never grants write access to non-owners.
 * Only the owner or an admin may mutate an item.
 */
export function canMutateOwnedItem(
  item: { owner?: string },
  user: { id?: string; username: string; isAdmin?: boolean } | null | undefined,
): boolean {
  if (!user) return false;
  if (user.isAdmin) return true;
  return Boolean(item.owner && item.owner === (user.id ?? user.username));
}
