import { useEffect, useRef, useState } from 'preact/hooks';
import { MAX_WISH_IMAGES, MAX_WISH_LINKS, type UserId, type Wish, type WishInput } from '../../shared/types';
import { linkToPreview, opensInForm, toLink } from '../../shared/wishes';
import { api } from '../api';
import { domain, linkPath, linkSummary } from '../format';
import { compressImage } from '../image';
import { reportError, usePeople, useCollection } from '../store';
import { haptic, openLink, showAlert } from '../tg';
import { MainButton } from '../ui/buttons';
import { Archive, ExternalLink, Gift, ImagePlus, Images, Link2, PackageCheck, Plus, RotateCcw, StickyNote, Tag, Trash2, X } from '../ui/icons';
import {
  ActionButton,
  Actions,
  AutoTextarea,
  Chips,
  CreatedBy,
  Empty,
  Fab,
  Field,
  Folded,
  Page,
  PersonPicker,
  QuickAdd,
  SectionLabel,
} from '../ui/kit';
import { PhotoViewer } from '../ui/viewer';

export type WishStore = ReturnType<typeof useCollection<Wish, WishInput>>;
type Owner = 'me' | 'partner' | 'shared';

export function WishesView({ store }: { store: WishStore }) {
  const people = usePeople();
  const [owner, setOwner] = useState<Owner>('me');
  const [editing, setEditing] = useState<Wish | { url: string } | 'new' | null>(null);

  const ownerId: UserId | null = owner === 'me' ? people.me.id : owner === 'partner' ? (people.partner?.id ?? -1) : null;
  const active = (store.items ?? []).filter((w) => !w.archived_at);
  const count = (id: UserId | null) => active.filter((w) => w.owner_id === id && !w.done_at).length;
  const visible = active.filter((w) => w.owner_id === ownerId);
  const wanted = visible.filter((w) => !w.done_at);
  const received = visible.filter((w) => w.done_at);
  const isMine = owner === 'me';

  const card = (w: Wish) => <WishCard key={w.id} wish={w} onOpen={() => setEditing(w)} />;

  return (
    <>
      <Chips
        value={owner}
        onChange={setOwner}
        options={[
          { value: 'me', label: 'Мій', count: count(people.me.id) },
          ...(people.partner ? [{ value: 'partner' as const, label: people.partner.first_name, count: count(people.partner.id) }] : []),
          { value: 'shared', label: 'Спільний', count: count(null) },
        ]}
      />

      <QuickAdd
        placeholder="Встав посилання або напиши назву…"
        onSubmit={async (text) => {
          // A link opens the form, which pulls the name and photo from the page.
          // A bare domain could be a name ("Booking.com"), so it needs a path or "www.".
          const link = /\/|^www\./i.test(text) ? toLink(text) : null;
          if (link) return setEditing({ url: link });
          await store
            .save(null, { owner_id: ownerId, title: text, links: [], price: null, images: [], notes: '' })
            .catch(reportError);
        }}
      />

      {store.items && !visible.length && (
        <Empty
          icon={<Gift size={28} />}
          title={isMine ? 'Твій вішлист порожній' : 'Тут поки порожньо'}
          text="Встав посилання на річ, і назва з фото підтягнуться самі."
        />
      )}
      {wanted.length > 0 && <div class="wish-grid">{wanted.map(card)}</div>}

      <Folded
        title="Вже є"
        count={received.length}
        bare
        action={
          <button class="group-action" onClick={store.archiveDone}>
            Усе в архів
          </button>
        }
      >
        <div class="wish-grid">{received.map(card)}</div>
      </Folded>

      {editing ? (
        <WishSheet
          store={store}
          wish={typeof editing === 'object' && 'id' in editing ? editing : null}
          initialUrl={typeof editing === 'object' && 'url' in editing && !('id' in editing) ? editing.url : ''}
          defaultOwner={ownerId}
          onClose={() => setEditing(null)}
        />
      ) : (
        <Fab label="Нове бажання" onClick={() => setEditing('new')} />
      )}
    </>
  );
}

