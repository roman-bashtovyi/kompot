import { Hono } from 'hono';
import { IDEA_CATEGORIES, type Idea, type IdeaCategory } from '../../shared/types';
import { announceIdea } from '../announce';
import { insertIdea } from '../db';
import type { AppEnv } from '../env';
import { body, idParam, oneOf, optionalText, requiredText } from '../input';
import { appUrlOf, lifecycleRoutes, oneOr404, toggleRoute } from './common';

export const ideas = new Hono<AppEnv>();

const categories = Object.keys(IDEA_CATEGORIES) as IdeaCategory[];

function readInput(data: Record<string, unknown>) {
  return {
    title: requiredText(data.title, 'title', 200),
    notes: optionalText(data.notes, 'notes', 2000) ?? '',
    category: oneOf(data.category, 'category', categories),
  };
}

ideas.get('/', async (c) => c.json(await c.var.store.list<Idea>('ideas')));

ideas.post('/', async (c) => {
  const idea = await insertIdea(c.var.store, readInput(await body(c.req)), c.var.user.id);
  c.executionCtx.waitUntil(announceIdea(c.env, c.var.space, idea, c.var.user.id, appUrlOf(c)));
  return c.json(idea, 201);
});

ideas.put('/:id', async (c) => {
  const i = readInput(await body(c.req));
  return oneOr404(c, await c.var.store.update<Idea>('ideas', idParam(c.req.param('id')), 'title = ?, notes = ?, category = ?', i.title, i.notes, i.category));
});

toggleRoute<Idea>(ideas, 'ideas');
lifecycleRoutes<Idea>(ideas, 'ideas');
