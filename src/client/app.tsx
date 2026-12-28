import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import type { Me } from '../shared/types';
import { api, ApiError } from './api';
import { greeting, isoDate } from './format';
import { useLive } from './live';
import { PeopleContext, plural, ToastContext, useCollection, usePeople, useToastState, type People } from './store';
import { haptic, inTelegram, onResume, shareLink, supports, tg } from './tg';
import { House } from './ui/house';
import { Archive, Gift, ListTodo, Lock, Settings as SettingsIcon, ShoppingCart, Sparkles, UserPlus } from './ui/icons';
import { Avatar, ToastView } from './ui/kit';
import { AboutPage, type AboutOwner } from './views/about';
import { ArchivePage } from './views/archive';
import { SettingsPage } from './views/settings';
import { IdeasView } from './views/ideas';
import { ShoppingView } from './views/shopping';
import { TasksView, type TaskStore } from './views/tasks';
import { WishesView } from './views/wishes';

type Tab = 'tasks' | 'shopping' | 'wishes' | 'ideas';

const TABS: { key: Tab; label: string; icon: ComponentChildren }[] = [
  { key: 'tasks', label: 'Задачі', icon: <ListTodo size={22} /> },
  { key: 'shopping', label: 'Покупки', icon: <ShoppingCart size={22} /> },
  { key: 'wishes', label: 'Вішлисти', icon: <Gift size={22} /> },
  { key: 'ideas', label: 'Ідеї', icon: <Sparkles size={22} /> },
];

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<unknown>(null);
  const toasts = useToastState();

  const reload = useCallback(() => void api.me().then(setMe, () => {}), []);
  const people = useMemo<People | null>(() => (me ? { ...me, reload } : null), [me, reload]);

  useEffect(() => {
    api.me().then(setMe, setError);
    // Picks up a partner who joined while the app was in the background.
    return onResume(reload);
  }, [reload]);

  if (error) return <Gate error={error} />;
  if (!people) return <div class="splash" />;
  return (
    <PeopleContext.Provider value={people}>
      <ToastContext.Provider value={toasts.show}>
        <Home />
        <ToastView toast={toasts.toast} onHide={toasts.hide} />
      </ToastContext.Provider>
    </PeopleContext.Provider>
  );
}

