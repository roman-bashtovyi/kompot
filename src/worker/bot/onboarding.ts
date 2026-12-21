import { room } from '../room';
import {
  adminIds,
  createSpace,
  inviteCodeOf,
  issueSpaceCode,
  joinSpace,
  leaveSpace,
  partnerOf,
  redeemSpaceCode,
  type Space,
} from '../spaces';
import { escapeHtml, startLink } from '../telegram';
import type { CallbackQuery, Chat } from './chat';
import { HELP, INVITE_TEXT, notInSpace } from './messages';
import { parseStart } from './parse';

// Commands about the space itself: getting in, inviting, leaving.

export const SPACE_COMMANDS = ['/start', '/invite', '/newcode', '/leave'];

/** True when the text is one of the commands handled here. */
export const isSpaceCommand = (text: string) => SPACE_COMMANDS.some((c) => text === c || text.startsWith(`${c} `) || text.startsWith(`${c}@`));

export async function handleSpaceCommand(chat: Chat, text: string, space: Space | null): Promise<void> {
  const command = text.split(/[\s@]/)[0];
  if (command === '/newcode') return newCode(chat, space);
  if (command === '/invite') return space ? sendInvite(chat, space, 'Ось запрошення для твоєї людини:') : void (await chat.send(notInSpace(chat.from.id)));
  if (command === '/leave') return askLeave(chat, space);
  return start(chat, text, space);
}

async function start(chat: Chat, text: string, space: Space | null) {
  const { env, from } = chat;
  const db = env.DB;
  const link = parseStart(text);
  const alreadyIn = () => chat.send('Ти вже у своєму просторі.', [[chat.openButton('Відкрити Компот')]]);

  if (link?.kind === 'join') {
    if (space) return void (await alreadyIn());
    const joined = await joinSpace(db, from.id, link.code);
    if (!joined.ok) return void (await chat.send('Це запрошення вже не діє. Попроси нове: команда /invite у боті.'));
    const creator = partnerOf(joined.space, from.id);
    const creatorName = creator
      ? ((await db.prepare('SELECT first_name FROM users WHERE id = ?').bind(creator).first<{ first_name: string }>())?.first_name ?? null)
      : null;
    await room(env, joined.space.id).changed('space');
    await chat.send(`Готово, ти в просторі${creatorName ? ` разом з ${escapeHtml(creatorName)}` : ''}.\n\n${HELP}`, [[chat.openButton('Відкрити Компот')]]);
    if (creator) {
      await chat
        .sendTo(creator, `🏡 ${escapeHtml(from.first_name)} тепер у вашому просторі.`, [[chat.openButton()]])
        .catch((err) => console.warn('join notice failed', err));
    }
    return;
  }

  if (link?.kind === 'create') {
    if (space) return void (await alreadyIn());
    const created = await redeemSpaceCode(db, from.id, link.code);
    if (!created.ok) return void (await chat.send('Це посилання вже використане. Попроси нове у власника бота.'));
    return sendInvite(chat, created.space, `Привіт, ${escapeHtml(from.first_name)}! Твій простір готовий.`);
  }

  if (space) {
    await chat.send(`Привіт, ${escapeHtml(from.first_name)}! Тут ваші задачі, покупки, вішлисти та ідеї.\n\n${HELP}`, [[chat.openButton('Відкрити Компот')]]);
    if (space.members.length < 2) await sendInvite(chat, space, 'Твоя людина ще не приєдналася. Ось запрошення:');
    return;
  }
  if (!adminIds(env).includes(from.id)) return void (await chat.send(notInSpace(from.id)));
  const created = await createSpace(db, from.id);
  if (created) await sendInvite(chat, created, `Привіт, ${escapeHtml(from.first_name)}! Твій простір готовий.`);
}

async function newCode(chat: Chat, space: Space | null) {
  if (!adminIds(chat.env).includes(chat.from.id)) {
    return void (await chat.send(space ? 'Ця команда лише для власника бота.' : notInSpace(chat.from.id)));
  }
  const url = await startLink(chat.env.BOT_TOKEN, `c_${await issueSpaceCode(chat.env.DB, chat.from.id)}`);
  await chat.send(`Посилання на новий простір, спрацює один раз. Перешли його парі, яка хоче користуватися Компотом:\n${url}`);
}

/** The partner's invite link, with a button that opens Telegram's "share" screen. */
async function sendInvite(chat: Chat, space: Space, intro: string) {
  const code = await inviteCodeOf(chat.env.DB, space);
  if (!code) return void (await chat.send('Ви вже вдвох у просторі.', [[chat.openButton('Відкрити Компот')]]));
  const url = await startLink(chat.env.BOT_TOKEN, `j_${code}`);
  const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(INVITE_TEXT)}`;
  await chat.send(`${intro}\n\nПерешли це посилання своїй людині, щоб ви були тут удвох. Воно спрацює для однієї людини:\n${url}`, [
    [{ text: 'Надіслати запрошення', url: share }],
    [chat.openButton('Відкрити Компот')],
  ]);
}

// ---- Leaving ----------------------------------------------------------------

async function askLeave(chat: Chat, space: Space | null) {
  if (!space) return void (await chat.send(notInSpace(chat.from.id)));
  const last = space.members.length < 2;
  await chat.send(
    last
      ? 'Ти тут сам. Якщо вийдеш, простір і все в ньому буде видалено назавжди: задачі, покупки, вішлисти, ідеї та фото. Видалити?'
      : 'Вийти з простору? Усе лишиться твоїй людині, а для простору з\'явиться нове запрошення. Повернутися можна лише за ним.',
    [[{ text: last ? 'Так, видалити все' : 'Так, вийти', callback_data: 'leave:yes' }, { text: 'Скасувати', callback_data: 'leave:no' }]],
  );
}

/** A press on the /leave buttons. Returns false for any other button. */
export async function handleLeaveChoice(chat: Chat, query: CallbackQuery, space: Space | null): Promise<boolean> {
  if (query.data !== 'leave:yes' && query.data !== 'leave:no') return false;
  const messageId = query.message?.message_id;
  const reply = (html: string) => (messageId ? chat.edit(messageId, html) : chat.send(html));
  if (query.data === 'leave:no' || !space) return void (await reply('Гаразд, лишаєшся.')), true;

  const result = await leaveSpace(chat.env.DB, chat.from.id);
  if (!result.left) return void (await reply('Ти вже не в просторі.')), true;
  if (result.spaceDeleted) {
    await reply('Простір і все в ньому видалено.');
  } else {
    await room(chat.env, space.id).changed('space');
    await reply('Ти вийшов з простору.');
    if (result.partner) {
      await chat
        .sendTo(result.partner, `${escapeHtml(chat.from.first_name)} виходить з вашого простору. Усе лишилося в тебе, а нове запрошення дасть /invite.`)
        .catch((err) => console.warn('leave notice failed', err));
    }
  }
  return true;
}
