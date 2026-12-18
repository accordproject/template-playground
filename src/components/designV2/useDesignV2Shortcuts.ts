import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import useDesignV2Store from "../../store/designV2Store";
import { STEPS, STEP_ID, type DesignV2View } from "../../types/designV2.types";

/*
 * Keyboard shortcuts of design v2:
 *   Alt+1 … Alt+6     open that step
 *   Alt+← / Alt+→     previous / next step
 *   Alt+P             Write ⇄ Preview, on the Text and Data steps
 * They are matched on event.code (the physical key), so they work whatever
 * the layout types on that key. Alt, not Ctrl or Cmd, which belong to the
 * editor and the browser.
 *
 * On a Mac, Alt is Option, which is also how text is typed and edited, so
 * while the caret is in a text field or editor two things are left alone:
 *   - Option+← / → move by word;
 *   - Option+key that types a symbol: "#" or "€" on a UK keyboard, "[" "]"
 *     "{" "}" on German or French ones.
 */

export const isMac = (): boolean => /Mac|iPhone|iPad/.test(navigator.userAgent);

/** ASCII punctuation and "€": what people need Option for on many Mac layouts. */
const TYPED_SYMBOL = /^[!-/:-@[-`{-~€]$/;

/** Fields that take typed text; Monaco's caret is a textarea. */
const TEXT_ENTRY =
  'textarea, input:not([type="radio"]):not([type="checkbox"]), [contenteditable]:not([contenteditable="false"])';

const isTextEntry = (element: unknown): element is HTMLElement =>
  element instanceof HTMLElement && element.matches(TEXT_ENTRY);

/**
 * antd keeps a closed modal in the DOM, hidden with display: none, so only a
 * displayed one counts as open.
 */
const isModalOpen = (): boolean =>
  Array.from(document.querySelectorAll<HTMLElement>(".ant-modal-wrap")).some((wrap) => wrap.style.display !== "none");

const inFindWidget = (element: unknown): boolean =>
  element instanceof HTMLElement && element.closest(".find-widget") !== null;

type Shortcut = { type: "step"; view: DesignV2View } | { type: "back" | "next" | "preview" };

const shortcutFor = (event: KeyboardEvent): Shortcut | null => {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  if (event.code === "ArrowLeft") return { type: "back" };
  if (event.code === "ArrowRight") return { type: "next" };
  if (event.code === "KeyP") return { type: "preview" };
  const step = STEPS.find((_, index) => event.code === `Digit${index + 1}`);
  return step ? { type: "step", view: step.id } : null;
};

/** Whether the keys are needed by the field being typed in (Mac only, see above). */
const belongsToTyping = (event: KeyboardEvent, shortcut: Shortcut): boolean => {
  if (!isMac() || !isTextEntry(event.target)) return false;
  return shortcut.type === "back" || shortcut.type === "next" || TYPED_SYMBOL.test(event.key);
};

interface ShortcutHandlers {
  view: DesignV2View;
  /** The same moves the stepper and the footer make, with their compile gate and skipped steps. */
  navigate: (view: DesignV2View) => void;
  back: () => void;
  next: () => void;
}

/**
 * Listens for the shortcuts while the layout is mounted. They are off on the
 * welcome screen and while a modal is open. The listener runs in the capture
 * phase, ahead of the focused widget: on Windows and Linux, Monaco binds
 * Alt+P (the find box's "preserve case") in every editor and would otherwise
 * swallow it. Inside the find box itself, Alt+P stays Monaco's.
 */
export const useDesignV2Shortcuts = ({ view, navigate, back, next }: ShortcutHandlers): void => {
  /** The editor Alt+P hid, to put the caret back into on the way to Write. */
  const hiddenEditor = useRef<HTMLElement | null>(null);

  useEffect(() => {
    /*
     * The Preview hides the editors rather than unmounting them, so a focused
     * one must be blurred: typing would otherwise still edit it, unseen.
     */
    const togglePreview = () => {
      const { previewOpen, togglePreview: toggle } = useDesignV2Store.getState();
      if (!previewOpen) {
        const focused = document.activeElement;
        hiddenEditor.current = isTextEntry(focused) ? focused : null;
        hiddenEditor.current?.blur();
        toggle();
        return;
      }
      // The editor cannot take focus until it is shown again.
      flushSync(toggle);
      if (hiddenEditor.current?.isConnected) hiddenEditor.current.focus();
      hiddenEditor.current = null;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || view === "welcome") return;
      const shortcut = shortcutFor(event);
      if (!shortcut) return;
      if (shortcut.type === "preview" && view !== STEP_ID.text && view !== STEP_ID.modelData) return;
      if (shortcut.type === "preview" && inFindWidget(event.target)) return;
      if (belongsToTyping(event, shortcut) || isModalOpen()) return;
      // Also when there is nowhere to go: Alt+← must not fall through to the browser's Back.
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;

      if (shortcut.type === "step") navigate(shortcut.view);
      else if (shortcut.type === "back") back();
      else if (shortcut.type === "next") next();
      else togglePreview();
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [view, navigate, back, next]);
};
