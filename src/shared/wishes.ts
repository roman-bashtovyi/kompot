import type { UserId, Wish } from './types';

/**
 * A new wish and my own one open straight in the form. My partner's and shared
 * ones open to be read, with "Edit" one tap away.
 */
export function opensInForm(wish: Pick<Wish, 'owner_id'> | null, me: UserId): boolean {
  return !wish || wish.owner_id === me;
}

// A bare address as people type it: "shop.example/bag", without https://.
const BARE_ADDRESS = /^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)*\.\p{L}{2,}(:\d+)?([/?#]\S*)?$/u;

/** The web link in what was typed, or null if it isn't one. */
export function toLink(text: string): string | null {
  const typed = text.trim();
  try {
    const url = new URL(BARE_ADDRESS.test(typed) ? `https://${typed}` : typed);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * The link whose page should give the form a name and photo: the first one,
 * unless the wish was saved with it. Looking again would bring back a photo
 * that was removed.
 */
export function linkToPreview(links: string[], saved: string[]): string {
  const first = links.map(toLink).find((link) => link !== null) ?? '';
  return first === (saved[0] && toLink(saved[0])) ? '' : first;
}
