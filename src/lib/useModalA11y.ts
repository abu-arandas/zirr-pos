import { useEffect, useRef, useState } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/** Every open dialog, oldest first. Only the last one answers the keyboard, so Escape closes what is on top. */
const openDialogs: symbol[] = [];

/**
 * Dialog accessibility for a conditionally rendered modal card: traps Tab
 * focus inside the card, closes on Escape, moves focus into the card when it
 * opens, and restores focus to the previously focused element when it closes.
 *
 * Attach the returned ref to the modal card element and give that element
 * `role="dialog"`, `aria-modal="true"`, a label (`aria-labelledby` or
 * `aria-label`) and `tabIndex={-1}` in the markup. An element inside the card
 * marked with `data-autofocus` receives initial focus; otherwise the first
 * focusable element does.
 *
 * The card is held in state rather than in a ref object because it can arrive after `open` turns true: a
 * dialog that is loaded on demand renders nothing until its code is here, and an effect that had already run
 * would never look again.
 */
export function useModalA11y<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  onClose?: () => void,
) {
  const [card, setCard] = useState<T | null>(null);
  // Keep the latest onClose without re-running the trap effect.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open || !card) return;
    const dialog = Symbol('dialog');
    openDialogs.push(dialog);

    const previouslyFocused = document.activeElement as HTMLElement | null;

    const focusables = () =>
      Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetWidth > 0 || el.offsetHeight > 0 || el === document.activeElement,
      );

    const initial = card.querySelector<HTMLElement>('[data-autofocus]') ?? focusables()[0] ?? card;
    initial.focus({ preventScroll: true });

    /**
     * Keeps keyboard focus inside the open dialog: Escape closes it, and Tab
     * wraps at the first and last focusable element instead of walking out into
     * the page behind, which a screen reader user cannot see is still there.
     */
    const handleKeyDown = (e: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== dialog) return;
      if (e.key === 'Escape') {
        if (onCloseRef.current) {
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }
      if (e.key !== 'Tab') return;
      const els = focusables();
      if (els.length === 0) {
        e.preventDefault();
        return;
      }
      const [first] = els;
      const last = els[els.length - 1];
      const active = document.activeElement;
      // Focus can rest on something Tab never stops at, such as the text of a question. Going back from there
      // would leave the dialog, so it counts as the start.
      const isOnStop = els.some((el) => el === active);
      if (e.shiftKey) {
        if (active === first || !isOnStop) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !card.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    // Capture phase so the trap wins over app-level shortcuts while open.
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      openDialogs.splice(openDialogs.indexOf(dialog), 1);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open, card]);

  return setCard;
}
