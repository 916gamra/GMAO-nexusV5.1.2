import type { ElementType } from 'react';

interface PageHeaderIconProps {
  icon: ElementType;
  colorClass?: string;
  /** Optional subtle dual-tone interior fill (e.g. 'fill-blue-500/15') for executive & flagship views. */
  fillClass?: string;
  className?: string;
}

/**
 * PageHeaderIcon - Flat, unboxed page header icon unified with SortieRapideHeader:
 * `w-7 h-7 ${colorClass} ${fillClass} shrink-0 group-hover/header:scale-110 transition-transform duration-300`
 */
export default function PageHeaderIcon({
  icon: Icon,
  colorClass = 'text-accent-main',
  fillClass = '',
  className = '',
}: PageHeaderIconProps) {
  return (
    <Icon
      className={`page-header-icon w-7 h-7 ${colorClass} ${fillClass} shrink-0 group-hover/header:scale-110 transition-transform duration-300 ${className}`.trim()}
    />
  );
}
