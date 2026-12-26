/**
 * How the till moves: short, and only where it shows what changed. Every animation in the app takes its length
 * from here, through MotionRules, and check_design.mjs refuses one that sets its own.
 */
export const MOVE = { duration: 0.15, ease: 'easeOut' } as const;

/** A window or a side panel, coming and going. */
export const WINDOW = {
  initial: { opacity: 0, scale: 0.98, y: 8 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.98, y: 8 },
} as const;

/** The Zirr button, pressed in once: the till's one celebration, over before the change is counted. */
export const PRESS = {
  initial: { scale: 1 },
  animate: { scale: [1, 0.78, 1], transition: { duration: 0.24, times: [0, 0.4, 1] } },
};

/** A wrong PIN shakes its dots. */
export const SHAKE = {
  x: [-8, 8, -5, 5, 0],
  transition: { duration: 0.24 },
};
