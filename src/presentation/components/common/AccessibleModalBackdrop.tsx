import { useRef, type ReactNode } from 'react';
import { useModalDialogA11y } from '../../hooks/useModalDialogA11y';

export interface AccessibleModalBackdropProps {
  open?: boolean;
  onClose: () => void;
  role?: 'dialog' | 'alertdialog';
  ariaLabel?: string;
  ariaLabelledBy?: string;
  testId?: string;
  className?: string;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
  trapFocus?: boolean;
  lockScroll?: boolean;
  children: ReactNode;
}

/**
 * WCAG 2.1 AA Modal Dialog Backdrop & Focus Shell.
 * - Sets `role="dialog"|"alertdialog"` and `aria-modal="true"`
 * - Stack-safe `Escape` dismissal, Tab focus trapping, focus restoration, and ref-counted scroll lock
 * - Drag-safe backdrop dismissal via a sibling native `<button>` behind modal content (no click handlers on non-interactive `<div>`)
 */
export default function AccessibleModalBackdrop({
  open = true,
  onClose,
  role = 'dialog',
  ariaLabel,
  ariaLabelledBy,
  testId,
  className = 'fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4',
  closeOnBackdropClick = true,
  closeOnEscape = true,
  trapFocus = true,
  lockScroll = true,
  children,
}: AccessibleModalBackdropProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalDialogA11y({
    open,
    onClose,
    dialogRef,
    closeOnEscape,
    trapFocus,
    lockScroll,
  });

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      role={role}
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      data-testid={testId}
      tabIndex={-1}
      className={className}
    >
      {closeOnBackdropClick && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Fermer la fenêtre"
          data-testid="modal-backdrop-dismiss"
          onClick={onClose}
          className="fixed inset-0 -z-10 bg-transparent border-0 p-0 m-0 cursor-default"
        />
      )}
      {children}
    </div>
  );
}
