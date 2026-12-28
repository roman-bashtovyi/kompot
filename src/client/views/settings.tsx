import { useEffect, useState } from 'preact/hooks';
import { NOTIFICATION_KINDS, type NotificationKind, type Settings } from '../../shared/settings';
import { api } from '../api';
import { usePeople, useToast } from '../store';
import { haptic } from '../tg';
import { Bell, CircleHelp } from '../ui/icons';
import { Avatar, Page, SectionLabel } from '../ui/kit';
import { AboutPage, type AboutOwner } from './about';
import { HelpPage } from './help';

const KIND_LABELS: Record<NotificationKind, string> = {
  tasks: 'Задачі для мене і виконані',
  wishes: 'Вішлисти',
  ideas: 'Ідеї',
  shopping: 'Покупки (одним повідомленням)',
};

/** Personal settings. Every change is saved right away. */
export function SettingsPage({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [about, setAbout] = useState<AboutOwner | null>(null);
  const { me, partner } = usePeople();
  const toast = useToast();

  useEffect(() => {
    api.settings.get().then(setSettings, () => toast({ text: 'Не вдалося завантажити налаштування' }));
  }, []);

  async function save(change: { remind_at?: string | null; notify?: Partial<Settings['notify']> }) {
    try {
      setSettings(await api.settings.update(change));
      haptic.light();
    } catch {
      haptic.error();
      toast({ text: 'Не вдалося зберегти' });
    }
  }

  if (helpOpen) return <HelpPage onClose={() => setHelpOpen(false)} />;
  if (about) return <AboutPage owner={about} onClose={() => setAbout(null)} />;

  return (
    <Page title="Налаштування" dirty={false} onClose={onClose}>
      {settings && (
        <>
          <SectionLabel>Ранкове нагадування</SectionLabel>
          <div class="card settings">
            <Toggle label="Надсилати щоранку" checked={settings.remind_at !== null} onChange={(on) => save({ remind_at: on ? '08:00' : null })} />
            {settings.remind_at && (
              <label class="setting">
                <Bell size={20} />
                <span>Час</span>
                <input type="time" step={300} value={settings.remind_at} onChange={(e) => e.currentTarget.value && save({ remind_at: e.currentTarget.value })} />
              </label>
            )}
          </div>
          <p class="settings-note">Задачі на сьогодні і прострочені. Нагадування на конкретний час можна поставити в самій задачі.</p>

          <SectionLabel>Сповіщення від бота</SectionLabel>
          <div class="card settings">
            {NOTIFICATION_KINDS.map((kind) => (
              <Toggle key={kind} label={KIND_LABELS[kind]} checked={settings.notify[kind]} onChange={(on) => save({ notify: { [kind]: on } })} />
            ))}
          </div>
          <p class="settings-note">Коли твоя людина щось додає.</p>

        </>
      )}

      <SectionLabel>Розміри й уподобання</SectionLabel>
      <div class="card settings">
        <button class="setting" onClick={() => setAbout('me')}>
          <Avatar user={me} size={24} />
          <span>Про мене</span>
        </button>
        {partner && (
          <button class="setting" onClick={() => setAbout('partner')}>
            <Avatar user={partner} size={24} />
            <span>{partner.first_name}</span>
          </button>
        )}
      </div>

      <div class="card settings about-help">
        <button class="setting action" onClick={() => setHelpOpen(true)}>
          <CircleHelp size={20} />
          Як користуватися ботом
        </button>
      </div>
    </Page>
  );
}

function Toggle(props: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label class="setting">
      <span>{props.label}</span>
      <input type="checkbox" role="switch" class="switch" checked={props.checked} onChange={(e) => props.onChange(e.currentTarget.checked)} />
    </label>
  );
}
