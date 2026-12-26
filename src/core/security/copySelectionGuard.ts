/**
 * Global Anti-Selection & Anti-Copy Guard (SEC-COPY-P1)
 *
 * Enforces application-wide protection against casual text selection, double-click
 * highlighting inside inputs, drag-copying, and manual Copy/Cut shortcuts (`Ctrl/Cmd+C`, `Ctrl/Cmd+X`, `Ctrl/Cmd+A`),
 * while preserving normal typing, cursor placement, Backspace/Delete editing, and
 * explicit programmatic copy buttons via `copyToClipboardGuarded()`.
 */

const SELECTABLE_INPUT_TYPES = new Set([
  '',
  'text',
  'search',
  'url',
  'tel',
  'password',
]);

let isInstalled = false;
let isProgrammaticCopyAllowed = false;
let activeCleanup: (() => void) | null = null;

function isEditableField(target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement {
  if (!target || typeof HTMLElement === 'undefined') return false;
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) return true;
  return false;
}

function isExplicitlyCopyAllowedTarget(target: EventTarget | null): boolean {
  if (!target || typeof Element === 'undefined' || !(target instanceof Element)) return false;
  return Boolean(target.closest('[data-allow-copy="true"]'));
}

function collapseInputSelection(el: HTMLInputElement | HTMLTextAreaElement): void {
  try {
    if (el instanceof HTMLInputElement) {
      const inputType = String(el.type || 'text').toLowerCase();
      if (!SELECTABLE_INPUT_TYPES.has(inputType)) return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (typeof start === 'number' && typeof end === 'number' && start !== end) {
      el.setSelectionRange(end, end);
    }
  } catch {
    // Ignore inputs that do not support selection ranges
  }
}

function clearWindowSelection(): void {
  try {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection?.();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      sel.removeAllRanges();
    }
  } catch {
    // Ignore selection API errors in restricted environments
  }
}

/**
 * Explicit, audited clipboard helper reserved strictly for authorized Copy icon buttons.
 * Works both on HTTPS (Clipboard API) and HTTP LAN workshop deployments (guarded fallback).
 */
export async function copyToClipboardGuarded(text: string): Promise<boolean> {
  const value = String(text ?? '');
  if (!value) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to guarded execCommand fallback on HTTP LAN
    }
  }

  if (typeof document === 'undefined' || !document.body) return false;

  const helper = document.createElement('textarea');
  helper.value = value;
  helper.setAttribute('readonly', 'true');
  helper.setAttribute('data-allow-copy', 'true');
  helper.style.position = 'fixed';
  helper.style.top = '-9999px';
  helper.style.left = '-9999px';
  helper.style.opacity = '0';

  isProgrammaticCopyAllowed = true;
  document.body.appendChild(helper);
  try {
    helper.focus();
    helper.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(helper);
    isProgrammaticCopyAllowed = false;
    clearWindowSelection();
  }
}

/**
 * Installs global capture-phase guards against selection, copy, cut, and text-drag.
 * Idempotent: safe to call multiple times; returns an uninstall cleanup function.
 */
export function installCopySelectionGuard(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): () => void {
  if (!doc) return () => {};
  if (isInstalled && activeCleanup) {
    return activeCleanup;
  }

  const handleCopyOrCut = (e: ClipboardEvent) => {
    if (isProgrammaticCopyAllowed || isExplicitlyCopyAllowedTarget(e.target)) {
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation?.();
    try {
      e.clipboardData?.setData('text/plain', '');
    } catch {
      // ignore read-only clipboardData
    }
    if (isEditableField(e.target)) {
      collapseInputSelection(e.target);
    }
    clearWindowSelection();
  };

  const handleSelectStart = (e: Event) => {
    if (isProgrammaticCopyAllowed || isExplicitlyCopyAllowedTarget(e.target)) {
      return;
    }
    e.preventDefault();
  };

  const handleDoubleClick = (e: MouseEvent) => {
    if (isProgrammaticCopyAllowed || isExplicitlyCopyAllowedTarget(e.target)) {
      return;
    }
    if (isEditableField(e.target)) {
      e.preventDefault();
      collapseInputSelection(e.target);
      return;
    }
    clearWindowSelection();
  };

  // Intentionally do NOT intercept the 'select' event inside editable fields:
  // Chromium fires 'select' asynchronously during programmatic replacement (autofill,
  // password managers, Playwright .fill()), so collapsing here races with text insertion
  // and concatenates new input onto existing values. Extraction remains blocked by copy,
  // cut, selectstart, dblclick, Ctrl/Cmd+C/X/A, and dragstart capture guards below.

  const handleKeyDown = (e: KeyboardEvent) => {
    if (isProgrammaticCopyAllowed || isExplicitlyCopyAllowedTarget(e.target)) {
      return;
    }
    const isMod = e.ctrlKey || e.metaKey;
    if (!isMod || e.altKey) return;

    const key = String(e.key || '').toLowerCase();
    // Block Copy (Ctrl/Cmd+C), Cut (Ctrl/Cmd+X), and Select All (Ctrl/Cmd+A) globally including inside inputs
    if (key === 'c' || key === 'x' || key === 'a') {
      e.preventDefault();
      e.stopPropagation();
      if (isEditableField(e.target)) {
        collapseInputSelection(e.target);
      }
      clearWindowSelection();
    }
  };

  const handleDragStart = (e: DragEvent) => {
    if (isProgrammaticCopyAllowed || isExplicitlyCopyAllowedTarget(e.target)) {
      return;
    }
    // Preserve intentional draggable UI widgets (e.g. Kanban/cards with draggable="true")
    if (e.target instanceof Element && e.target.closest('[draggable="true"]')) {
      return;
    }
    e.preventDefault();
  };

  doc.addEventListener('copy', handleCopyOrCut, true);
  doc.addEventListener('cut', handleCopyOrCut, true);
  doc.addEventListener('selectstart', handleSelectStart, true);
  doc.addEventListener('dblclick', handleDoubleClick, true);
  doc.addEventListener('keydown', handleKeyDown, true);
  doc.addEventListener('dragstart', handleDragStart, true);

  isInstalled = true;
  activeCleanup = () => {
    doc.removeEventListener('copy', handleCopyOrCut, true);
    doc.removeEventListener('cut', handleCopyOrCut, true);
    doc.removeEventListener('selectstart', handleSelectStart, true);
    doc.removeEventListener('dblclick', handleDoubleClick, true);
    doc.removeEventListener('keydown', handleKeyDown, true);
    doc.removeEventListener('dragstart', handleDragStart, true);
    isInstalled = false;
    activeCleanup = null;
  };

  return activeCleanup;
}