function Home() {
  // Load everything up front: a few hundred rows at most, so tabs switch instantly.
  const tasks = useCollection(api.tasks);
  const wishes = useCollection(api.wishes);
  const ideas = useCollection(api.ideas);
  const shopping = useCollection(api.shopping);
  // What the other person changes shows up right away.
  // "space": someone joined or left, so the header changes.
  const { reload: reloadPeople } = usePeople();
  useLive({ tasks: tasks.reload, wishes: wishes.reload, ideas: ideas.reload, shopping: shopping.reload, space: reloadPeople });
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('tab') as Tab | null) ?? 'tasks');
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [about, setAbout] = useState<AboutOwner | null>(null);

  useEffect(() => {
    localStorage.setItem('tab', tab);
    window.scrollTo(0, 0);
  }, [tab]);

  return (
    <div class="app" data-tab={tab}>
      <Hero tasks={tasks} onAbout={setAbout} onArchive={() => setArchiveOpen(true)} onSettings={() => setSettingsOpen(true)} />
      <main>
        {tab === 'tasks' && <TasksView store={tasks} />}
        {tab === 'shopping' && <ShoppingView store={shopping} />}
        {tab === 'wishes' && <WishesView store={wishes} />}
        {tab === 'ideas' && <IdeasView store={ideas} />}
        <HomeScreenHint />
      </main>
      <nav class="tabbar">
        {TABS.map((t) => (
          <button
            key={t.key}
            class={t.key === tab ? `tab ${t.key} active` : `tab ${t.key}`}
            aria-current={t.key === tab}
            onClick={() => {
              if (t.key !== tab) haptic.tap();
              setTab(t.key);
            }}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      {archiveOpen && <ArchivePage tasks={tasks} wishes={wishes} ideas={ideas} onClose={() => setArchiveOpen(false)} />}
      {settingsOpen && <SettingsPage onClose={() => setSettingsOpen(false)} />}
      {about && <AboutPage owner={about} onClose={() => setAbout(null)} />}
    </div>
  );
}

/** Both of you, a greeting and what's on your plate today. */
function Hero({
  tasks,
  onAbout,
  onArchive,
  onSettings,
}: {
  tasks: TaskStore;
  onAbout: (owner: AboutOwner) => void;
  onArchive: () => void;
  onSettings: () => void;
}) {
  const { me, partner, invite_link } = usePeople();
  const mine = (tasks.items ?? []).filter((t) => !t.done_at && !t.archived_at && (t.assignee_id === me.id || t.assignee_id === null));
  const today = isoDate();
  const urgent = mine.filter((t) => t.due_date && t.due_date <= today).length;

  let summary = 'Усе зроблено. Можна відпочити.';
  if (mine.length) {
    summary = `На тобі ${mine.length} ${plural(mine.length, ['задача', 'задачі', 'задач'])}`;
    if (urgent) summary += `, ${urgent} на сьогодні`;
  }
  if (!tasks.items) summary = ' ';

  return (
    <header class="hero">
      <div class="hero-text">
        <div class="hero-people">
          <button class="hero-avatar" aria-label="Про мене" onClick={() => onAbout('me')}>
            <Avatar user={me} size={30} />
          </button>
          {partner ? (
            <button class="hero-avatar" aria-label={`Про: ${partner.first_name}`} onClick={() => onAbout('partner')}>
              <Avatar user={partner} size={30} />
            </button>
          ) : (
            invite_link && (
              <button class="hero-button" aria-label="Запросити свою людину" onClick={() => shareLink(invite_link, INVITE_TEXT)}>
                <UserPlus size={19} />
              </button>
            )
          )}
          <button class="hero-button" aria-label="Архів" onClick={onArchive}>
            <Archive size={19} />
          </button>
          <button class="hero-button" aria-label="Налаштування" onClick={onSettings}>
            <SettingsIcon size={19} />
          </button>
        </div>
        <h1>
          {greeting()}, {me.first_name}
        </h1>
        <p>{summary}</p>
      </div>
      <House />
    </header>
  );
}

/** Offers a home screen shortcut once (Bot API 8.0+, mostly Android). */
function HomeScreenHint() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!supports('8.0') || localStorage.getItem('homeScreenHint') === 'hidden') return;
    tg.checkHomeScreenStatus((status) => setShow(status === 'missed'));
    const added = () => setShow(false);
    tg.onEvent('homeScreenAdded', added);
    return () => tg.offEvent('homeScreenAdded', added);
  }, []);

  if (!show) return null;
  return (
    <div class="home-hint card">
      <button onClick={() => tg.addToHomeScreen()}>Додати Компот на головний екран</button>
      <button
        class="muted"
        aria-label="Сховати"
        onClick={() => {
          localStorage.setItem('homeScreenHint', 'hidden');
          setShow(false);
        }}
      >
        ✕
      </button>
    </div>
  );
}

const INVITE_TEXT = 'Приєднуйся до нашого Компоту: задачі, покупки, вішлисти та ідеї на двох.';

function Gate({ error }: { error: unknown }) {
  let title = 'Не вдалося завантажити';
  let text = 'Перевір інтернет і відкрий застосунок ще раз.';
  if (error instanceof ApiError && error.status === 403) {
    title = 'Ти ще не в просторі';
    text = `Відкрий запрошення від своєї людини або попроси код у власника бота. Твій Telegram ID: ${String(error.data.user_id)}`;
  } else if (error instanceof ApiError && error.status === 401) {
    title = inTelegram ? 'Сесія застаріла' : 'Відкрий через Telegram';
    text = inTelegram ? 'Закрий і відкрий застосунок знову.' : 'Компот працює всередині Telegram, через бота.';
  }
  return (
    <div class="empty gate">
      <div class="empty-icon">
        <Lock size={28} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