function WishCard({ wish: w, onOpen }: { wish: Wish; onOpen: () => void }) {
  const [broken, setBroken] = useState(false);
  const cover = w.images[0];
  return (
    <div class={w.done_at ? 'wish-card done' : 'wish-card'}>
      <button class="wish-open" onClick={onOpen}>
        <div class="wish-photo">
          {cover && !broken ? <img src={cover} alt="" loading="lazy" onError={() => setBroken(true)} /> : <Gift size={34} strokeWidth={1.5} />}
          {w.images.length > 1 && (
            <span class="photo-count" aria-label={`${w.images.length} фото`}>
              <Images size={13} /> {w.images.length}
            </span>
          )}
        </div>
        <span class="wish-title">{w.title}</span>
        <span class="wish-meta">{w.price ?? (linkSummary(w.links) || ' ')}</span>
      </button>
    </div>
  );
}

interface WishSheetProps {
  store: WishStore;
  wish: Wish | null;
  initialUrl: string;
  defaultOwner: UserId | null;
  onClose: () => void;
}

/** One wish on the whole screen: the form, or for someone else's a page to read first. */
function WishSheet(props: WishSheetProps) {
  const { me } = usePeople();
  // The wish as it was when "Edit" was pressed, so live updates don't move the form.
  const [edited, setEdited] = useState<Wish | null>(null);
  const opened = props.wish;

  if (!opened || opensInForm(opened, me.id)) return <WishForm {...props} onDone={props.onClose} />;
  // Saving or going back returns to reading.
  if (edited) return <WishForm {...props} wish={edited} onDone={() => setEdited(null)} />;
  const wish = props.store.items?.find((x) => x.id === opened.id) ?? opened;
  return <WishDetails store={props.store} wish={wish} onEdit={() => setEdited(wish)} onClose={props.onClose} />;
}

/** The photos of a wish: swipe through them, tap one to open it. */
function Gallery({ images, onOpen }: { images: string[]; onOpen: (index: number) => void }) {
  return (
    <div class="wish-gallery">
      {images.map((src, i) => (
        <button key={src} class="wish-slide" onClick={() => onOpen(i)} aria-label={`Відкрити фото ${i + 1}`}>
          <img src={src} alt="" />
        </button>
      ))}
    </div>
  );
}

function WishDetails({ store, wish: w, onEdit, onClose }: { store: WishStore; wish: Wish; onEdit: () => void; onClose: () => void }) {
  const [viewing, setViewing] = useState<number | null>(null);

  return (
    <Page title="Бажання" dirty={false} onClose={onClose} bottom={<MainButton text="Редагувати" onClick={onEdit} />}>
      {w.images.length > 0 && <Gallery images={w.images} onOpen={setViewing} />}
      {viewing !== null && <PhotoViewer images={w.images} start={viewing} onClose={() => setViewing(null)} />}

      <div class="card editor">
        <p class="title-input wish-text">{w.title}</p>
        {w.price && <p class="wish-price">{w.price}</p>}
        {w.notes && <p class="notes-input wish-text">{w.notes}</p>}
      </div>

      {w.links.length > 0 && (
        <Actions>
          {w.links.map((link) => (
            <ActionButton key={link} icon={<ExternalLink size={20} />} onClick={() => openLink(link)}>
              <span class="wish-link">
                {domain(link)}
                <small>{linkPath(link)}</small>
              </span>
            </ActionButton>
          ))}
        </Actions>
      )}

      <Actions>
        <ActionButton
          icon={w.done_at ? <RotateCcw size={20} /> : <PackageCheck size={20} />}
          onClick={() => store.toggle(w.id).then(onClose)}
        >
          {w.done_at ? 'Ще не отримано' : 'Вже отримано'}
        </ActionButton>
      </Actions>
      <CreatedBy id={w.created_by} at={w.created_at} />
    </Page>
  );
}

