import { Hono } from 'hono';
import type { ShoppingItem } from '../../shared/types';
import { insertShopping, splitShopping } from '../db';
import type { AppEnv } from '../env';
import { body, idParam, requiredText } from '../input';
import { room } from '../room';
import { appUrlOf, lifecycleRoutes, oneOr404, toggleRoute } from './common';

export const shopping = new Hono<AppEnv>();

shopping.get('/', async (c) => c.json(await c.var.store.list<ShoppingItem>('shopping')));

/** Accepts several items at once: "молоко, хліб, сир". Returns all created items. */
shopping.post('/', async (c) => {
  const titles = splitShopping(requiredText((await body(c.req)).title, 'title', 2000));
  const items = await insertShopping(c.var.store, titles, c.var.user.id);
  // One digest a few minutes later instead of a message per item.
  c.executionCtx.waitUntil(
    room(c.env, c.var.space.id).queueShopping(c.var.space.id, c.var.user.id, items.map((i) => i.id), appUrlOf(c)),
  );
  return c.json(items, 201);
});

shopping.put('/:id', async (c) => {
  const title = requiredText((await body(c.req)).title, 'title', 200);
  return oneOr404(c, await c.var.store.update<ShoppingItem>('shopping', idParam(c.req.param('id')), 'title = ?', title));
});

/** "Clear the basket": everything ticked off goes to the trash. */
shopping.post('/clear-done', async (c) => {
  const cleared = await c.var.store.updateWhere('shopping', 'deleted_at = ?', [Date.now()], 'done_at IS NOT NULL');
  return c.json({ cleared });
});

toggleRoute<ShoppingItem>(shopping, 'shopping');
lifecycleRoutes<ShoppingItem>(shopping, 'shopping');
