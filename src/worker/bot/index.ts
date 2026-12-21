import { SpaceStore } from '../data/store';
import { overLimit } from '../ratelimit';
import { spaceOf, type Space } from '../spaces';
import { botApi } from '../telegram';
import type { AddContext } from './add';
import { chatFor, type CallbackQuery, type Chat, type Update } from './chat';
import { handleInbox, handleInboxChoice } from './inbox';
import { HELP, notInSpace, TOO_FAST, UNKNOWN_COMMAND } from './messages';
import { handleLeaveChoice, handleSpaceCommand, SPACE_COMMANDS } from './onboarding';
import { messageText, parseCommand, pickPhoto, type Command } from './parse';
import { handleReminderCommand } from './settings';

// The bot is a doorway into the app, and an inbox: forward or write anything
// to it, and it lands in tasks, ideas, wishes or the shopping list.
// This file only routes; each kind of message has its own module.

export type { Update } from './chat';

export async function handleUpdate(env: Env, update: Update, appUrl: string): Promise<void> {
  if (update.callback_query) return handleButton(env, update.callback_query, appUrl);

  const msg = update.message;
  if (!msg?.from || msg.chat.type !== 'private') return;
  const chat = chatFor(env, appUrl, msg.chat.id, msg.from);
  if (await overLimit(env.BOT_LIMITER, msg.from.id)) return void (await chat.send(TOO_FAST));

  const text = messageText(msg);
  const photo = pickPhoto(msg.photo);
  const space = await spaceOf(env.DB, msg.from.id);

  // Anything starting with "/" is a command: it never goes into the inbox or a list.
  const command = parseCommand(text);
  if (command) return handleCommand(chat, command, space);
  if (!space) return void (await chat.send(notInSpace(msg.from.id)));
  if (!text && !photo) return void (await chat.send('Поки що я розумію текст, посилання і фото.'));

  await handleInbox(chat, addContext(env, space, msg.from.id, appUrl), msg, text, photo);
}

async function handleCommand(chat: Chat, command: Command, space: Space | null) {
  if (SPACE_COMMANDS.includes(command.name)) return handleSpaceCommand(chat, command, space);
  if (!space) return void (await chat.send(notInSpace(chat.from.id)));
  if (command.name === 'help') return void (await chat.send(HELP));
  if (command.name === 'reminder') return handleReminderCommand(chat, command.args);
  await chat.send(UNKNOWN_COMMAND);
}

async function handleButton(env: Env, query: CallbackQuery, appUrl: string) {
  // Telegram shows a spinner on the button until it's answered. Only cosmetic, so a failure is ignored.
  const answer = () => botApi(env.BOT_TOKEN, 'answerCallbackQuery', { callback_query_id: query.id }).catch(() => {});
  const chatId = query.message?.chat.id;
  if (!chatId || (await overLimit(env.BOT_LIMITER, query.from.id))) return void (await answer());

  const chat = chatFor(env, appUrl, chatId, query.from);
  const space = await spaceOf(env.DB, query.from.id);
  await answer();
  if (await handleLeaveChoice(chat, query, space)) return;
  if (space) await handleInboxChoice(chat, addContext(env, space, query.from.id, appUrl), query);
}

const addContext = (env: Env, space: NonNullable<Awaited<ReturnType<typeof spaceOf>>>, userId: number, appUrl: string): AddContext => ({
  env,
  space,
  store: new SpaceStore(env.DB, space.id),
  userId,
  appUrl,
});
