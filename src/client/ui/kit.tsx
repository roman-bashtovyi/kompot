import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { User, UserId } from '../../shared/types';
import { api } from '../api';
import { usePeople, type Toast } from '../store';
import { confirm, haptic, supports, tg } from '../tg';
import { BackButton } from './buttons';
import { ArrowUp, Check as CheckIcon, Plus } from './icons';

// The app's building blocks. Look and feel live in styles.css.

// ---- People ------------------------------------------------------------------

export function Avatar({ user, size = 32 }: { user: User | null; size?: number }) {
  const [photo, setPhoto] = useState<string | null>(user?.photo_url ?? null);

  // Telegram doesn't always put the photo into initData, so ask the bot for it.
  useEffect(() => {
    if (!user || user.photo_url) return;
    let alive = true;
    void api.avatar(user.id).then((url) => alive && setPhoto(url));
    return () => void (alive = false);
  }, [user?.id, user?.photo_url]);

  const style = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px`;
  if (photo) return <img class="avatar" style={style} src={photo} alt={user?.first_name ?? ''} onError={() => setPhoto(null)} />;
  // Initials in a color picked from the user id, so each person keeps a color.
  const hue = user ? (user.id * 47) % 360 : 220;
  return (
    <span class="avatar initials" style={`${style};--hue:${hue}`}>
      {user?.first_name.slice(0, 1).toUpperCase() ?? '?'}
    </span>
  );
}

/** Picks "me", "partner" or "both of us". */
export function PersonPicker(props: { value: UserId | null; onChange: (id: UserId | null) => void; meLabel: string; bothLabel: string }) {
  const { me, partner } = usePeople();
  const options: { id: UserId | null; label: string; avatar: ComponentChildren }[] = [
    { id: me.id, label: props.meLabel, avatar: <Avatar user={me} size={28} /> },
    ...(partner ? [{ id: partner.id, label: partner.first_name, avatar: <Avatar user={partner} size={28} /> }] : []),
    {
      id: null,
      label: props.bothLabel,
      avatar: (
        <span class="avatar-pair">
          <Avatar user={me} size={22} />
          <Avatar user={partner} size={22} />
        </span>
      ),
    },
  ];
  return (
    <div class="person-picker">
      {options.map((o) => (
        <button
          key={String(o.id)}
          class={o.id === props.value ? 'person active' : 'person'}
          onClick={() => {
            haptic.tap();
            props.onChange(o.id);
          }}
        >
          {o.avatar}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

// ---- Filters -----------------------------------------------------------------

export interface ChipOption<T> {
  value: T;
  label: string;
  count?: number;
}

export function Chips<T extends string>(props: { options: ChipOption<T>[]; value: T; onChange: (value: T) => void }) {
  return (
    <div class="chips" role="tablist">
      {props.options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={o.value === props.value}
          class={o.value === props.value ? 'chip active' : 'chip'}
          onClick={() => {
            if (o.value !== props.value) haptic.tap();
            props.onChange(o.value);
          }}
        >
          {o.label}
          {!!o.count && <span class="chip-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---- Lists -------------------------------------------------------------------

export function Group(props: { title?: string; tone?: 'danger'; action?: ComponentChildren; children: ComponentChildren }) {
  return (
    <section class="group">
      {(props.title || props.action) && (
        <div class="group-head">
          <h2 class={props.tone === 'danger' ? 'group-title danger' : 'group-title'}>{props.title}</h2>
          {props.action}
        </div>
      )}
      <div class="card list">{props.children}</div>
    </section>
  );
}

/** A group that starts folded, for finished items. */
export function Folded(props: { title: string; count: number; action?: ComponentChildren; bare?: boolean; children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  if (!props.count) return null;
  return (
    <section class="group">
      <div class="group-head">
        <button class="group-title folded" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span class={open ? 'caret open' : 'caret'}>›</span>
          {props.title} · {props.count}
        </button>
        {open && props.action}
      </div>
      {open && (props.bare ? props.children : <div class="card list">{props.children}</div>)}
    </section>
  );
}

export interface SwipeAction {
  label: string;
  icon: ComponentChildren;
  tone: 'archive' | 'danger';
  run: () => void;
}

let closeOpenSwipe: (() => void) | null = null;

/**
 * Swipe a row to the left to reveal actions (touch and mouse).
 * Vertical movement is left to the page, so scrolling still works.
 */
export function Swipe({ actions, children }: { actions: SwipeAction[]; children: ComponentChildren }) {
  const width = actions.length * 76;
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; base: number; axis?: 'x' | 'y' } | null>(null);
  const moved = useRef(false);

  const close = () => setOffset(0);
  useEffect(() => () => void (closeOpenSwipe === close && (closeOpenSwipe = null)), []);

  function settle(open: boolean) {
    setOffset(open ? -width : 0);
    if (open) {
      if (closeOpenSwipe !== close) closeOpenSwipe?.();
      closeOpenSwipe = close;
      haptic.tap();
    }
  }

  const handlers = {
    onPointerDown(e: PointerEvent) {
      drag.current = { x: e.clientX, y: e.clientY, base: offset };
      moved.current = false;
    },
    onPointerMove(e: PointerEvent) {
      const d = drag.current;
      if (!d) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.axis && Math.hypot(dx, dy) > 8) {
        d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (d.axis === 'x') {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          setDragging(true);
        }
      }
      if (d.axis === 'x') {
        moved.current = true;
        setOffset(Math.max(-width - 24, Math.min(0, d.base + dx)));
      }
    },
    onPointerUp() {
      if (drag.current?.axis === 'x') settle(offset < -width / 2);
      drag.current = null;
      setDragging(false);
    },
    onPointerCancel() {
      drag.current = null;
      setDragging(false);
      settle(false);
    },
    // A drag or a tap on an open row shouldn't also open the item.
    onClickCapture(e: MouseEvent) {
      if (!moved.current && offset === 0) return;
      e.stopPropagation();
      e.preventDefault();
      if (moved.current) moved.current = false; // The click that ends a drag.
      else close(); // A tap on an open row closes it.
    },
  };

  return (
    <div class={offset !== 0 || dragging ? 'swipe revealed' : 'swipe'}>
      <div class="swipe-actions" aria-hidden={offset === 0}>
        {actions.map((a) => (
          <button
            key={a.label}
            class={`swipe-action ${a.tone}`}
            tabIndex={offset === 0 ? -1 : 0}
            onClick={() => {
              close();
              a.run();
            }}
          >
            {a.icon}
            <span>{a.label}</span>
          </button>
        ))}
      </div>
      <div class={dragging ? 'swipe-content dragging' : 'swipe-content'} style={{ transform: `translateX(${offset}px)` }} {...handlers}>
        {children}
      </div>
    </div>
  );
}

export function Row(props: {
  left?: ComponentChildren;
  title: string;
  subtitle?: ComponentChildren;
  right?: ComponentChildren;
  done?: boolean;
  onClick?: () => void;
}) {
  return (
    <div class={props.done ? 'row done' : 'row'}>
      {props.left}
      <button class="row-main" onClick={props.onClick}>
        <span class="row-title">{props.title}</span>
        {props.subtitle && <span class="row-meta">{props.subtitle}</span>}
      </button>
      {props.right}
    </div>
  );
}

export function Check(props: { checked: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      class={props.checked ? 'check checked' : 'check'}
      role="checkbox"
      aria-checked={props.checked}
      aria-label={props.label}
      onClick={props.onToggle}
    >
      <CheckIcon size={15} strokeWidth={3.2} />
    </button>
  );
}

export function Pill(props: { tone?: 'danger' | 'accent' | 'muted'; icon?: ComponentChildren; children: ComponentChildren }) {
  return (
    <span class={`pill ${props.tone ?? ''}`}>
      {props.icon}
      {props.children}
    </span>
  );
}

export function Empty(props: { icon: ComponentChildren; title: string; text: string }) {
  return (
    <div class="empty">
      <div class="empty-icon">{props.icon}</div>
      <h3>{props.title}</h3>
      <p>{props.text}</p>
    </div>
  );
}

/** One-line "type and press Enter" input at the top of a list. */
export function QuickAdd(props: { placeholder: string; onSubmit: (text: string) => Promise<unknown> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: Event) {
    e.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      await props.onSubmit(value);
      setText('');
      haptic.success();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form class="quick-add card" onSubmit={submit}>
      <Plus size={20} class="quick-add-icon" />
      <input value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder={props.placeholder} enterKeyHint="done" maxLength={200} />
      {text.trim() && (
        <button class="quick-add-send" type="submit" disabled={busy} aria-label="Додати">
          <ArrowUp size={18} strokeWidth={2.6} />
        </button>
      )}
    </form>
  );
}

export function Fab({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      class="fab"
      aria-label={label}
      onClick={() => {
        haptic.light();
        onClick();
      }}
    >
      <Plus size={26} strokeWidth={2.6} />
    </button>
  );
}

export function ToastView({ toast, onHide }: { toast: (Toast & { key: number }) | null; onHide: () => void }) {
  if (!toast) return null;
  return (
    <div class="toast" key={toast.key} role="status">
      <span>{toast.text}</span>
      {toast.action && (
        <button
          onClick={() => {
            toast.action!.run();
            onHide();
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}

// ---- Forms -------------------------------------------------------------------

/**
 * Full-screen layer for add/edit forms; the list stays mounted underneath.
 * Leaving with unsaved changes asks first, and so does closing the Mini App.
 */
export function Page(props: { title: string; dirty: boolean; onClose: () => void; children: ComponentChildren; bottom?: ComponentChildren }) {
  useEffect(() => {
    if (!supports('6.2')) return;
    if (props.dirty) tg.enableClosingConfirmation();
    else tg.disableClosingConfirmation();
    return () => tg.disableClosingConfirmation();
  }, [props.dirty]);

  async function back() {
    if (props.dirty && !(await confirm('Вийти без збереження? Зміни пропадуть.'))) return;
    props.onClose();
  }

  return (
    <div class="page">
      <BackButton onClick={back} />
      <h1 class="page-title">{props.title}</h1>
      {props.children}
      <div class="bottom-bar">{props.bottom}</div>
    </div>
  );
}

export function Field(props: { label: string; icon?: ComponentChildren; children: ComponentChildren }) {
  return (
    <label class="field">
      {props.icon && <span class="field-icon">{props.icon}</span>}
      <span class="field-body">
        <span class="field-label">{props.label}</span>
        {props.children}
      </span>
    </label>
  );
}

/** Textarea that grows with its text. */
export function AutoTextarea(props: { value: string; onInput: (value: string) => void; placeholder: string; class?: string; maxLength: number; autoFocus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [props.value]);
  return (
    <textarea
      ref={ref}
      class={props.class}
      rows={1}
      value={props.value}
      placeholder={props.placeholder}
      maxLength={props.maxLength}
      autoFocus={props.autoFocus}
      onInput={(e) => props.onInput(e.currentTarget.value)}
    />
  );
}

export function SectionLabel({ children }: { children: ComponentChildren }) {
  return <h2 class="section-label">{children}</h2>;
}

export function Actions({ children }: { children: ComponentChildren }) {
  return <div class="card actions">{children}</div>;
}

export function ActionButton(props: { icon: ComponentChildren; tone?: 'danger'; onClick: () => void; children: ComponentChildren }) {
  return (
    <button class={props.tone === 'danger' ? 'action danger' : 'action'} onClick={props.onClick}>
      {props.icon}
      <span>{props.children}</span>
    </button>
  );
}

/** "Created by <name> · 20 груд." footer for existing items. */
export function CreatedBy({ id, at }: { id: UserId; at: number }) {
  const { user, name } = usePeople();
  const date = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'long' }).format(at);
  return (
    <p class="created-by">
      <Avatar user={user(id)} size={18} />
      Додано: {name(id) === 'Я' ? 'ти' : name(id)}, {date}
    </p>
  );
}
