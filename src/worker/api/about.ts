import { Hono, type Context } from 'hono';
import type { About, AboutItem } from '../../shared/types';
import type { AppEnv } from '../env';
import { aboutList, body } from '../input';

export const about = new Hono<AppEnv>();

/** Both people of the caller's space: each reads the other's, and writes only their own. */
async function read(c: Context<AppEnv>): Promise<About> {
  const { results } = await c.env.DB.prepare('SELECT user_id, about FROM members WHERE space_id = ?')
    .bind(c.var.space.id)
    .all<{ user_id: number; about: string }>();
  const of = (mine: boolean): AboutItem[] => JSON.parse(results.find((r) => (r.user_id === c.var.user.id) === mine)?.about ?? '[]');
  return { mine: of(true), partner: of(false) };
}

about.get('/', async (c) => c.json(await read(c)));

/** Replaces my own lines. */
about.put('/', async (c) => {
  const items = aboutList((await body(c.req)).items, 'items');
  await c.env.DB.prepare('UPDATE members SET about = ? WHERE user_id = ?').bind(JSON.stringify(items), c.var.user.id).run();
  return c.json(await read(c));
});
