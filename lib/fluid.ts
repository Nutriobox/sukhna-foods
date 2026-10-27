// Fluid sizing against the team's 1920×1080 frames. `--fs` (set in
// globals.css) is the size of one frame pixel on the current viewport:
// min(100vw/1920, 100svh/1080). A value measured in the frames keeps its
// proportion to BOTH the width and the height, so a whole section fits the
// screen the way the frame does, capped at the measured size and floored so
// phones stay usable.
export const fl = (px: number, min = Math.round(px * 0.45)) =>
  px >= 0
    ? `clamp(${min}px, calc(${px} * var(--fs)), ${px}px)`
    : `clamp(${px}px, calc(${px} * var(--fs)), ${min}px)`;