function WishForm(props: WishSheetProps & { onDone: () => void }) {
  const people = usePeople();
  const w = props.wish;
  const initial = {
    owner: w ? w.owner_id : props.defaultOwner,
    // Always at least one field to type into.
    links: w?.links.length ? w.links : [props.initialUrl],
    title: w?.title ?? '',
    price: w?.price ?? '',
    images: w?.images ?? [],
    notes: w?.notes ?? '',
  };
  const [owner, setOwner] = useState<UserId | null>(initial.owner);
  const [links, setLinks] = useState<string[]>(initial.links);
  const focusNewLink = useRef(false);
  const [title, setTitle] = useState(initial.title);
  const [price, setPrice] = useState(initial.price);
  const [images, setImages] = useState<string[]>(initial.images);
  const [viewing, setViewing] = useState<number | null>(null);
  const [notes, setNotes] = useState(initial.notes);
  const [busy, setBusy] = useState(false);
  const [looking, setLooking] = useState(false);
  const [uploading, setUploading] = useState<{ done: number; of: number } | null>(null);
  const lastLookup = useRef('');
  const filled = (list: string[]) => list.map((link) => link.trim()).filter(Boolean);
  const newLink = linkToPreview(links, w?.links ?? []);
  const setLink = (index: number, value: string) => setLinks((current) => current.map((link, i) => (i === index ? value : link)));

  const dirty =
    owner !== initial.owner || filled(links).join('\n') !== filled(initial.links).join('\n') || title !== initial.title || price !== initial.price || images.join() !== initial.images.join() || notes !== initial.notes;

  // When a link appears, fill in the name and photo from the page (if they're still empty).
  useEffect(() => {
    const link = newLink;
    if (!link || link === lastLookup.current || (title && images.length)) return;
    const timer = setTimeout(async () => {
      lastLookup.current = link;
      setLooking(true);
      try {
        const preview = await api.wishes.preview(link);
        if (preview.title) setTitle((current) => current || preview.title!);
        if (preview.image_url) setImages((current) => (current.length ? current : [preview.image_url!]));
      } catch {
        // A preview is a nice extra; typing the name by hand is fine.
      } finally {
        setLooking(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [newLink]);

  async function save() {
    const wrong = links.findIndex((link) => link.trim() && !toLink(link));
    if (wrong >= 0) {
      haptic.error();
      return void showAlert(`Посилання ${wrong + 1} не схоже на адресу сторінки. Перевір його.`);
    }
    setBusy(true);
    try {
      await props.store.save(w?.id ?? null, {
        owner_id: owner,
        title,
        links: filled(links),
        price: price.trim() || null,
        images,
        notes,
      });
      haptic.success();
      props.onDone();
    } catch (err) {
      reportError(err);
      setBusy(false);
    }
  }

  // Photos or screenshots from the gallery, shrunk on the phone and uploaded one by one.
  async function upload(list: FileList | null) {
    const room = MAX_WISH_IMAGES - images.length;
    const files = [...(list ?? [])].slice(0, room);
    if (!files.length) return;
    if ((list?.length ?? 0) > room) void showAlert(`До одного бажання можна додати ${MAX_WISH_IMAGES} фото. Додаю перші ${room}.`);
    setUploading({ done: 0, of: files.length });
    try {
      for (const [i, file] of files.entries()) {
        const url = await api.uploadImage(await compressImage(file));
        setImages((current) => [...current, url].slice(0, MAX_WISH_IMAGES));
        setUploading({ done: i + 1, of: files.length });
      }
      haptic.success();
    } catch (err) {
      reportError(err);
    } finally {
      setUploading(null);
    }
  }

  const uploadingText = uploading && (uploading.of > 1 ? `Завантажую ${uploading.done + 1} з ${uploading.of}…` : 'Завантажую…');
  const picker = <input type="file" accept="image/*" multiple hidden onChange={(e) => (upload(e.currentTarget.files), (e.currentTarget.value = ''))} />;

  return (
    <Page
      title={w ? 'Бажання' : 'Нове бажання'}
      dirty={dirty}
      onClose={props.onDone}
      bottom={<MainButton text={w ? 'Зберегти' : 'Додати'} disabled={!title.trim() || !!uploading || (!!w && !dirty)} progress={busy} onClick={save} />}
    >
      {images.length ? (
        <>
          <Gallery images={images} onOpen={setViewing} />
          <div class="photo-strip">
            {images.map((src, i) => (
              <div key={src} class="photo-thumb">
                <button class="photo-thumb-open" onClick={() => setViewing(i)} aria-label={`Відкрити фото ${i + 1}`}>
                  <img src={src} alt="" />
                </button>
                <button class="photo-remove" aria-label="Прибрати фото" onClick={() => setImages((current) => current.filter((x) => x !== src))}>
                  <X size={14} />
                </button>
              </div>
            ))}
            {images.length < MAX_WISH_IMAGES && (
              <label class={uploading ? 'photo-add busy' : 'photo-add'} aria-label="Додати фото">
                <Plus size={22} />
                {picker}
              </label>
            )}
          </div>
          {uploadingText && <p class="photo-status">{uploadingText}</p>}
        </>
      ) : (
        <label class="wish-hero">
          <span class="wish-hero-empty">
            <ImagePlus size={40} strokeWidth={1.4} />
            <span>{uploadingText || (looking ? 'Шукаю фото на сторінці…' : `Додати фото або скріни, до ${MAX_WISH_IMAGES}`)}</span>
          </span>
          {picker}
        </label>
      )}
      {viewing !== null && <PhotoViewer images={images} start={viewing} onClose={() => setViewing(null)} />}

      <div class="card editor">
        <AutoTextarea class="title-input" value={title} onInput={setTitle} placeholder={looking ? 'Шукаю назву на сторінці…' : 'Що хочеться?'} maxLength={200} />
      </div>

      <div class="card fields">
        {links.map((link, i) => (
          <div class="field" key={i}>
            <span class="field-icon">
              <Link2 size={18} />
            </span>
            <span class="field-body">
              <span class="field-label">{links.length > 1 ? `Посилання ${i + 1}` : 'Посилання'}</span>
              <input
                type="url"
                inputMode="url"
                value={link}
                placeholder="https://…"
                aria-label={`Посилання ${i + 1}`}
                ref={(el) => {
                  if (!el || !focusNewLink.current || i !== links.length - 1) return;
                  focusNewLink.current = false;
                  el.focus();
                }}
                onInput={(e) => setLink(i, e.currentTarget.value)}
              />
            </span>
            {toLink(link) && (
              <button class="field-button" aria-label="Відкрити сторінку" onClick={() => openLink(toLink(link)!)}>
                <ExternalLink size={18} />
              </button>
            )}
            {links.length > 1 && (
              <button class="field-button remove" aria-label="Прибрати посилання" onClick={() => setLinks((current) => current.filter((_, j) => j !== i))}>
                <X size={18} />
              </button>
            )}
          </div>
        ))}
        {links.length < MAX_WISH_LINKS && (
          <button
            class="action field-add"
            onClick={() => {
              focusNewLink.current = true;
              setLinks((current) => [...current, '']);
            }}
          >
            <Plus size={18} />
            <span>Додати посилання</span>
          </button>
        )}
        <Field label="Ціна" icon={<Tag size={18} />}>
          <input value={price} onInput={(e) => setPrice(e.currentTarget.value)} placeholder="Наприклад, 1200 грн" maxLength={50} />
        </Field>
        <Field label="Нотатки" icon={<StickyNote size={18} />}>
          <AutoTextarea value={notes} onInput={setNotes} placeholder="Розмір, колір, будь-що" maxLength={2000} />
        </Field>
      </div>

      <SectionLabel>Чий список</SectionLabel>
      <PersonPicker value={owner} onChange={setOwner} meLabel="Мій" bothLabel="Спільний" />

      {w && (
        <>
          <Actions>
            <ActionButton
              icon={w.done_at ? <RotateCcw size={20} /> : <PackageCheck size={20} />}
              onClick={() => props.store.toggle(w.id).then(props.onClose)}
            >
              {w.done_at ? 'Ще не отримано' : 'Вже отримано'}
            </ActionButton>
            <ActionButton icon={<Archive size={20} />} onClick={() => (props.store.archive(w.id), props.onClose())}>
              {w.archived_at ? 'Повернути з архіву' : 'В архів'}
            </ActionButton>
            <ActionButton icon={<Trash2 size={20} />} tone="danger" onClick={() => (props.store.remove(w.id), props.onClose())}>
              Видалити
            </ActionButton>
          </Actions>
          <CreatedBy id={w.created_by} at={w.created_at} />
        </>
      )}
    </Page>
  );
}
