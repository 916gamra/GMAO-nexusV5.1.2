import { useId } from 'react';
import CircuitBrainIcon from './CircuitBrainIcon';

export interface NexusBrandIconProps {
  /** Visual size preset: sm (28px Header), md (36px/40px Sidebar), lg (56px Splash/Login), xl (72px Hero) */
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** When 'accent', icon adapts to active [data-accent] theme; when 'nexus-blue', stays fixed Sea Blue (#3c8ce0). */
  variant?: 'accent' | 'nexus-blue';
  /** Reserved for gentle ambient pulse on boot/splash surfaces (respects reduced motion). */
  animated?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'w-7 h-7', icon: 'w-4 h-4', strokeWidth: 2.05 },
  md: { box: 'w-9 h-9', icon: 'w-5 h-5', strokeWidth: 2 },
  lg: { box: 'w-14 h-14', icon: 'w-7 h-7', strokeWidth: 1.9 },
  xl: { box: 'w-[72px] h-[72px]', icon: 'w-9 h-9', strokeWidth: 1.85 },
} as const;

/**
 * NexusBrandIcon — Official NEXUS GMAO emblem.
 *
 * Pure, high-taste circular light-glass button badge inspired by NeuralWatermark:
 * a crisp white frosted circular surface housing the clean Sea Blue CircuitBrain
 * icon (no orbital rings or dots), harmonizing seamlessly with circular UI buttons.
 */
export default function NexusBrandIcon({
  size = 'md',
  variant = 'accent',
  animated = false,
  className = '',
}: NexusBrandIconProps) {
  const uid = useId().replace(/:/g, '');
  const spec = SIZE_MAP[size];

  const iconColorStyle =
    variant === 'nexus-blue'
      ? { color: '#3c8ce0' }
      : { color: 'var(--color-accent-500)' };

  return (
    <div
      id={`nexus-brand-${uid}`}
      data-testid="nexus-brand-icon"
      className={`relative ${spec.box} rounded-full flex items-center justify-center shrink-0 overflow-hidden select-none bg-gradient-to-b from-white to-slate-50/95 dark:from-slate-900 dark:to-slate-950 border border-slate-200/95 dark:border-slate-700/90 shadow-[0_2px_8px_rgba(25,42,76,0.08),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-[0_4px_14px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.08)] transition-all duration-200 ${className}`.trim()}
      aria-hidden="true"
    >
      {/* Subtle inner luminous halo matching NeuralWatermark */}
      <span
        className={`pointer-events-none absolute inset-1 rounded-full opacity-25 dark:opacity-30 blur-[2px] ${
          animated ? 'animate-pulse' : ''
        }`}
        style={{
          background:
            variant === 'nexus-blue'
              ? 'radial-gradient(circle, rgba(60, 140, 224, 0.35) 0%, transparent 72%)'
              : 'radial-gradient(circle, var(--color-accent-subtle-glow) 0%, transparent 72%)',
        }}
        aria-hidden="true"
      />

      <CircuitBrainIcon
        className={`${spec.icon} relative z-10 transition-transform duration-200`}
        strokeWidth={spec.strokeWidth}
        style={{
          ...iconColorStyle,
          filter:
            variant === 'nexus-blue'
              ? 'drop-shadow(0 1px 4px rgba(60, 140, 224, 0.28))'
              : 'drop-shadow(0 1px 4px var(--color-accent-subtle-glow))',
        }}
      />
    </div>
  );
}
