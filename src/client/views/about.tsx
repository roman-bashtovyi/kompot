import { useEffect, useRef, useState } from 'preact/hooks';
import { MAX_ABOUT_ITEMS, MAX_ABOUT_NAME, MAX_ABOUT_VALUE, type AboutItem } from '../../shared/types';
import { api } from '../api';
import { reportError, usePeople, useToast } from '../store';
import { haptic, showAlert } from '../tg';
import { MainButton } from '../ui/buttons';
import { Gift, Plus, X } from '../ui/icons';
import { Empty, Page, SectionLabel } from '../ui/kit';

/** Names offered with one tap; any other can be typed. */
const SUGGESTED = ['Розмір одягу', 'Розмір взуття', 'Розмір каблучки', 'Улюблені квіти', 'Улюблена кава'];

export type AboutOwner = 'me' | 'partner';

/** Sizes and favourite things: mine to fill in, my partner's to read. */
export function AboutPage({ owner, onClose }: { owner: AboutOwner; onClose: () => void }) {
  const { partner } = usePeople();
  const toast = useToast();
  const [items, setItems] = useState<AboutItem[] | null>(null);

  useEffect(() => {
    api.about.get().then(
      (about) => setItems(owner === 'me' ? about.mine : about.partner),
      () => (toast({ text: 'Не вдалося завантажити' }), onClose()),
    );
  }, [owner]);

  const title = owner === 'me' ? 'Про мене' : (partner?.first_name ?? 'Партнер');
  if (!items) return <Page title={title} dirty={false} onClose={onClose} children={null} />;
  return owner === 'me' ? <MyAbout title={title} saved={items} onClose={onClose} /> : <PartnerAbout title={title} items={items} onClose={onClose} />;
}

function PartnerAbout({ title, items, onClose }: { title: string; items: AboutItem[]; onClose: () => void }) {
  return (
    <Page title={title} dirty={false} onClose={onClose}>
      {items.length ? (
        <div class="card fields">
          {items.map((item, i) => (
            <div class="field" key={i}>
              <span class="field-body">
                <span class="field-label">{item.name}</span>
                <span class="wish-text">{item.value}</span>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <Empty icon={<Gift size={28} />} title="Тут поки порожньо" text="Розміри й уподобання з'являться тут, щойно їх додадуть." />
      )}
    </Page>
  );
}

function MyAbout({ title, saved, onClose }: { title: string; saved: AboutItem[]; onClose: () => void }) {
  const { partner } = usePeople();
  const [rows, setRows] = useState<AboutItem[]>(saved);
  const [busy, setBusy] = useState(false);
  // The input to focus once a row has been added.
  const focus = useRef<'name' | 'value' | null>(null);

  const filled = (list: AboutItem[]) =>
    list.map((r) => ({ name: r.name.trim(), value: r.value.trim() })).filter((r) => r.name || r.value);
  const dirty = JSON.stringify(filled(rows)) !== JSON.stringify(filled(saved));
  const unused = SUGGESTED.filter((name) => !rows.some((r) => r.name.trim() === name));

  const set = (index: number, change: Partial<AboutItem>) => setRows((current) => current.map((r, i) => (i === index ? { ...r, ...change } : r)));
  const add = (name: string) => {
    haptic.tap();
    focus.current = name ? 'value' : 'name';
    setRows((current) => [...current, { name, value: '' }]);
  };
  const autofocus = (index: number, input: 'name' | 'value') => (el: HTMLInputElement | null) => {
    if (!el || focus.current !== input || index !== rows.length - 1) return;
    focus.current = null;
    el.focus();
  };

  async function save() {
    const half = filled(rows).find((r) => !r.name || !r.value);
    if (half) {
      haptic.error();
      return void showAlert(half.name ? `Впиши значення для «${half.name}» або прибери цей рядок.` : 'Дай назву кожному параметру або прибери рядок.');
    }
    setBusy(true);
    try {
      await api.about.save(filled(rows));
      haptic.success();
      onClose();
    } catch (err) {
      reportError(err);
      setBusy(false);
    }
  }

  return (
    <Page title={title} dirty={dirty} onClose={onClose} bottom={<MainButton text="Зберегти" disabled={!dirty} progress={busy} onClick={save} />}>
      <p class="help-lead">Розміри й уподобання, щоб було легше вибрати подарунок.{partner && ` ${partner.first_name} бачить, але не змінює.`}</p>

      {rows.length > 0 && (
        <div class="card fields">
          {rows.map((row, i) => (
            <div class="field" key={i}>
              <span class="field-body">
                <input
                  class="about-name"
                  value={row.name}
                  placeholder="Назва, наприклад «Зріст»"
                  aria-label="Назва параметра"
                  maxLength={MAX_ABOUT_NAME}
                  ref={autofocus(i, 'name')}
                  onInput={(e) => set(i, { name: e.currentTarget.value })}
                />
                <input
                  value={row.value}
                  placeholder="Значення"
                  aria-label={row.name || 'Значення'}
                  maxLength={MAX_ABOUT_VALUE}
                  ref={autofocus(i, 'value')}
                  onInput={(e) => set(i, { value: e.currentTarget.value })}
                />
              </span>
              <button class="field-button remove" aria-label="Прибрати" onClick={() => setRows((current) => current.filter((_, j) => j !== i))}>
                <X size={18} />
              </button>
            </div>
          ))}
        </div>
      )}

      {rows.length < MAX_ABOUT_ITEMS && (
        <>
          <SectionLabel>Додати</SectionLabel>
          <div class="chips wrap">
            {unused.map((name) => (
              <button key={name} class="chip" onClick={() => add(name)}>
                {name}
              </button>
            ))}
            <button class="chip" onClick={() => add('')}>
              <Plus size={16} /> Свій параметр
            </button>
          </div>
        </>
      )}
    </Page>
  );
}
