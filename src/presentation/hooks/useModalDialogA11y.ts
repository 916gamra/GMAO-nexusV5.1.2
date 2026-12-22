import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

// Stack of active modal close handlers so pressing Escape closes ONLY the topmost dialog.
const activeDialogStack: Array<{ id: symbol; close: () => void }> = [];
let previousBodyOverflow: string | null = null;

function lockBodyScroll() {
  if (typeof document === 'undefined') return;
  if (activeDialogStack.length === 1) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
}

function unlockBodyScrollIfEmpty() {
  if (typeof document === 'undefined') return;
  if (activeDialogStack.length === 0 && previousBodyOverflow !== null) {
    document.body.style.overflow = previousBodyOverflow;
    previousBodyOverflow = null;
  }
}

export interface UseModalDialogA11yOptions {
  open: boolean;
  onClose: () => void;
  dialogRef?: RefObject<HTMLElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
  closeOnEscape?: boolean;
  trapFocus?: boolean;
  lockScroll?: boolean;
}

/**
 * Shared WCAG 2.1 AA modal accessibility hook:
 * - Stack-safe Escape key dismissal (topmost dialog only)
 * - Focus trapping (Tab / Shift+Tab stays inside dialogRef when provided)
 * - Initial focus management + restoration of focus to trigger on close
 * - Ref-counted body scroll lock
 */
export function useModalDialogA11y({
  open,
  onClose,
  dialogRef,
  initialFocusRef,
  closeOnEscape = true,
  trapFocus = true,
  lockScroll = true,
}: UseModalDialogA11yOptions): void {
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const modalId = Symbol('modal-dialog');
    const previouslyFocused =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;

    const entry = {
      id: modalId,
      close: () => onCloseRef.current(),
    };
    activeDialogStack.push(entry);

    if (lockScroll) {
      lockBodyScroll();
    }

    const focusTimer = window.setTimeout(() => {
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus();
        return;
      }
      const container = dialogRef?.current;
      if (!container) return;
      // Avoid stealing focus if an inner input already has autoFocus
      if (container.contains(document.activeElement)) return;
      const firstFocusable = container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        container.focus();
      }
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      const topEntry = activeDialogStack[activeDialogStack.length - 1];
      if (!topEntry || topEntry.id !== modalId) return;

      if (closeOnEscape && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (trapFocus && event.key === 'Tab' && dialogRef?.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);

        if (focusables.length === 0) {
          event.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
          if (!active || active === first || !dialogRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !dialogRef.current.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown, true);

      const idx = activeDialogStack.findIndex((item) => item.id === modalId);
      if (idx !== -1) {
        activeDialogStack.splice(idx, 1);
      }

      if (lockScroll) {
        unlockBodyScrollIfEmpty();
      }

      if (
        previouslyFocused &&
        typeof previouslyFocused.focus === 'function' &&
        document.contains(previouslyFocused)
      ) {
        previouslyFocused.focus();
      }
    };
  }, [open, dialogRef, initialFocusRef, closeOnEscape, trapFocus, lockScroll]);
}
