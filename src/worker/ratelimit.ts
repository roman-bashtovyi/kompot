// Per-person rate limits (Workers Rate Limiting binding, see wrangler.jsonc).
// Keys are Telegram user ids, never IP addresses: many people share one IP on
// mobile networks.

/** True when this person went over the limit. Fails open if the limiter itself errors. */
export async function overLimit(limiter: RateLimit, userId: number): Promise<boolean> {
  try {
    const { success } = await limiter.limit({ key: String(userId) });
    return !success;
  } catch (err) {
    console.warn('rate limiter unavailable', err);
    return false;
  }
}
