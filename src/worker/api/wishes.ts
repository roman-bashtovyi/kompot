import { Hono } from 'hono';
import type { Wish } from '../../shared/types';
import { announceWish } from '../announce';
import { insertWish } from '../db';
import type { AppEnv } from '../env';
import { withSignedImage } from '../files';
import { body, idParam, optionalImage, optionalText, optionalUrl, personOrShared, requiredText } from '../input';
import { linkPreview } from '../preview';
import { appUrlOf, lifecycleRoutes, oneOr404, toggleRoute, type Present } from './common';

export const wishes = new Hono<AppEnv>();

/** Our pictures go out as signed, expiring links. */
const present: Present<Wish> = (wish, c) => withSignedImage(c.env.BOT_TOKEN, wish);

function readInput(data: Record<string, unknown>, members: number[]) {
  return {
    owner_id: personOrShared(data.owner_id, 'owner_id', members),
    title: requiredText(data.title, 'title', 200),
    url: optionalUrl(data.url, 'url'),
    price: optionalText(data.price, 'price', 50),
    image_url: optionalImage(data.image_url, 'image_url'),
    notes: optionalText(data.notes, 'notes', 2000) ?? '',
  };
}

wishes.get('/', async (c) => {
  const rows = await c.var.store.list<Wish>('wishes');
  return c.json(await Promise.all(rows.map((w) => present(w, c))));
});

/** Title and picture for a pasted link. */
wishes.get('/preview', async (c) => {
  const url = optionalUrl(c.req.query('url'), 'url');
  return c.json(url ? await linkPreview(url) : { title: null, image_url: null });
});

wishes.post('/', async (c) => {
  const wish = await insertWish(c.var.store, readInput(await body(c.req), c.var.space.members), c.var.user.id);
  c.executionCtx.waitUntil(announceWish(c.env, c.var.space, wish, c.var.user.id, appUrlOf(c)));
  return c.json(await present(wish, c), 201);
});

wishes.put('/:id', async (c) => {
  const i = readInput(await body(c.req), c.var.space.members);
  const wish = await c.var.store.update<Wish>(
    'wishes',
    idParam(c.req.param('id')),
    'owner_id = ?, title = ?, url = ?, price = ?, image_url = ?, notes = ?',
    i.owner_id,
    i.title,
    i.url,
    i.price,
    i.image_url,
    i.notes,
  );
  return oneOr404(c, wish, present);
});


/** Mark as received / not yet. */
toggleRoute<Wish>(wishes, 'wishes', present);
lifecycleRoutes<Wish>(wishes, 'wishes', present);
