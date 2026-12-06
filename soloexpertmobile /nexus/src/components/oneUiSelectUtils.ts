export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  badge?: string;
  subtitle?: string;
  dotColor?: string;
}

export interface PopoverRect {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openAbove: boolean;
}

export interface TriggerGeometry {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

/**
 * Pure geometry calculator for floating glassmorphism dropdown popovers.
 * Prevents horizontal overflow and flips upward when bottom space is insufficient.
 */
export function computePopoverPosition(
  trigger: TriggerGeometry,
  viewport: ViewportSize,
  desiredMenuHeight = 320,
  minWidth = 220,
  gap = 8,
  edgeMargin = 12
): PopoverRect {
  const maxAllowedWidth = Math.max(160, viewport.width - edgeMargin * 2);
  const width = Math.min(Math.max(trigger.width, minWidth), maxAllowedWidth);

  let left = trigger.left;
  if (left + width > viewport.width - edgeMargin) {
    left = viewport.width - edgeMargin - width;
  }
  if (left < edgeMargin) {
    left = edgeMargin;
  }

  const spaceBelow = viewport.height - trigger.bottom - gap - edgeMargin;
  const spaceAbove = trigger.top - gap - edgeMargin;
  const openAbove = spaceBelow < Math.min(desiredMenuHeight, 220) && spaceAbove > spaceBelow;

  const availableVertical = openAbove ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(140, Math.min(desiredMenuHeight, availableVertical));

  const top = openAbove
    ? Math.max(edgeMargin, trigger.top - gap - maxHeight)
    : Math.min(viewport.height - edgeMargin - maxHeight, trigger.bottom + gap);

  return {
    top: Math.round(top),
    left: Math.round(left),
    width: Math.round(width),
    maxHeight: Math.round(maxHeight),
    openAbove,
  };
}

export function filterSelectOptions<T extends string>(
  options: ReadonlyArray<SelectOption<T>>,
  query: string
): ReadonlyArray<SelectOption<T>> {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return options;

  return options.filter((opt) => {
    const labelMatch = opt.label.toLowerCase().includes(normalized);
    const badgeMatch = opt.badge ? opt.badge.toLowerCase().includes(normalized) : false;
    const subMatch = opt.subtitle ? opt.subtitle.toLowerCase().includes(normalized) : false;
    return labelMatch || badgeMatch || subMatch;
  });
}
