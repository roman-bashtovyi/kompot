import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { MAX_WISH_IMAGES, MAX_WISH_LINKS, type Wish, type WishInput } from '../../shared/types';
import { announceWish } from '../announce';
import type { SpaceStore } from '../data/store';
import { insertWish, wishFromRow, type WishRow } from '../db';
import type { AppEnv } from '../env';
import { fileKeyOf, signImages } from '../files';
import { body, idParam, imageList, linkList, optionalText, optionalUrl, personOrShared, requiredText } from '../input';
import { linkPreview } from '../preview';
import { appUrlOf, lifecycleRoutes, oneOr404, toggleRoute, type Present } from './common';

export const wishes = new Hono<AppEnv>();

/** Our pictures go out as signed, expiring links. */
const signed: Present<Wish> = async (wish, c) => ({ ...wish, images: await signImages(c.env.BOT_TOKEN, wish.images) });
const present: Present<WishRow, Wish> = (row, c) => signed(wishFromRow(row), c);

async function readInput(data: Record<string, unknown>, members: number[], store: SpaceStore): Promise<WishInput> {
  const images = imageList(data.images, 'images', MAX_WISH_IMAGES);
  // Uploaded pictures may only come from this space: a wish can't be used to
  // get a signed link to another couple's photo.
  const keys = images.map(fileKeyOf).filter((key): key is string => key !== null);
  const own = await store.ownFileKeys(keys);
  if (keys.some((key) => !own.has(key))) throw new HTTPException(400, { message: 'images: unknown picture' });
  return {
    owner_id: personOrShared(data.owner_id, 'owner_id', members),
    title: requiredText(data.title, 'title', 200),
    links: linkList(data.links, 'links', MAX_WISH_LINKS),
    price: optionalText(data.price, 'price', 50),
    images,
    notes: optionalText(data.notes, 'notes', 2000) ?? '',
  };
}

wishes.get('/', async (c) => {
  const rows = await c.var.store.list<WishRow>('wishes');
  return c.json(await Promise.all(rows.map((w) => present(w, c))));
});

/** Title and picture for a pasted link. */
wishes.get('/preview', async (c) => {
  const url = optionalUrl(c.req.query('url'), 'url');
  return c.json(url ? await linkPreview(url) : { title: null, image_url: null });
});

wishes.post('/', async (c) => {
  const wish = await insertWish(c.var.store, await readInput(await body(c.req), c.var.space.members, c.var.store), c.var.user.id);
  c.executionCtx.waitUntil(announceWish(c.env, c.var.space, wish, c.var.user.id, appUrlOf(c)));
  return c.json(await signed(wish, c), 201);
});

wishes.put('/:id', async (c) => {
  const i = await readInput(await body(c.req), c.var.space.members, c.var.store);
  const wish = await c.var.store.update<WishRow>(
    'wishes',
    idParam(c.req.param('id')),
    'owner_id = ?, title = ?, links = ?, price = ?, images = ?, notes = ?',
    i.owner_id,
    i.title,
    JSON.stringify(i.links),
    i.price,
    JSON.stringify(i.images),
    i.notes,
  );
  return oneOr404(c, wish, present);
});

/** Mark as received / not yet. */
toggleRoute<WishRow>(wishes, 'wishes', present);
lifecycleRoutes<WishRow>(wishes, 'wishes', present);
