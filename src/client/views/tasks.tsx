import { useRef, useState } from 'preact/hooks';
import { REPEAT_RULES, type RepeatRule } from '../../shared/dates';
import type { Task, TaskInput, UserId } from '../../shared/types';
import { dueBucket, dueText, isoDate, weekendDate, type DueBucket } from '../format';
import { reportError, usePeople, useCollection } from '../store';
import { haptic } from '../tg';
import { MainButton } from '../ui/buttons';
import { Archive, Bell, CalendarDays, Check as CheckIcon, ListTodo, PenLine, Repeat, RotateCcw, Trash2 } from '../ui/icons';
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
  PersonPicker,
  Pill,
  QuickAdd,
  Row,
  SectionLabel,
  Swipe,
} from '../ui/kit';

type Filter = 'all' | 'mine' | 'partner' | 'shared';
export type TaskStore = ReturnType<typeof useCollection<Task, TaskInput>>;

const BUCKETS: { key: DueBucket; title: string }[] = [
  { key: 'overdue', title: 'Прострочено' },
  { key: 'today', title: 'Сьогодні' },
  { key: 'tomorrow', title: 'Завтра' },
  { key: 'later', title: 'Далі' },
  { key: 'none', title: 'Без терміну' },
];

function byDueThenNewest(a: Task, b: Task) {
  if (a.due_date !== b.due_date) return (a.due_date ?? '9999') < (b.due_date ?? '9999') ? -1 : 1;
  return b.created_at - a.created_at;
}

export function TasksView({ store }: { store: TaskStore }) {
  const people = usePeople();
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const partnerId = people.partner?.id ?? -1;

  const assigneeOf: Record<Filter, UserId | null | undefined> = { all: undefined, mine: people.me.id, partner: partnerId, shared: null };
  const active = (store.items ?? []).filter((t) => !t.archived_at);
  const openCount = (f: Filter) => active.filter((t) => !t.done_at && (assigneeOf[f] === undefined || t.assignee_id === assigneeOf[f])).length;
  const visible = active.filter((t) => assigneeOf[filter] === undefined || t.assignee_id === assigneeOf[filter]);
  const open = visible.filter((t) => !t.done_at).sort(byDueThenNewest);
  const done = visible.filter((t) => t.done_at).sort((a, b) => (b.done_at ?? 0) - (a.done_at ?? 0));
  const newAssignee = filter === 'shared' ? null : filter === 'partner' ? partnerId : people.me.id;

  const row = (t: Task, bucket?: DueBucket) => (
    <Swipe
      key={t.id}
      actions={[
        { label: 'В архів', icon: <Archive size={20} />, tone: 'archive', run: () => store.archive(t.id) },
        { label: 'Видалити', icon: <Trash2 size={20} />, tone: 'danger', run: () => store.remove(t.id) },
      ]}
    >
      <Row
        done={!!t.done_at}
        left={<Check checked={!!t.done_at} label="Виконано" onToggle={() => store.toggle(t.id)} />}
        title={t.title}
        subtitle={<TaskMeta task={t} showWho={filter === 'all'} showDue={bucket === 'later' || bucket === 'overdue'} />}
        onClick={() => setEditing(t)}
      />
    </Swipe>
  );

  return (
    <>
      <Chips
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'Усі', count: openCount('all') },
          { value: 'mine', label: 'Мої', count: openCount('mine') },
          ...(people.partner ? [{ value: 'partner' as const, label: people.partner.first_name, count: openCount('partner') }] : []),
          { value: 'shared', label: 'Спільні', count: openCount('shared') },
        ]}
      />

      <QuickAdd
        placeholder={
          filter === 'partner'
            ? `Що зробить ${people.partner?.first_name ?? 'партнер'}?`
            : filter === 'mine'
              ? 'Що мені зробити?'
              : filter === 'shared'
                ? 'Що зробимо разом?'
                : 'Швидко додати задачу…'
        }
        onSubmit={(title) => store.save(null, { title, notes: '', assignee_id: newAssignee, due_date: isoDate(), repeat_rule: null, remind_time: null }).catch(reportError)}
      />

      {store.items && !open.length && !done.length && (
        <Empty icon={<ListTodo size={28} />} title="Тут чисто" text="Додай першу задачу собі, другій половинці або вам обом." />
      )}
      {store.items && !open.length && done.length > 0 && <Empty icon={<CheckIcon size={28} />} title="Усе зроблено" text="Можна видихнути." />}

      {BUCKETS.map(({ key, title }) => {
        const tasks = open.filter((t) => dueBucket(t.due_date) === key);
        return tasks.length ? (
          <Group key={key} title={title} tone={key === 'overdue' ? 'danger' : undefined}>
            {tasks.map((t) => row(t, key))}
          </Group>
        ) : null;
      })}

      <Folded
        title="Виконано"
        count={done.length}
        action={
          <button class="group-action" onClick={store.archiveDone}>
            Усе в архів
          </button>
        }
      >
        {done.map((t) => row(t))}
      </Folded>

      {editing ? (
        <TaskForm store={store} task={editing === 'new' ? null : editing} defaultAssignee={newAssignee} onClose={() => setEditing(null)} />
      ) : (
        <Fab label="Нова задача" onClick={() => setEditing('new')} />
      )}
    </>
  );
}

