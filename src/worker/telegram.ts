// Minimal Bot API client: only the calls this app needs.

/** Telegram's Bot API server. TELEGRAM_API_URL replaces it in tests with a local fake. */
const apiBase = (env: Env) => env.TELEGRAM_API_URL || 'https://api.telegram.org';

export async function botApi<T = unknown>(env: Env, method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${apiBase(env)}/bot${env.BOT_TOKEN}/${method}`, {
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

/** Downloads a file the Bot API gave us a file_path for. */
export const fetchFile = (env: Env, filePath: string) => fetch(`${apiBase(env)}/file/bot${env.BOT_TOKEN}/${filePath}`);

/** Sends a message with a button that opens the Mini App. */
export function sendWithAppButton(env: Env, chatId: number, html: string, appUrl: string, buttonText = 'Відкрити') {
  return botApi(env, 'sendMessage', {
    chat_id: chatId,
    text: html,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [[{ text: buttonText, web_app: { url: appUrl } }]] },
  });
}

let username: Promise<string> | null = null;

/** The bot's @username, for t.me links. Asked once per worker instance. */
export function botUsername(env: Env): Promise<string> {
  username ??= botApi<{ username: string }>(env, 'getMe', {}).then(
    (me) => me.username,
    (err) => {
      username = null; // Try again next time.
      throw err;
    },
  );
  return username;
}

/** A link that opens the bot and passes `param` to /start. */
export async function startLink(env: Env, param: string): Promise<string> {
  return `https://t.me/${await botUsername(env)}?start=${param}`;
}
