import { botApi } from '../telegram';
import type { Entity, PhotoSize } from './parse';

// Telegram update shapes (only the fields we use) and a small helper for
// replying in one private chat.

export interface From {
  id: number;
  first_name: string;
}

export interface Message {
  message_id: number;
  chat: { id: number; type: string };
  from?: From;
  text?: string;
  caption?: string;
  entities?: Entity[];
  caption_entities?: Entity[];
  photo?: PhotoSize[];
}

export interface CallbackQuery {
  id: string;
  from: From;
  data?: string;
  message?: Message;
}

export interface Update {
  message?: Message;
  callback_query?: CallbackQuery;
}

type Button = { text: string; callback_data?: string; url?: string; web_app?: { url: string } };

export interface Chat {
  env: Env;
  /** The Mini App's address, for "Відкрити" buttons. */
  appUrl: string;
  chatId: number;
  from: From;
  /** Sends HTML; `buttons` are rows of inline buttons. */
  send(html: string, buttons?: Button[][], extra?: Record<string, unknown>): Promise<{ message_id: number }>;
  /** Replaces the text (and buttons) of one of the bot's messages. */
  edit(messageId: number, html: string, buttons?: Button[][]): Promise<unknown>;
  /** Sends HTML to someone else (the partner). */
  sendTo(userId: number, html: string, buttons?: Button[][]): Promise<unknown>;
  /** A button that opens the Mini App. */
  openButton(text?: string): Button;
}

export function chatFor(env: Env, appUrl: string, chatId: number, from: From): Chat {
  const markup = (buttons?: Button[][]) => (buttons?.length ? { reply_markup: { inline_keyboard: buttons } } : {});
  const sendTo = (to: number, html: string, buttons?: Button[][], extra: Record<string, unknown> = {}) =>
    botApi<{ message_id: number }>(env.BOT_TOKEN, 'sendMessage', {
      chat_id: to,
      text: html,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      ...markup(buttons),
      ...extra,
    });
  return {
    env,
    appUrl,
    chatId,
    from,
    send: (html, buttons, extra) => sendTo(chatId, html, buttons, extra),
    sendTo: (to, html, buttons) => sendTo(to, html, buttons),
    edit: (messageId, html, buttons) =>
      botApi(env.BOT_TOKEN, 'editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        text: html,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        ...markup(buttons),
      }),
    openButton: (text = 'Відкрити') => ({ text, web_app: { url: appUrl } }),
  };
}