function TaskMeta({ task: t, showWho, showDue }: { task: Task; showWho: boolean; showDue: boolean }) {
  const people = usePeople();
  const overdue = !t.done_at && dueBucket(t.due_date) === 'overdue';
  return (
    <>
      {showDue && t.due_date && !t.done_at && (
        <Pill tone={overdue ? 'danger' : 'muted'} icon={<CalendarDays size={12} />}>
          {dueText(t.due_date)}
        </Pill>
      )}
      {showWho &&
        (t.assignee_id === null ? (
          <Pill tone="accent">Спільна</Pill>
        ) : (
          <Pill tone="muted" icon={<Avatar user={people.user(t.assignee_id)} size={14} />}>
            {t.assignee_id === people.me.id ? 'Мені' : people.name(t.assignee_id)}
          </Pill>
        ))}
      {t.created_by !== people.me.id && (
        <Pill icon={<PenLine size={12} />}>{people.name(t.created_by)}</Pill>
      )}
      {t.remind_time && !t.done_at && <Pill icon={<Bell size={12} />}>{t.remind_time}</Pill>}
      {t.repeat_rule && <Pill icon={<Repeat size={12} />}>{REPEAT_RULES[t.repeat_rule]}</Pill>}
      {t.notes && <span class="meta-text">{t.notes}</span>}
    </>
  );
}

