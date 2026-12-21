import { createContext } from 'preact';
import { useCallback, useContext, useEffect, useRef, useState } from 'preact/hooks';
import type { Me, User, UserId } from '../shared/types';
import type { Collection } from './api';
import { haptic, onResume, showAlert } from './tg';

export function reportError(err: unknown) {
  console.error(err);
  haptic.error();
  void showAlert('Не вийшло зберегти. Перевір інтернет і спробуй ще раз.');
}

// ---- Toast with an optional "Undo" ------------------------------------------

export interface Toast {
  text: string;
  action?: { label: string; run: () => void };
}

export const ToastContext = createContext<(toast: Toast) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function useToastState() {
  const [toast, setToast] = useState<(Toast & { key: number }) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback((t: Toast) => {
    clearTimeout(timer.current);
    setToast({ ...t, key: Date.now() });
    timer.current = setTimeout(() => setToast(null), 4500);
  }, []);
  const hide = useCallback(() => setToast(null), []);

  return { toast, show, hide };
}

// ---- Collections ------------------------------------------------------------

interface Item {
  id: number;
  title: string;
  done_at: number | null;
  archived_at: number | null;
}

/** Loads a collection and reloads it when the app comes back to the foreground. */
export function useCollection<T extends Item, Input>(api: Collection<T, Input>) {
  const [items, setItems] = useState<T[] | null>(null);
  const toast = useToast();

  const reload = useCallback(() => api.list().then(setItems, reportError), [api]);
  useEffect(() => {
    void reload();
    return onResume(reload);
  }, [reload]);


  /** Replace in place, or add on top. */
  const put = useCallback((item: T) => {
    setItems((list) => {
      const current = list ?? [];
      return current.some((x) => x.id === item.id) ? current.map((x) => (x.id === item.id ? item : x)) : [item, ...current];
    });
  }, []);

  const drop = (id: number) => setItems((list) => list && list.filter((x) => x.id !== id));
  const find = (id: number) => items?.find((x) => x.id === id);

  /** Applies a change on screen right away and rolls it back if the server says no. */
  async function optimistic(id: number, patch: Partial<T>, request: () => Promise<T>) {
    const before = find(id);
    if (before) put({ ...before, ...patch });
    try {
      put(await request());
    } catch (err) {
      if (before) put(before);
      reportError(err);
    }
  }

  return {
    items,
    put,
    reload,

    async save(id: number | null, input: Input): Promise<T> {
      const saved = id === null ? await api.create(input) : await api.update(id, input);
      put(saved);
      return saved;
    },

    async toggle(id: number) {
      haptic.light();
      const item = find(id);
      await optimistic(id, { done_at: item?.done_at ? null : Date.now() } as Partial<T>, () => api.toggle(id));
      // Finishing a repeating task creates the next one on the server.
      if (item && !item.done_at && 'repeat_rule' in item && item.repeat_rule) await reload();
    },

    archive(id: number) {
      const item = find(id);
      const archiving = !item?.archived_at;
      haptic.light();
      void optimistic(id, { archived_at: archiving ? Date.now() : null } as Partial<T>, () => api.archive(id));
      if (archiving && item) {
        toast({
          text: `«${item.title}» в архіві`,
          action: { label: 'Повернути', run: () => void optimistic(id, { archived_at: null } as Partial<T>, () => api.archive(id)) },
        });
      }
    },

    /** Deletes at once; "Undo" in the toast brings the item back. */
    async remove(id: number) {
      const item = find(id);
      haptic.light();
      drop(id);
      try {
        await api.remove(id);
      } catch (err) {
        if (item) put(item);
        reportError(err);
        return;
      }
      if (item) {
        toast({
          text: `«${item.title}» видалено`,
          action: { label: 'Скасувати', run: () => api.restore(id).then(put, reportError) },
        });
      }
    },

    async archiveDone() {
      haptic.success();
      try {
        const { archived } = await api.archiveDone();
        await reload();
        toast({ text: `${archived} ${plural(archived, ['запис', 'записи', 'записів'])} в архіві` });
      } catch (err) {
        reportError(err);
      }
    },
  };
}

export function plural(n: number, [one, few, many]: [string, string, string]): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

// ---- The two of us ----------------------------------------------------------

/** Who is in this space (the /me response), and a way to fetch it again. */
export type People = Me & { reload: () => void };

export const PeopleContext = createContext<People>(null!);

export function usePeople() {
  const people = useContext(PeopleContext);
  return {
    ...people,
    user: (id: UserId | null) => (id === people.me.id ? people.me : id === people.partner?.id ? people.partner : null),
    /** "Я" for me, the partner's first name otherwise. */
    name: (id: UserId | null) => (id === null ? 'Обоє' : id === people.me.id ? 'Я' : (people.partner?.first_name ?? 'Партнер')),
  };
}
