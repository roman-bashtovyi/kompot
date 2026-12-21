import { useState } from 'preact/hooks';
import type { ShoppingInput, ShoppingItem } from '../../shared/types';
import { api } from '../api';
import { plural, reportError, useCollection, useToast } from '../store';
import { haptic } from '../tg';
import { MainButton } from '../ui/buttons';
import { PenLine, ShoppingCart, Trash2 } from '../ui/icons';
import { ActionButton, Actions, AutoTextarea, Check, Empty, Group, Page, QuickAdd, Row, Swipe } from '../ui/kit';

export type ShoppingStore = ReturnType<typeof useCollection<ShoppingItem, ShoppingInput>>;

/** The shared shopping list. Tap an item to put it in the basket. */
export function ShoppingView({ store }: { store: ShoppingStore }) {
  const toast = useToast();
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const items = (store.items ?? []).filter((i) => !i.archived_at);
  const toBuy = items.filter((i) => !i.done_at).sort((a, b) => a.created_at - b.created_at);
  const inBasket = items.filter((i) => i.done_at).sort((a, b) => (b.done_at ?? 0) - (a.done_at ?? 0));

  async function clearBasket() {
    haptic.success();
    try {
      const { cleared } = await api.shopping.clearDone();
      await store.reload();
      toast({ text: `Прибрано ${cleared} ${plural(cleared, ['покупку', 'покупки', 'покупок'])}` });
    } catch (err) {
      reportError(err);
    }
  }

  const row = (i: ShoppingItem) => (
    <Swipe
      key={i.id}
      actions={[
        { label: 'Змінити', icon: <PenLine size={20} />, tone: 'archive', run: () => setEditing(i) },
        { label: 'Видалити', icon: <Trash2 size={20} />, tone: 'danger', run: () => store.remove(i.id) },
      ]}
    >
      <Row
        done={!!i.done_at}
        left={<Check checked={!!i.done_at} label="У кошику" onToggle={() => store.toggle(i.id)} />}
        title={i.title}
        onClick={() => store.toggle(i.id)}
      />
    </Swipe>
  );

  return (
    <>
      <div class="chips-spacer" />
      <QuickAdd
        placeholder="Що купити? Можна кілька через кому"
        onSubmit={(text) => api.shopping.add(text).then((added) => added.forEach(store.put), reportError)}
      />

      {store.items && !items.length && (
        <Empty icon={<ShoppingCart size={28} />} title="Список порожній" text="Додай, що треба купити. Друга людина побачить зміни одразу." />
      )}
      {toBuy.length > 0 && <Group title={`Купити · ${toBuy.length}`}>{toBuy.map(row)}</Group>}
      {inBasket.length > 0 && (
        <Group
          title={`У кошику · ${inBasket.length}`}
          action={
            <button class="group-action" onClick={clearBasket}>
              Очистити
            </button>
          }
        >
          {inBasket.map(row)}
        </Group>
      )}

      {editing && <ShoppingForm store={store} item={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function ShoppingForm({ store, item, onClose }: { store: ShoppingStore; item: ShoppingItem; onClose: () => void }) {
  const [title, setTitle] = useState(item.title);
  const [busy, setBusy] = useState(false);
  const dirty = title !== item.title;

  async function save() {
    setBusy(true);
    try {
      await store.save(item.id, { title });
      haptic.success();
      onClose();
    } catch (err) {
      reportError(err);
      setBusy(false);
    }
  }

  return (
    <Page title="Покупка" dirty={dirty} onClose={onClose} bottom={<MainButton text="Зберегти" disabled={!title.trim() || !dirty} progress={busy} onClick={save} />}>
      <div class="card editor">
        <AutoTextarea class="title-input" value={title} onInput={setTitle} placeholder="Що купити?" maxLength={200} autoFocus />
      </div>
      <Actions>
        <ActionButton icon={<Trash2 size={20} />} tone="danger" onClick={() => (store.remove(item.id), onClose())}>
          Видалити
        </ActionButton>
      </Actions>
    </Page>
  );
}