function TaskForm(props: { store: TaskStore; task: Task | null; defaultAssignee: UserId | null; onClose: () => void }) {
  const t = props.task;
  const initial = {
    title: t?.title ?? '',
    notes: t?.notes ?? '',
    assignee: t ? t.assignee_id : props.defaultAssignee,
    // New tasks start with today; the morning reminder only looks at tasks with a date.
    due: t ? (t.due_date ?? '') : isoDate(),
    repeat: t?.repeat_rule ?? null,
    remind: t?.remind_time ?? '',
  };
  const [title, setTitle] = useState(initial.title);
  const [notes, setNotes] = useState(initial.notes);
  const [assignee, setAssignee] = useState<UserId | null>(initial.assignee);
  const [due, setDue] = useState(initial.due);
  const [repeat, setRepeat] = useState<RepeatRule | null>(initial.repeat);
  const [remind, setRemind] = useState(initial.remind);
  const [busy, setBusy] = useState(false);
  const dateInput = useRef<HTMLInputElement>(null);
  const timeInput = useRef<HTMLInputElement>(null);

  const dirty =
    title !== initial.title ||
    notes !== initial.notes ||
    assignee !== initial.assignee ||
    due !== initial.due ||
    repeat !== initial.repeat ||
    remind !== initial.remind;

  async function save() {
    setBusy(true);
    try {
      await props.store.save(t?.id ?? null, {
        title,
        notes,
        assignee_id: assignee,
        due_date: due || null,
        repeat_rule: repeat,
        // A reminder rings on the due date, so it needs one.
        remind_time: due && remind ? remind : null,
      });
      haptic.success();
      props.onClose();
    } catch (err) {
      reportError(err);
      setBusy(false);
    }
  }

  const quickDates = [
    { label: 'Сьогодні', value: isoDate() },
    { label: 'Завтра', value: isoDate(1) },
    // On a Friday the weekend is just "tomorrow".
    ...(weekendDate() !== isoDate(1) ? [{ label: 'Субота', value: weekendDate() }] : []),
  ];
  const customDate = due && !quickDates.some((q) => q.value === due);

  return (
    <Page
      title={t ? 'Задача' : 'Нова задача'}
      dirty={dirty}
      onClose={props.onClose}
      bottom={<MainButton text={t ? 'Зберегти' : 'Додати'} disabled={!title.trim() || (!!t && !dirty)} progress={busy} onClick={save} />}
    >
      <div class="card editor">
        <AutoTextarea class="title-input" value={title} onInput={setTitle} placeholder="Що треба зробити?" maxLength={200} autoFocus={!t} />
        <AutoTextarea class="notes-input" value={notes} onInput={setNotes} placeholder="Деталі, якщо треба" maxLength={2000} />
      </div>

      <SectionLabel>Для кого</SectionLabel>
      <PersonPicker value={assignee} onChange={setAssignee} meLabel="Мені" bothLabel="Обом" />

      <SectionLabel>Термін</SectionLabel>
      <div class="chips wrap">
        {quickDates.map((q) => (
          <button key={q.label} class={due === q.value ? 'chip active' : 'chip'} onClick={() => setDue(q.value)}>
            {q.label}
          </button>
        ))}
        <label class={customDate ? 'chip active date-chip' : 'chip date-chip'}>
          <CalendarDays size={15} />
          {customDate ? dueText(due) : 'Дата'}
          <input
            ref={dateInput}
            type="date"
            value={due}
            onClick={() => {
              try {
                dateInput.current?.showPicker();
              } catch {
                // Older WebViews open the picker on tap anyway.
              }
            }}
            onInput={(e) => setDue(e.currentTarget.value)}
          />
        </label>
        <button class={due ? 'chip' : 'chip active'} onClick={() => (setDue(''), setRepeat(null), setRemind(''))}>
          Без терміну
        </button>
      </div>

      {due && (
        <>
          <SectionLabel>Нагадати</SectionLabel>
          <div class="chips wrap">
            <button class={remind ? 'chip' : 'chip active'} onClick={() => setRemind('')}>
              Ні
            </button>
            <label class={remind ? 'chip active date-chip' : 'chip date-chip'}>
              <Bell size={15} />
              {remind ? `О ${remind}` : 'О котрій?'}
              <input
                ref={timeInput}
                type="time"
                step={300}
                value={remind}
                onClick={() => {
                  try {
                    timeInput.current?.showPicker();
                  } catch {
                    // Older WebViews open the picker on tap anyway.
                  }
                }}
                onInput={(e) => setRemind(e.currentTarget.value)}
              />
            </label>
          </div>
        </>
      )}

      <SectionLabel>Повторювати</SectionLabel>
      <div class="chips wrap">
        {([null, ...(Object.keys(REPEAT_RULES) as RepeatRule[])] as (RepeatRule | null)[]).map((rule) => (
          <button
            key={String(rule)}
            class={repeat === rule ? 'chip active' : 'chip'}
            onClick={() => {
              setRepeat(rule);
              // Repeating needs a date to count from.
              if (rule && !due) setDue(isoDate());
            }}
          >
            {rule ? REPEAT_RULES[rule] : 'Ні'}
          </button>
        ))}
      </div>

      {t && (
        <>
          <Actions>
            <ActionButton
              icon={t.done_at ? <RotateCcw size={20} /> : <CheckIcon size={20} />}
              onClick={() => props.store.toggle(t.id).then(props.onClose)}
            >
              {t.done_at ? 'Повернути в роботу' : 'Позначити виконаною'}
            </ActionButton>
            <ActionButton icon={<Archive size={20} />} onClick={() => (props.store.archive(t.id), props.onClose())}>
              {t.archived_at ? 'Повернути з архіву' : 'В архів'}
            </ActionButton>
            <ActionButton icon={<Trash2 size={20} />} tone="danger" onClick={() => (props.store.remove(t.id), props.onClose())}>
              Видалити
            </ActionButton>
          </Actions>
          <CreatedBy id={t.created_by} at={t.created_at} />
        </>
      )}
    </Page>
  );
}
