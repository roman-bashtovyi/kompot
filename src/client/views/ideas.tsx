import { useState } from 'preact/hooks';
import { IDEA_CATEGORIES, type Idea, type IdeaCategory, type IdeaInput } from '../../shared/types';
import { reportError, usePeople, useCollection } from '../store';
import { haptic } from '../tg';
import { MainButton } from '../ui/buttons';
import { Archive, Check as CheckIcon, Lightbulb, MapPin, Palette, RotateCcw, Trash2, UtensilsCrossed } from '../ui/icons';
import {
  ActionButton,
  Actions,
  AutoTextarea,
  Avatar,
  Check,
  Chips,
  CreatedBy,
  Empty,
  Fab,
  Folded,
  Group,
  Page,
  Pill,
  QuickAdd,
  Row,
  SectionLabel,
  Swipe,
} from '../ui/kit';

export type IdeaStore = ReturnType<typeof useCollection<Idea, IdeaInput>>;
type Filter = IdeaCategory | 'all';

const CATEGORY_KEYS = Object.keys(IDEA_CATEGORIES) as IdeaCategory[];
// Each category: an icon and a quiet hue for it.
const CATEGORY_LOOK: Record<IdeaCategory, { icon: typeof MapPin; hue: number }> = {
  trip: { icon: MapPin, hue: 205 },
  do: { icon: Palette, hue: 340 },
  food: { icon: UtensilsCrossed, hue: 25 },
  other: { icon: Lightbulb, hue: 45 },
};

function CategoryTile({ category, size = 40 }: { category: IdeaCategory; size?: number }) {
  const { icon: Icon, hue } = CATEGORY_LOOK[category];
  return (
    <span class="tile" style={`--hue:${hue};width:${size}px;height:${size}px`}>
      <Icon size={Math.round(size * 0.5)} strokeWidth={1.9} />
    </span>
  );
}

export function IdeasView({ store }: { store: IdeaStore }) {
  const people = usePeople();
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Idea | 'new' | null>(null);

  const active = (store.items ?? []).filter((i) => !i.archived_at);
  const count = (f: Filter) => active.filter((i) => !i.done_at && (f === 'all' || i.category === f)).length;
  const visible = active.filter((i) => filter === 'all' || i.category === filter);
  const todo = visible.filter((i) => !i.done_at);
  const done = visible.filter((i) => i.done_at).sort((a, b) => (b.done_at ?? 0) - (a.done_at ?? 0));
  const newCategory = filter === 'all' ? 'other' : filter;

  const row = (i: Idea) => (
    <Swipe
      key={i.id}
      actions={[
        { label: 'В архів', icon: <Archive size={20} />, tone: 'archive', run: () => store.archive(i.id) },
        { label: 'Видалити', icon: <Trash2 size={20} />, tone: 'danger', run: () => store.remove(i.id) },
      ]}
    >
      <Row
        done={!!i.done_at}
        left={<CategoryTile category={i.category} />}
        title={i.title}
        subtitle={
          (i.notes || i.created_by !== people.me.id) && (
            <>
              {i.created_by !== people.me.id && (
                <Pill tone="muted" icon={<Avatar user={people.user(i.created_by)} size={14} />}>
                  {people.name(i.created_by)}
                </Pill>
              )}
              {i.notes && <span class="meta-text">{i.notes}</span>}
            </>
          )
        }
        right={<Check checked={!!i.done_at} label="Зробили" onToggle={() => store.toggle(i.id)} />}
        onClick={() => setEditing(i)}
      />
    </Swipe>
  );

  return (
    <>
      <Chips
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'Усі', count: count('all') },
          ...CATEGORY_KEYS.map((key) => ({
            value: key,
            label: IDEA_CATEGORIES[key].label,
            count: count(key),
          })),
        ]}
      />

      <QuickAdd
        placeholder={filter === 'all' ? 'Ідея: куди піти, що спробувати…' : `${IDEA_CATEGORIES[filter].label}: …`}
        onSubmit={(title) => store.save(null, { title, notes: '', category: newCategory }).catch(reportError)}
      />

      {store.items && !visible.length && <Empty icon={<Lightbulb size={28} />} title="Поки без ідей" text="Рибалка, кіно, нове місто, той ресторан. Записуйте сюди все, що хочеться разом." />}
      {todo.length > 0 && <Group>{todo.map(row)}</Group>}

      <Folded
        title="Зробили"
        count={done.length}
        action={
          <button class="group-action" onClick={store.archiveDone}>
            Усе в архів
          </button>
        }
      >
        {done.map(row)}
      </Folded>

      {editing ? (
        <IdeaForm store={store} idea={editing === 'new' ? null : editing} defaultCategory={newCategory} onClose={() => setEditing(null)} />
      ) : (
        <Fab label="Нова ідея" onClick={() => setEditing('new')} />
      )}
    </>
  );
}

function IdeaForm(props: { store: IdeaStore; idea: Idea | null; defaultCategory: IdeaCategory; onClose: () => void }) {
  const i = props.idea;
  const initial = { title: i?.title ?? '', notes: i?.notes ?? '', category: i?.category ?? props.defaultCategory };
  const [title, setTitle] = useState(initial.title);
  const [notes, setNotes] = useState(initial.notes);
  const [category, setCategory] = useState<IdeaCategory>(initial.category);
  const [busy, setBusy] = useState(false);
  const dirty = title !== initial.title || notes !== initial.notes || category !== initial.category;

  async function save() {
    setBusy(true);
    try {
      await props.store.save(i?.id ?? null, { title, notes, category });
      haptic.success();
      props.onClose();
    } catch (err) {
      reportError(err);
      setBusy(false);
    }
  }

  return (
    <Page
      title={i ? 'Ідея' : 'Нова ідея'}
      dirty={dirty}
      onClose={props.onClose}
      bottom={<MainButton text={i ? 'Зберегти' : 'Додати'} disabled={!title.trim() || (!!i && !dirty)} progress={busy} onClick={save} />}
    >
      <div class="card editor">
        <AutoTextarea class="title-input" value={title} onInput={setTitle} placeholder="Наприклад, сходити в кіно" maxLength={200} autoFocus={!i} />
        <AutoTextarea class="notes-input" value={notes} onInput={setNotes} placeholder="Коли, де, що взяти з собою" maxLength={2000} />
      </div>

      <SectionLabel>Що це</SectionLabel>
      <div class="category-grid">
        {CATEGORY_KEYS.map((key) => (
          <button
            key={key}
            class={key === category ? 'category active' : 'category'}
            onClick={() => {
              haptic.tap();
              setCategory(key);
            }}
          >
            <CategoryTile category={key} size={36} />
            <span>{IDEA_CATEGORIES[key].label}</span>
          </button>
        ))}
      </div>

      {i && (
        <>
          <Actions>
            <ActionButton icon={i.done_at ? <RotateCcw size={20} /> : <CheckIcon size={20} />} onClick={() => props.store.toggle(i.id).then(props.onClose)}>
              {i.done_at ? 'Ще не зробили' : 'Зробили'}
            </ActionButton>
            <ActionButton icon={<Archive size={20} />} onClick={() => (props.store.archive(i.id), props.onClose())}>
              {i.archived_at ? 'Повернути з архіву' : 'В архів'}
            </ActionButton>
            <ActionButton icon={<Trash2 size={20} />} tone="danger" onClick={() => (props.store.remove(i.id), props.onClose())}>
              Видалити
            </ActionButton>
          </Actions>
          <CreatedBy id={i.created_by} at={i.created_at} />
        </>
      )}
    </Page>
  );
}
