import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BackButton } from './buttons';
import { X } from './icons';

/** Taller than this (height / width) is a long screenshot: shown at full width and scrolled. */
const TALL = 2.3;

/**
 * Photos on the whole screen, one at a time: swipe sideways for the next one.
 * A photo is never cropped. A long screenshot fills the width and scrolls down.
 */
export function PhotoViewer(props: { images: string[]; start: number; onClose: () => void }) {
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(props.start);
  const count = props.images.length;

  // Open on the photo that was tapped.
  useLayoutEffect(() => {
    const el = strip.current!;
    el.scrollLeft = props.start * el.clientWidth;
  }, []);

  const go = (to: number) => {
    const el = strip.current!;
    el.scrollTo({ left: Math.max(0, Math.min(count - 1, to)) * el.clientWidth, behavior: 'smooth' });
  };

  // Arrows and Escape, for the desktop app.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onClose();
      else if (e.key === 'ArrowRight') go(index + 1);
      else if (e.key === 'ArrowLeft') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index]);

  return (
    <div class="viewer" role="dialog" aria-modal="true" aria-label="Фото">
      <BackButton onClick={props.onClose} />
      <div class="viewer-bar">
        <span class="viewer-count">{count > 1 ? `${index + 1} / ${count}` : ''}</span>
        <button class="viewer-close" aria-label="Закрити" onClick={props.onClose}>
          <X size={22} />
        </button>
      </div>
      <div
        class="viewer-strip"
        ref={strip}
        onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
      >
        {props.images.map((src) => (
          <Slide key={src} src={src} />
        ))}
      </div>
    </div>
  );
}

function Slide({ src }: { src: string }) {
  const [tall, setTall] = useState(false);
  return (
    <div class={tall ? 'viewer-slide tall' : 'viewer-slide'}>
      <img src={src} alt="" decoding="async" onLoad={(e) => setTall(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth > TALL)} />
    </div>
  );
}
