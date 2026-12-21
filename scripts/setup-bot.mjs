// Points the bot at the deployed app: webhook, menu button and /start command.
//
//   npm run bot:setup -- https://kompot.<your-subdomain>.workers.dev
//
// Asks for the bot token and webhook secret (input is hidden), so they never
// end up in your shell history. You can also pass BOT_TOKEN / WEBHOOK_SECRET
// as environment variables.

import { createInterface } from 'node:readline';

const appUrl = process.argv[2]?.replace(/\/+$/, '');
if (!appUrl?.startsWith('https://')) {
  console.error('Usage: npm run bot:setup -- https://your-app.workers.dev');
  process.exit(1);
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (text) => text.includes(question) && process.stdout.write(text);
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

const token = process.env.BOT_TOKEN || (await askHidden('Bot token: '));
const secret = process.env.WEBHOOK_SECRET || (await askHidden('Webhook secret (same as in Cloudflare): '));

async function call(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  console.log(`${data.ok ? '✓' : '✗'} ${method}${data.ok ? '' : `: ${data.description}`}`);
  if (!data.ok) process.exit(1);
}

await call('setWebhook', {
  url: `${appUrl}/bot/webhook`,
  secret_token: secret,
  allowed_updates: ['message', 'callback_query'],
  // One at a time, so a comment and the forward it belongs to arrive in order.
  max_connections: 1,
  drop_pending_updates: true,
});
await call('setChatMenuButton', {
  menu_button: { type: 'web_app', text: 'Відкрити', web_app: { url: `${appUrl}/` } },
});
await call('setMyCommands', {
  commands: [
    { command: 'start', description: 'Відкрити Компот' },
    { command: 'help', description: 'Як додавати через бота' },
    { command: 'invite', description: 'Запрошення для твоєї людини' },
    { command: 'reminder', description: 'Час ранкового нагадування' },
    { command: 'leave', description: 'Вийти з простору' },
  ],
});
console.log('\nDone. Send /start to the bot.');
