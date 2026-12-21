import { Hono } from 'hono';
import { nextDate, REPEAT_RULES, type RepeatRule } from '../../shared/dates';
import type { Task } from '../../shared/types';
import { announceTask, tellPartner } from '../announce';
import { insertTask } from '../db';
import type { AppEnv } from '../env';
import { body, idParam, oneOf, optionalDate, optionalText, optionalTime, personOrShared, requiredDate, requiredText } from '../input';
import { escapeHtml } from '../telegram';
import { appUrlOf, lifecycleRoutes, notFound, oneOr404 } from './common';

export const tasks = new Hono<AppEnv>();

const rules = Object.keys(REPEAT_RULES) as RepeatRule[];

function readInput(data: Record<string, unknown>, members: number[]) {
  // A repeating task needs a date to repeat from, and a timed reminder a day to ring on.
  if (data.repeat_rule != null) requiredDate(data.due_date, 'due_date');
  if (data.remind_time != null) requiredDate(data.due_date, 'due_date');
  return {
    title: requiredText(data.title, 'title', 200),
    notes: optionalText(data.notes, 'notes', 2000) ?? '',
    assignee_id: personOrShared(data.assignee_id, 'assignee_id', members),
    // Optional; the morning reminder only looks at tasks with a date.
    due_date: optionalDate(data.due_date, 'due_date'),
    repeat_rule: data.repeat_rule == null ? null : oneOf(data.repeat_rule, 'repeat_rule', rules),
    remind_time: optionalTime(data.remind_time, 'remind_time'),
  };
}

tasks.get('/', async (c) => c.json(await c.var.store.list<Task>('tasks')));

tasks.post('/', async (c) => {
  const me = c.var.user.id;
  const task = await insertTask(c.var.store, readInput(await body(c.req), c.var.space.members), me);
  c.executionCtx.waitUntil(announceTask(c.env, c.var.space, task, me, appUrlOf(c)));
  return c.json(task, 201);
});

tasks.put('/:id', async (c) => {
  const i = readInput(await body(c.req), c.var.space.members);
  const task = await c.var.store.update<Task>(
    'tasks',
    idParam(c.req.param('id')),
    // A changed date or time rings again.
    `title = ?, notes = ?, assignee_id = ?, due_date = ?, repeat_rule = ?, remind_time = ?,
     reminded_at = CASE WHEN due_date IS ? AND remind_time IS ? THEN reminded_at END`,
    i.title,
    i.notes,
    i.assignee_id,
    i.due_date,
    i.repeat_rule,
    i.remind_time,
    i.due_date,
    i.remind_time,
  );
  return oneOr404(c, task);
});

tasks.post('/:id/toggle', async (c) => {
  const me = c.var.user.id;
  const store = c.var.store;
  const task = await store.update<Task>(
    'tasks',
    idParam(c.req.param('id')),
    // Both CASEs read the old done_at, so they flip together.
    'done_at = CASE WHEN done_at IS NULL THEN ? END, done_by = CASE WHEN done_at IS NULL THEN ? END',
    Date.now(),
    me,
  );
  if (!task) return notFound(c);

  // A repeating task hands its rule over to the next one.
  if (task.done_at && task.repeat_rule && task.due_date) {
    await insertTask(store, { ...task, due_date: nextDate(task.due_date, task.repeat_rule) }, task.created_by);
    await store.update('tasks', task.id, 'repeat_rule = NULL');
    task.repeat_rule = null;
  }

  // Tell the author when the other person finishes a task they wrote.
  if (task.done_at && task.created_by !== me) {
    c.executionCtx.waitUntil(tellPartner(c.env, c.var.space, 'tasks', me, () => `✅ Виконано:\n<b>${escapeHtml(task.title)}</b>`, appUrlOf(c)));
  }
  return c.json(task);
});

lifecycleRoutes<Task>(tasks, 'tasks');
