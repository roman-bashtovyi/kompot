// Minimal Bot API client: only the calls this app needs.

export async function botApi<T = unknown>(token: string, method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description ?? res.status}`);
  return data.result;
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Sends a message with a button that opens the Mini App. */
export function sendWithAppButton(env: Env, chatId: number, html: string, appUrl: string, buttonText = 'Відкрити') {
  return botApi(env.BOT_TOKEN, 'sendMessage', {
    chat_id: chatId,
    text: html,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [[{ text: buttonText, web_app: { url: appUrl } }]] },
  });
}

let username: Promise<string> | null = null;

/** The bot's @username, for t.me links. Asked once per worker instance. */
export function botUsername(token: string): Promise<string> {
  username ??= botApi<{ username: string }>(token, 'getMe', {}).then(
    (me) => me.username,
    (err) => {
      username = null; // Try again next time.
      throw err;
    },
  );
  return username;
}

/** A link that opens the bot and passes `param` to /start. */
export async function startLink(token: string, param: string): Promise<string> {
  return `https://t.me/${await botUsername(token)}?start=${param}`;
}
