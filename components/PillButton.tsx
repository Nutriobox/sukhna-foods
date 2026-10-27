import Link from "next/link";
import { clsx } from "@/lib/clsx";
import { fl } from "@/lib/fluid";

type Tone = "orange" | "outline" | "white" | "dark";

const tones: Record<Tone, { pill: string; circle: string }> = {
  orange: { pill: "bg-orange text-white hover:bg-orange-600", circle: "bg-white text-orange" },
  outline: { pill: "border border-orange text-orange hover:bg-orange hover:text-white", circle: "border border-current" },
  white: { pill: "bg-ink/55 text-white backdrop-blur-md border border-white/25 hover:bg-ink/75", circle: "border border-white/60" },
  dark: { pill: "bg-ink text-white hover:bg-black", circle: "bg-white text-ink" },
};

// Measured from the frames: md = 347×82 (text 30, circle 60), lg = 354×102 (text 38, circle 76).
const sizes = {
  md: { h: fl(82, 48), text: fl(30, 16), pl: fl(36, 20), pr: fl(11, 6), circle: fl(60, 36), gap: fl(22, 10) },
  lg: { h: fl(102, 56), text: fl(38, 18), pl: fl(60, 24), pr: fl(13, 7), circle: fl(76, 42), gap: fl(36, 14) },
};

// The brand button: a pill with a circled chevron tucked into its right end.
export function PillButton({
  children,
  href,
  tone = "orange",
  size = "md",
  className,
}: {
  children: React.ReactNode;
  href: string;
  tone?: Tone;
  size?: "md" | "lg";
  className?: string;
}) {
  const t = tones[tone];
  const s = sizes[size];
  const cls = clsx(
    "group inline-flex items-center rounded-full font-semibold leading-none transition-[background-color,color,transform] duration-300 active:scale-[0.98]",
    t.pill,
    className,
  );
  const style = { height: s.h, fontSize: s.text, paddingLeft: s.pl, paddingRight: s.pr, gap: s.gap };
  const inner = (
    <>
      <span>{children}</span>
      <span
        className={clsx("grid shrink-0 place-items-center rounded-full transition-transform duration-300 ease-smooth group-hover:translate-x-0.5", t.circle)}
        style={{ width: s.circle, height: s.circle }}
        aria-hidden
      >
        <svg viewBox="0 0 16 16" fill="none" style={{ width: "45%", height: "45%" }}>
          <path d="M5 2 11 8 5 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </>
  );
  if (href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("http")) {
    return (
      <a href={href} className={cls} style={style} target={href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer">
        {inner}
      </a>
    );
  }
  return (
    <Link href={href} className={cls} style={style}>
      {inner}
    </Link>
  );
}
