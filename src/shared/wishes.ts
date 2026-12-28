import type { UserId, Wish } from './types';

/**
 * A new wish and my own one open straight in the form. My partner's and shared
 * ones open to be read, with "Edit" one tap away.
 */
export function opensInForm(wish: Pick<Wish, 'owner_id'> | null, me: UserId): boolean {
  return !wish || wish.owner_id === me;
}
