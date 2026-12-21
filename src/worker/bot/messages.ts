import type { Target } from './parse';

// Texts the bot sends. Kept apart from the logic so they're easy to review.

export const TARGET_NAMES: Record<Target, string> = {
  task: 'задачі',
  idea: 'ідеї',
  wish: 'вішлист',
  shopping: 'покупки',
};

export const HELP = `Перешли мені будь-яке повідомлення або напиши своє, і я додам його в Компот.

Щоб одразу потрапило куди треба, почни з ключового слова:
• <b>задача</b> Купити батарейки
• <b>ідея</b> Сходити на каток
• <b>бажання</b> посилання на річ або скрін з таким підписом
• <b>купити</b> молоко, хліб, сир

Пересилаєш чуже повідомлення? Додай до нього коментар з одним словом, наприклад <b>ідея</b>, і воно піде туди. Без ключового слова я спитаю кнопками, куди додати.

Задача з бота ставиться тобі на сьогодні, решту можна змінити в застосунку.

Інші команди: /reminder час ранкового нагадування, /invite запрошення для твоєї людини, /leave вийти з простору.`;

export const UNKNOWN_COMMAND = 'Не знаю такої команди. Усе, що я вмію, є в /help.';

/** Commands never go into lists; a leftover from before the bot knew that is refused too. */
export const NOT_A_COMMAND_PLACE = 'Команди не додаються в списки.';

export const NEEDS_TEXT = 'Для цього потрібен текст. Фото можна додати лише у вішлист.';

export const INVITE_TEXT = 'Приєднуйся до нашого Компоту: задачі, покупки, вішлисти та ідеї на двох.';

export const TOO_FAST = 'Забагато повідомлень за хвилину. Спробуй трохи пізніше.';

export function notInSpace(userId: number): string {
  return `Компот — приватний простір для пари. Щоб почати, відкрий запрошення від своєї людини або попроси код у власника бота.\n\nТвій Telegram ID: <code>${userId}</code>`;
}
