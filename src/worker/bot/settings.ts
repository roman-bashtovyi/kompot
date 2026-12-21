import { formatTime, parseTime } from '../../shared/settings';
import { setReminder, settingsOf } from '../settings';
import type { Chat } from './chat';

// /reminder: the morning digest time, without opening the app.

export const isReminderCommand = (text: string) => text === '/reminder' || text.startsWith('/reminder ') || text.startsWith('/reminder@');

export async function handleReminderCommand(chat: Chat, text: string): Promise<void> {
  const arg = text.split(/\s+/)[1]?.toLowerCase();
  if (!arg) {
    const { remind_at } = await settingsOf(chat.env, chat.from.id);
    return void (await chat.send(
      `${remind_at ? `Ранкове нагадування о <b>${remind_at}</b>.` : 'Ранкове нагадування вимкнене.'}\n\nЗмінити: <code>/reminder 7:30</code>, вимкнути: <code>/reminder off</code>. Те саме є в налаштуваннях застосунку.`,
    ));
  }
  if (['off', 'вимкнути', 'ні'].includes(arg)) {
    await setReminder(chat.env.DB, chat.from.id, null);
    return void (await chat.send('Ранкове нагадування вимкнене.'));
  }
  const minutes = parseTime(arg);
  if (minutes === null) return void (await chat.send('Напиши час так: <code>/reminder 7:30</code>'));
  await setReminder(chat.env.DB, chat.from.id, minutes);
  await chat.send(`Готово, нагадуватиму о <b>${formatTime(minutes)}</b>.`);
}
