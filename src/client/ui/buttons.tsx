import { useEffect, useRef } from 'preact/hooks';
import { inTelegram, supports, tg } from '../tg';

// Telegram's native Main/Secondary/Back buttons as Preact components:
// mounted = visible, unmounted = hidden. In a plain browser they render
// ordinary buttons, so the app stays usable during development.

interface BottomButtonProps {
  text: string;
  onClick: () => void;
  progress?: boolean;
  disabled?: boolean;
  destructive?: boolean;
}

function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

function useNativeBottomButton(kind: 'MainButton' | 'SecondaryButton', props: BottomButtonProps, native: boolean) {
  const onClick = useLatest(props.onClick);

  useEffect(() => {
    if (!native) return;
    const button = tg[kind];
    const handler = () => onClick.current();
    button.onClick(handler);
    button.show();
    return () => {
      button.offClick(handler);
      button.hideProgress();
      button.hide();
    };
  }, [native]);

  useEffect(() => {
    if (!native) return;
    const button = tg[kind];
    button.setParams({
      text: props.text,
      is_active: !props.disabled,
      ...(props.destructive && { text_color: tg.themeParams.destructive_text_color }),
      ...(kind === 'SecondaryButton' && { position: 'left' as const }),
    });
    if (props.progress) button.showProgress(false);
    else button.hideProgress();
  }, [native, props.text, props.disabled, props.progress, props.destructive]);
}

export function MainButton(props: BottomButtonProps) {
  useNativeBottomButton('MainButton', props, inTelegram);
  return inTelegram ? null : <FallbackButton {...props} primary />;
}

/** Shown to the left of the main button (Bot API 7.10+). */
export function SecondaryButton(props: BottomButtonProps) {
  const native = supports('7.10');
  useNativeBottomButton('SecondaryButton', props, native);
  return native ? null : <FallbackButton {...props} />;
}

function FallbackButton({ text, onClick, disabled, progress, destructive, primary }: BottomButtonProps & { primary?: boolean }) {
  const cls = ['fallback-button', primary && 'primary', destructive && 'destructive'].filter(Boolean).join(' ');
  return (
    <button class={cls} onClick={onClick} disabled={disabled || progress}>
      {progress ? '…' : text}
    </button>
  );
}

/** Open layers that want the back button, innermost last: a press goes to the top one only. */
const backHandlers: { current: () => void }[] = [];
const onBackPressed = () => backHandlers.at(-1)?.current();

export function BackButton({ onClick }: { onClick: () => void }) {
  const latest = useLatest(onClick);
  const native = supports('6.1');

  useEffect(() => {
    if (!native) return;
    backHandlers.push(latest);
    if (backHandlers.length === 1) {
      tg.BackButton.onClick(onBackPressed);
      tg.BackButton.show();
    }
    return () => {
      backHandlers.splice(backHandlers.indexOf(latest), 1);
      if (!backHandlers.length) {
        tg.BackButton.offClick(onBackPressed);
        tg.BackButton.hide();
      }
    };
  }, [native]);

  return native ? null : (
    <button class="fallback-back" onClick={onClick}>
      ‹ Назад
    </button>
  );
}
