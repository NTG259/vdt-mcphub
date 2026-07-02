type OwnedItemLike = {
  owner?: string;
  visibility?: string;
};

type UserLike = {
  id?: string;
  username: string;
  isAdmin?: boolean;
} | null | undefined;

// Read access: admins see everything, owners see their own item regardless of
// visibility, everyone else only sees it if it is marked 'public'.
export const canViewBuiltinContent = (item: OwnedItemLike, user: UserLike): boolean => {
  if (!user) return false;
  if (user.isAdmin) return true;
  if (item.owner && item.owner === (user.id ?? user.username)) return true;
  return item.visibility === 'public';
};

// Write access (edit/delete): 'public' visibility never grants write access to
// non-owners — only the owner or an admin may mutate an item.
export const canManageBuiltinContent = (item: OwnedItemLike, user: UserLike): boolean => {
  if (!user) return false;
  if (user.isAdmin) return true;
  return Boolean(item.owner && item.owner === (user.id ?? user.username));
};
