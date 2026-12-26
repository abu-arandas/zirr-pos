import { useSyncExternalStore, type ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import { MOVE } from '../../lib/motion';

const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const watch = (onChange: () => void) => {
  lessMotion.addEventListener('change', onChange);
  return () => lessMotion.removeEventListener('change', onChange);
};

/**
 * Gives every animation inside it the till's one speed. On a computer set to reduce motion nothing moves or
 * fades at all: each thing is simply where it ends up.
 */
export function MotionRules({ children }: { children: ReactNode }) {
  const still = useSyncExternalStore(watch, () => lessMotion.matches);
  return (
    <MotionConfig transition={MOVE} reducedMotion="user" skipAnimations={still}>
      {children}
    </MotionConfig>
  );
}
