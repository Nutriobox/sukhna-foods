// The red squares that peek in from the viewport edges on every page:
// a brand mark, not a UI element, so it's hidden from assistive tech.
export function EdgeMark({
  side,
  top,
  className = "",
}: {
  side: "left" | "right";
  top: string; // any CSS length / percentage, e.g. "48%"
  className?: string;
}) {
  return (
    <span
      aria-hidden
      style={{ top }}
      className={`pointer-events-none absolute z-20 block h-10 w-10 bg-red sm:h-14 sm:w-14 lg:h-[72px] lg:w-[72px] ${
        side === "left" ? "left-0" : "right-0"
      } ${className}`}
    />
  );
}
