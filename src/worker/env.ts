import type { InitDataUser } from './auth';
import type { SpaceStore } from './data/store';
import type { Space } from './spaces';

/** The one time zone that decides "today" and reminder times (the TIMEZONE var, Kyiv by default). */
export const timezoneOf = (env: Env) => env.TIMEZONE || 'Europe/Kyiv';

/** Hono typing for this app: Cloudflare bindings plus what the auth middleware sets. */
export interface AppEnv {
  Bindings: Env;
  Variables: {
    user: InitDataUser;
    /** The caller's space. */
    space: Space;
    /** Data access limited to that space; routes reach the database only through it. */
    store: SpaceStore;
  };
}

declare global {
  interface Env {
    /** Only for tests: the address of a local fake of Telegram's Bot API. */
    TELEGRAM_API_URL?: string;
  }
}
