// Fluid sizing against the team's 1920px-wide frames: a value measured in
// those frames (px) becomes the same proportion of the viewport, capped at the
// measured size and floored so phones stay usable.
export const fl = (px: number, min = Math.round(px * 0.45)) =>
  `clamp(${min}px, ${(px / 19.2).toFixed(3)}vw, ${px}px)`;
