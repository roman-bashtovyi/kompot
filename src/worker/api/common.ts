import type { Context, Hono } from 'hono';
import type { Collection } from '../data/store';
import type { AppEnv } from '../env';
import { idParam } from '../input';

export function notFound(c: Context<AppEnv>) {
  return c.json({ error: 'Not found' }, 404);
}

/** The Mini App's address, for "Відкрити" buttons in bot messages. */
export const appUrlOf = (c: Context<AppEnv>) => new URL('/', c.req.url).toString();

/** Turns a stored row into what the app gets (e.g. parses JSON, signs picture links). */
export type Present<Row, Out = Row> = (row: Row, c: Context<AppEnv>) => Out | Promise<Out>;

/** Sends a row, or 404 when the update found nothing in this space. */
export async function oneOr404<T>(c: Context<AppEnv>, row: T | null, present?: Present<T, unknown>) {
  return row ? c.json(present ? await present(row, c) : row) : notFound(c);
}

/** Archive, trash and restore: the same for every collection. */
export function lifecycleRoutes<T>(router: Hono<AppEnv>, table: Collection, present?: Present<T, unknown>) {
  // Move everything finished into the archive in one go.
  router.post('/archive-done', async (c) => {
    const archived = await c.var.store.updateWhere(table, 'archived_at = ?', [Date.now()], 'done_at IS NOT NULL AND archived_at IS NULL');
    return c.json({ archived });
  });

  router.post('/:id/archive', async (c) =>
    oneOr404(
      c,
      await c.var.store.update<T>(table, idParam(c.req.param('id')), 'archived_at = CASE WHEN archived_at IS NULL THEN ? END', Date.now()),
      present,
    ),
  );

  router.post('/:id/restore', async (c) => oneOr404(c, await c.var.store.restore<T>(table, idParam(c.req.param('id'))), present));

  router.delete('/:id', async (c) => {
    await c.var.store.softDelete(table, idParam(c.req.param('id')));
    return c.body(null, 204);
  });
}

/** Mark done / not done. */
export function toggleRoute<T>(router: Hono<AppEnv>, table: Collection, present?: Present<T, unknown>) {
  router.post('/:id/toggle', async (c) =>
    oneOr404(
      c,
      await c.var.store.update<T>(table, idParam(c.req.param('id')), 'done_at = CASE WHEN done_at IS NULL THEN ? END', Date.now()),
      present,
    ),
  );
}
