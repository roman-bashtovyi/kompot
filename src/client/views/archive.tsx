import { useState } from 'preact/hooks';
import { confirm } from '../tg';
import { ArchiveRestore, Inbox, Trash2 } from '../ui/icons';
import { Chips, Empty, Group, Page, Row } from '../ui/kit';
import type { IdeaStore } from './ideas';
import type { TaskStore } from './tasks';
import type { WishStore } from './wishes';

type Kind = 'tasks' | 'wishes' | 'ideas';

const archivedOn = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'long' });

/** Everything moved to the archive, with "restore" and "delete". */
export function ArchivePage(props: { tasks: TaskStore; wishes: WishStore; ideas: IdeaStore; onClose: () => void }) {
  const [kind, setKind] = useState<Kind>('tasks');
  const archived = <T extends { archived_at: number | null }>(items: T[] | null) =>
    (items ?? []).filter((x) => x.archived_at).sort((a, b) => (b.archived_at ?? 0) - (a.archived_at ?? 0));

  const lists = {
    tasks: { store: props.tasks, items: archived(props.tasks.items) },
    wishes: { store: props.wishes, items: archived(props.wishes.items) },
    ideas: { store: props.ideas, items: archived(props.ideas.items) },
  };
  const { store, items } = lists[kind];

  async function removeForGood(id: number) {
    if (await confirm('Видалити з архіву? Це вже не повернути.')) void store.remove(id);
  }

  return (
    <Page title="Архів" dirty={false} onClose={props.onClose}>
      <Chips
        value={kind}
        onChange={setKind}
        options={[
          { value: 'tasks', label: 'Задачі', count: lists.tasks.items.length },
          { value: 'wishes', label: 'Бажання', count: lists.wishes.items.length },
          { value: 'ideas', label: 'Ідеї', count: lists.ideas.items.length },
        ]}
      />
      {items.length ? (
        <Group>
          {items.map((x) => (
            <Row
              key={x.id}
              done={!!x.done_at}
              title={x.title}
              subtitle={<span class="meta-text">В архіві з {archivedOn.format(x.archived_at!)}</span>}
              right={
                <span class="row-buttons">
                  <button class="icon-button" aria-label="Повернути" onClick={() => store.archive(x.id)}>
                    <ArchiveRestore size={20} />
                  </button>
                  <button class="icon-button danger" aria-label="Видалити" onClick={() => removeForGood(x.id)}>
                    <Trash2 size={20} />
                  </button>
                </span>
              }
            />
          ))}
        </Group>
      ) : (
        <Empty icon={<Inbox size={28} />} title="Архів порожній" text="Сюди потрапляє те, що ви відклали або завершили. Звідси все можна повернути." />
      )}
    </Page>
  );
}
